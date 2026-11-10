import { civil, range, shift } from "../src/core/model";
import { calendarDate } from "../src/garmin/requests";
import { enabledFamilies, fetchBatch, stateOf } from "../src/server/sync";
import { GarminClient } from "../src/garmin/client";
import {
  inspectSchema,
  partition,
  redactJournals,
  journals,
} from "../src/garmin/normalize";
import { registry } from "../src/garmin/registry";
import { db } from "../src/server/db";
async function main() {
  const args = process.argv.slice(2),
    dates = args.filter((s) => !s.startsWith("--"));
  const end = calendarDate(dates[1] ?? civil()),
    start = calendarDate(dates[0] ?? shift(end, -6));
  if (end < start || start < shift(end, -89)) throw Error("range");
  const stored = args.includes("--stored"),
    days = range(end, 90).filter((d) => d >= start),
    client = stored ? null : new GarminClient();
  for (const f of enabledFamilies()) {
    const stats = new Map<string, { n: number; types: Set<string> }>(),
      unknown = new Set<string>(),
      schema = new Set<string>(),
      failures: Record<string, number> = {};
    let inspected = 0;
    for (const day of days) {
      try {
        let raw: unknown;
        if (stored) {
          const row = await db().query(
            "SELECT payload FROM cirqa_batches WHERE family=$1 AND day=$2",
            [f.name, day],
          );
          if (!row.rowCount) continue;
          raw = row.rows[0].payload;
        } else if (f.load === "activity") {
          const list = (await fetchBatch(
            client!,
            enabledFamilies().find((x) => x.name === "activities")!,
            day,
            day,
          )) as { activityId: string | number }[];
          const docs = [];
          for (const a of list)
            docs.push(await client!.get(f.build!(String(a.activityId), day)));
          raw = docs;
        } else
          raw = await fetchBatch(
            client!,
            f,
            day,
            f.name === "cycleDay" ? end : day,
          );
        const docs: unknown[] =
          f.load === "activity" && !stored ? (raw as unknown[]) : [raw];
        const seen = new Set<string>();
        for (const payload of docs) {
          if (f.list !== undefined) partition(f, payload, [day]);
          const { fields, unexpected, errors } = inspectSchema(
            f.name,
            redactJournals(payload, journals()),
          );
          for (const [path, types] of fields) {
            const item = stats.get(path) ?? { n: 0, types: new Set<string>() };
            for (const t of types) item.types.add(t);
            stats.set(path, item);
            seen.add(path);
          }
          for (const k of unexpected) unknown.add(k);
          for (const k of errors) schema.add(k);
        }
        for (const path of seen) stats.get(path)!.n++;
        inspected++;
      } catch (e) {
        const state = stateOf(e);
        failures[state] = (failures[state] ?? 0) + 1;
        if (
          state === "access" ||
          state === "configuration" ||
          state === "temporary"
        )
          break;
      }
    }
    // No user values, timestamps, sessions, activity IDs, URLs with query strings or token material.
    console.log(
      JSON.stringify({
        family: f.name,
        rangeDays: days.length,
        inspected,
        source: stored ? "storage" : "garmin",
        failures,
        unknown: [...unknown],
        schemaErrors: [...schema],
        fields: registry
          .filter((m) => m.family === f.name && !m.reason)
          .map((m) => {
            const v = stats.get(m.path);
            return {
              path: m.path,
              contractType: m.type,
              observedTypes: [...(v?.types ?? [])],
              days: v?.n ?? 0,
              fraction: (v?.n ?? 0) / days.length,
            };
          }),
      }),
    );
    if (schema.size || Object.keys(failures).length) process.exitCode = 1;
  }
}
main()
  .catch(() => {
    console.error(
      "Проверка покрытия прервана. Нужен диапазон YYYY-MM-DD до 90 дней и настроенный источник.",
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    if (process.argv.includes("--stored") && process.env.DATABASE_URL)
      await db().end();
  });
