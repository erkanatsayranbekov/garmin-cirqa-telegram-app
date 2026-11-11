import type { PoolClient } from "pg";
import { GarminClient, GarminError } from "../garmin/client";
import { families, type Family } from "../garmin/families";
import {
  activityRecord,
  journals,
  normalize,
  inspectSchema,
  partition,
  redactJournals,
} from "../garmin/normalize";
import { civil, range, shift, type State } from "../core/model";
import { db, saveFamily, transaction, type SqlWriter } from "./db";
import { acquireSyncLock, releaseSyncLock } from "./sync-lock";
export function enabledFamilies() {
  const consents = journals();
  return families.filter(
    (f) => f.load !== "excluded" && (!f.consent || consents.has(f.consent)),
  );
}
export const stateOf = (e: unknown): State =>
  e instanceof GarminError ? e.kind : "temporary";
export async function fetchBatch(
  client: GarminClient,
  f: Family,
  start: string,
  end: string,
) {
  if (f.name === "activities") {
    const items: unknown[] = [];
    for await (const page of client.activityPages(start, end))
      items.push(...page);
    return items;
  }
  return client.get(f.build!(start, end));
}
export async function persistBatch(
  c: SqlWriter,
  f: Family,
  dates: string[],
  raw: unknown,
) {
  const byDay = partition(f, redactJournals(raw, journals()), dates);
  for (const day of dates) {
    const payload = byDay[day];
    if (inspectSchema(f.name, payload).errors.size)
      throw new GarminError("schema");
    if (f.name === "activities") {
      const rows = (payload as unknown[]).map(activityRecord);
      await c.query("DELETE FROM cirqa_activities WHERE day=$1", [day]);
      for (const a of rows)
        await c.query(
          "INSERT INTO cirqa_activities(id,day,sport,record) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET day=EXCLUDED.day,sport=EXCLUDED.sport,record=EXCLUDED.record",
          [a.id, a.day, a.sport, JSON.stringify(a)],
        );
    }
    await saveFamily(c, f.name, normalize(f.name, day, payload), payload);
  }
}
export async function synchronize(
  full = false,
  client?: GarminClient,
  today = civil(),
) {
  const lock = await db().connect();
  const statuses: Record<string, State> = {};
  try {
    const held = await acquireSyncLock(lock);
    if (!held) return { busy: true, statuses };
    const garmin = client ?? new GarminClient(),
      queue = enabledFamilies().filter((f) =>
        ["day", "range"].includes(f.load),
      );
    let accessDenied = false;
    async function worker() {
      const c = await db().connect();
      try {
        for (let f = queue.shift(); f && !accessDenied; f = queue.shift()) {
          const width = f.load === "day" ? 1 : 7;
          const min = shift(today, -89),
            saved = (
              await c.query(
                "SELECT next_day::text,completed::text,retry_at FROM cirqa_sync WHERE family=$1",
                [f.name],
              )
            ).rows[0];
          if (saved?.retry_at && new Date(saved.retry_at) > new Date())
            continue;
          let cursor: string = saved?.next_day ?? today;
          const completed: string | null = saved?.completed ?? null;
          // A new cycle always revisits recent days, then rotates through older history.
          if (!cursor || cursor < min || cursor > today) cursor = today;
          const batches = full ? 100 : 2;
          for (let i = 0; i < batches; i++) {
            const start: string =
                shift(cursor, 1 - width) < min ? min : shift(cursor, 1 - width),
              dates = range(cursor, width).filter((d) => d >= min);
            try {
              const payload = await fetchBatch(garmin, f, start, cursor);
              // Keep the lock transaction alive during a full history import,
              // and stop writing if its connection/lock was lost.
              await lock.query("SELECT 1");
              const next: string | null =
                start === min ? null : shift(start, -1);
              await transaction(c, async () => {
                await persistBatch(c, f!, dates, payload);
                await c.query(
                  "INSERT INTO cirqa_sync(family,next_day,completed,state) VALUES($1,$2,$3,'ok') ON CONFLICT(family) DO UPDATE SET next_day=$2,completed=$3,state='ok',retry_at=NULL",
                  [f!.name, next, next ? completed : today],
                );
              });
              statuses[f.name] = "ok";
              if (!next) break;
              cursor = next;
            } catch (e) {
              await lock.query("SELECT 1");
              const state = stateOf(e),
                retry = e instanceof GarminError ? e.retryAt : null;
              statuses[f.name] = state;
              await transaction(c, async () => {
                await c.query(
                  "INSERT INTO cirqa_sync(family,next_day,completed,state,retry_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(family) DO UPDATE SET state=$4,retry_at=$5",
                  [
                    f!.name,
                    cursor,
                    completed,
                    state,
                    retry ? new Date(retry) : null,
                  ],
                );
                for (const date of dates)
                  await c.query(
                    "INSERT INTO cirqa_issues VALUES($1,$2,$3) ON CONFLICT(family,day) DO UPDATE SET state=$3",
                    [f!.name, date, state],
                  );
              });
              if (state === "access") accessDenied = true;
              break;
            }
          }
          if (
            saved?.next_day &&
            saved.next_day < shift(today, -2) &&
            f.load === "range" &&
            !accessDenied &&
            statuses[f.name] === "ok"
          ) {
            const recent = range(today, 3);
            try {
              const raw = await fetchBatch(garmin, f, recent[0], today);
              await lock.query("SELECT 1");
              await transaction(c, () => persistBatch(c, f!, recent, raw));
            } catch (e) {
              await lock.query("SELECT 1");
              statuses[f.name] = stateOf(e);
            }
          }
        }
      } finally {
        c.release();
      }
    }
    const settled = await Promise.allSettled([worker(), worker()]);
    const failed = settled.find((v) => v.status === "rejected");
    if (failed?.status === "rejected") throw failed.reason;
    return { busy: false, statuses };
  } finally {
    let discard = false;
    try {
      await releaseSyncLock(lock);
    } catch {
      discard = true;
    } finally {
      lock.release(discard);
    }
  }
}
