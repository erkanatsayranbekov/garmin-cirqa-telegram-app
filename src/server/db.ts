import { Pool, type PoolClient } from "pg";
import type { Activity, Day, State } from "../core/model";
import { blank, range } from "../core/model";
const singleton = globalThis as typeof globalThis & { cirqaPool?: Pool };
export function db() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_CONFIGURATION");
  return (singleton.cirqaPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 6,
    connectionTimeoutMillis: 5000,
  }));
}
export interface SqlWriter {
  query(sql: string, values?: unknown[]): Promise<unknown>;
}
export async function transaction<T>(c: SqlWriter, f: () => Promise<T>) {
  await c.query("BEGIN");
  try {
    const result = await f();
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  }
}
export async function overview(today: string, enabled: readonly string[]) {
  const dates = range(today, 180),
    days = new Map<string, Day>(dates.map((date) => [date, blank(date)]));
  const select = (sql: string) => db().query(sql, [dates[0], today, enabled]);
  const [rows, issues, states, activity] = await Promise.all([
    select(
      "SELECT family,day::text,values_json,measured,fetched FROM cirqa_daily WHERE day BETWEEN $1 AND $2 AND family=ANY($3) ORDER BY family",
    ),
    select(
      "SELECT day::text,family,state FROM cirqa_issues WHERE day BETWEEN $1 AND $2 AND family=ANY($3)",
    ),
    db().query("SELECT family,state FROM cirqa_sync WHERE family=ANY($1)", [
      enabled,
    ]),
    db().query(
      "SELECT record FROM cirqa_activities WHERE day BETWEEN $1 AND $2 ORDER BY day DESC,id DESC",
      [dates[0], today],
    ),
  ]);
  let retrieved: string | null = null;
  for (const r of rows.rows) {
    const day = days.get(r.day)!;
    Object.assign(day.values, r.values_json);
    Object.assign(day.measured, r.measured);
    const t = r.fetched.toISOString();
    if (!day.retrieved || day.retrieved < t) day.retrieved = t;
    if (!retrieved || retrieved < t) retrieved = t;
  }
  for (const r of issues.rows) days.get(r.day)!.issues[r.family] = r.state;
  return {
    today,
    days: [...days.values()],
    activities: activity.rows.map((r) => r.record as Activity),
    retrieved,
    statuses: Object.fromEntries(
      states.rows.map((r) => [r.family, r.state as State]),
    ),
  };
}
export async function saveFamily(
  c: SqlWriter,
  family: string,
  day: Day,
  payload: unknown,
) {
  await c.query(
    "INSERT INTO cirqa_batches(family,day,payload) VALUES($1,$2,$3) ON CONFLICT(family,day) DO UPDATE SET payload=EXCLUDED.payload,fetched=now()",
    [family, day.date, JSON.stringify(payload ?? null)],
  );
  await c.query(
    "INSERT INTO cirqa_daily(family,day,values_json,measured) VALUES($1,$2,$3,$4) ON CONFLICT(family,day) DO UPDATE SET values_json=EXCLUDED.values_json,measured=EXCLUDED.measured,fetched=now()",
    [
      family,
      day.date,
      JSON.stringify(day.values),
      JSON.stringify(day.measured),
    ],
  );
  await c.query("DELETE FROM cirqa_issues WHERE family=$1 AND day=$2", [
    family,
    day.date,
  ]);
}
