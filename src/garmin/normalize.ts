import {
  blank,
  type Activity,
  type Detail,
  type Reading,
  type Scalar,
} from "../core/model";
import { familyByName, type Family } from "./families";
import { registry } from "./registry";
import { GarminError } from "./client";
import { decodeTuples } from "./series";
export const object = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);
function scalar(v: unknown): v is Scalar {
  return (
    ["number", "string", "boolean"].includes(typeof v) &&
    !(typeof v === "number" && !Number.isFinite(v))
  );
}
const paths = new Map(registry.map((m) => [m.id, m]));
export function segments(path: string) {
  return path.replace(/\[\]/g, ".[]").split(".").filter(Boolean);
}
export function pick(payload: unknown, path: string): unknown[] {
  let values: unknown[] = [payload];
  for (const part of segments(path)) {
    const next: unknown[] = [];
    for (const v of values) {
      if (part === "[]") {
        if (Array.isArray(v)) for (const entry of v) next.push(entry);
      } else if (part === "*") {
        if (object(v)) for (const entry of Object.values(v)) next.push(entry);
      } else if (object(v) && Object.hasOwn(v, part)) next.push(v[part]);
    }
    values = next;
  }
  return values.filter((v) => v != null);
}
export function reading(payload: unknown, path: string): Reading {
  if (path.includes(".*")) {
    const [parent, sub] = path.split(".*"),
      values: Scalar[] = [],
      times: string[] = [];
    for (const map of pick(payload, parent))
      if (object(map))
        for (const [key, child] of Object.entries(map)) {
          const entries = sub ? pick(child, sub) : [child];
          for (const v of entries)
            if (scalar(v)) {
              values.push(v);
              times.push(key);
            }
        }
    return { values, times };
  }
  const values = pick(payload, path).filter(scalar);
  return { values };
}
function sleepRecord(payload: unknown): unknown {
  if (!object(payload)) return payload;
  const record = { ...payload };
  // Personal API returns epoch milliseconds for these fields even though its
  // published schema describes date-time strings. Keep one canonical format.
  for (const field of [
    "sleepStartTimestampGMT", "sleepEndTimestampGMT",
    "sleepStartTimestampLocal", "sleepEndTimestampLocal",
    "autoSleepStartTimestampGMT", "autoSleepEndTimestampGMT",
  ]) {
    const value = record[field];
    if (typeof value !== "number") continue;
    if (!Number.isSafeInteger(value) || value < 0 || value > 8.64e15)
      throw new GarminError("schema");
    const iso = new Date(value).toISOString();
    // Local fields describe wall time, not a UTC instant.
    record[field] = field.endsWith("Local") ? iso.slice(0, -1) : iso;
  }
  return record;
}
function emptySleepRecord(row: unknown) {
  return object(row) && row.calendarDate == null &&
    Object.entries(row).every(([key, value]) =>
      value == null || key === "sleepNeed" || key === "nextSleepNeed" ||
      (["deviceRemCapable", "retro"].includes(key) && value === false),
    );
}
export function partition(f: Family, payload: unknown, dates: string[]) {
  const byDate: Record<string, unknown> = {};
  if (f.list === undefined) {
    if (dates.length !== 1) throw new GarminError("schema");
    const v = f.name === "fitness" && object(payload) ? [payload] : payload;
    return { [dates[0]]: v };
  }
  const rows = f.list
    ? object(payload)
      ? payload[f.list]
      : undefined
    : payload;
  if (
    (payload != null && rows != null && !Array.isArray(rows)) ||
    (payload != null && f.list && (!object(payload) || !(f.list in payload)))
  )
    throw new GarminError("schema");
  const map = new Map(dates.map((d) => [d, [] as unknown[]]));
  for (const row of Array.isArray(rows) ? rows : []) {
    // Garmin can append an undated placeholder before a sleep is recorded.
    // It must not invalidate the other nights or fabricate a zero-duration night.
    if (f.name === "sleep" && emptySleepRecord(row)) continue;
    const raw = object(row) ? row[f.date!] : null;
    if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(raw))
      throw new GarminError("schema");
    map.get(raw.slice(0, 10))?.push(f.name === "sleep" ? sleepRecord(row) : row);
  }
  for (const [d, items] of map)
    byDate[d] = f.list ? { [f.list]: items } : items;
  return byDate;
}
export function gmt(v: unknown): number | null {
  // GMT fields may omit the ISO timezone suffix. Local timestamps never pass through this parser.
  if (typeof v !== "string" || !/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(v))
    return null;
  const ms = Date.parse(
    v.replace(" ", "T") + (/Z$|[+-]\d\d:\d\d$/.test(v) ? "" : "Z"),
  );
  return Number.isFinite(ms) ? ms : null;
}
export function normalize(family: string, date: string, payload: unknown) {
  const day = blank(date);
  for (const m of registry) {
    if (m.family !== family || m.reason || m.type === "tuple") continue;
    const v = reading(payload, m.path).values;
    if (
      v.length === 1 &&
      (m.type === "tuple" ||
        !["number", "string", "boolean"].includes(m.type) ||
        typeof v[0] === m.type)
    )
      day.values[m.id] = v[0];
  }
  // Garmin's latest daily Body Battery may have no measurement timestamp.
  // Leave measured empty unless the observation itself carries one.
  return day;
}
export function activityRecord(v: unknown): Activity {
  if (
    !object(v) ||
    typeof v.startTimeLocal !== "string" ||
    !/^\d{4}-\d\d-\d\d/.test(v.startTimeLocal) ||
    !/^\d{1,19}$/.test(String(v.activityId)) ||
    (typeof v.activityId === "number" && !Number.isSafeInteger(v.activityId))
  )
    throw new GarminError("schema");
  const n = (k: string) =>
    typeof v[k] === "number" && Number.isFinite(v[k]) ? (v[k] as number) : null;
  return {
    id: String(v.activityId),
    day: v.startTimeLocal.slice(0, 10),
    name: typeof v.activityName === "string" ? v.activityName : "Тренировка",
    sport:
      object(v.activityType) && typeof v.activityType.typeKey === "string"
        ? v.activityType.typeKey
        : "other",
    start: v.startTimeLocal.replace(" ", "T"),
    duration: n("duration"),
    distance: n("distance"),
    calories: n("calories"),
    heartRate: n("averageHR"),
  };
}
export function detailFor(family: string, payload: unknown): Detail {
  if (family === "night") payload = sleepRecord(payload);
  const readings: Record<string, Reading> = {};
  for (const m of registry) {
    if (family !== m.family || m.reason) continue;
    const r = reading(payload, m.path);
    if (r.values.length) readings[m.id] = r;
  }
  const result: Detail = { readings, series: {}, phases: [] };
  if (family === "pulse" && object(payload))
    result.series.rhr = decodeTuples(
      payload.heartRateValues,
      payload.heartRateValueDescriptors,
      {
        keyName: "key",
        indexName: "index",
        timeKey: "timestamp",
        valueKey: "heartrate",
        min: 1,
      },
    );
  if (family === "spo2" && object(payload))
    result.series.spo2 = decodeTuples(
      payload.spO2SingleValues,
      payload.spO2SingleValuesDescriptorList,
      {
        keyName: "spo2ValueDescriptorKey",
        indexName: "spo2ValueDescriptorIndex",
        timeKey: "timestamp",
        valueKey: "spo2Reading",
        min: 0,
        max: 100,
      },
    );
  if (family === "battery" && Array.isArray(payload) && object(payload[0])) {
    const p = payload[0];
    result.series.battery = decodeTuples(
      p.bodyBatteryValuesArray,
      p.bodyBatteryValueDescriptorDTOList,
      {
        keyName: "bodyBatteryValueDescriptorKey",
        indexName: "bodyBatteryValueDescriptorIndex",
        timeKey: "timestamp",
        valueKey: "bodyBatteryLevel",
        min: 0,
        max: 100,
      },
    );
  }
  if (
    family === "hrvNight" &&
    object(payload) &&
    Array.isArray(payload.hrvReadings)
  ) {
    result.series.hrv = payload.hrvReadings.flatMap((x) => {
      const t = object(x) ? gmt(x.readingTimeGMT) : null;
      return t !== null && object(x)
        ? [
            {
              time: t,
              value: typeof x.hrvValue === "number" ? x.hrvValue : null,
            },
          ]
        : [];
    });
  }
  return result;
}
export function inspectSchema(family: string, payload: unknown) {
  const f = familyByName[family],
    metrics = registry.filter((m) => m.family === family);
  const byPath = new Map(metrics.map((m) => [m.path, m])),
    mapPrefixes = new Set(
      metrics
        .filter((m) => m.path.includes(".*"))
        .map((m) => m.path.split(".*")[0]),
    );
  const fields = new Map<string, Set<string>>(),
    unexpected = new Set<string>(),
    errors = new Set<string>();
  function scan(v: unknown, path: string) {
    if (v == null) return;
    const expected = byPath.get(path);
    if (
      expected &&
      ["number", "string", "boolean"].includes(expected.type) &&
      typeof v !== expected.type
    )
      errors.add(path);
    if (Array.isArray(v)) {
      for (const child of v) scan(child, path + "[]");
      return;
    }
    if (object(v)) {
      for (const [key, child] of Object.entries(v)) {
        // Mask dynamic map keys, including user-supplied strings. Never log a payload value.
        const p = (path ? path + "." : "") + key;
        const prefix = (path ? path + "." : "") + "*";
        if (mapPrefixes.has(path)) {
          scan(child, prefix);
          continue;
        }
        if (!/^[A-Za-z_][\w]{0,70}$/.test(key)) {
          unexpected.add((path || "$") + ".<key>");
          continue;
        }
        scan(child, p);
      }
      return;
    }
    const m = byPath.get(path);
    if (!m) {
      unexpected.add(path);
      return;
    }
    let types = fields.get(path);
    if (!types) {
      types = new Set();
      fields.set(path, types);
    }
    types.add(typeof v);
    if (
      m.type !== "tuple" &&
      ["string", "number", "boolean"].includes(m.type) &&
      m.type !== typeof v
    )
      errors.add(path);
  }
  if (f) scan(payload, "");
  return { fields, unexpected, errors };
}
export const metricById = (id: string) => paths.get(id);
export function journals() {
  return new Set(
    (process.env.GARMIN_JOURNALS ?? "")
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean),
  );
}
export function consentFor(path: string) {
  if (/hydrat|sweatLossInML/i.test(path)) return "hydration";
  if (
    /consumedKilocalories|netCalorieGoal|remainingKilocalories|consumedGoal|consumedRemaining|consumedValue|includesCalorieConsumedData/i.test(
      path,
    )
  )
    return "food";
  return undefined;
}
export function redactJournals(v: unknown, allowed: Set<string>): unknown {
  if (Array.isArray(v)) return v.map((x) => redactJournals(x, allowed));
  if (!object(v)) return v;
  return Object.fromEntries(
    Object.entries(v)
      .filter(([k]) => {
        const scope = consentFor(k);
        return !scope || allowed.has(scope);
      })
      .map(([k, x]) => [k, redactJournals(x, allowed)]),
  );
}
