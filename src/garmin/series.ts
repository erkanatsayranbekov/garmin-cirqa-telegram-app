import type { Point } from "../core/model";
type Descriptor = {
  keyName: string;
  indexName: string;
  timeKey: string;
  valueKey: string;
  min?: number;
  max?: number;
};
export function decodeTuples(
  rows: unknown,
  descriptors: unknown,
  config: Descriptor,
): Point[] {
  if (!Array.isArray(rows) || !Array.isArray(descriptors)) return [];
  const indices = new Map<string, number>(),
    used = new Set<number>();
  for (const d of descriptors) {
    const k = d?.[config.keyName],
      i = d?.[config.indexName];
    if (
      typeof k !== "string" ||
      !Number.isInteger(i) ||
      i < 0 ||
      indices.has(k) ||
      used.has(i)
    )
      return [];
    indices.set(k, i);
    used.add(i);
  }
  const ti = indices.get(config.timeKey),
    vi = indices.get(config.valueKey);
  if (ti === undefined || vi === undefined) return [];
  return rows
    .flatMap((row) => {
      if (!Array.isArray(row)) return [];
      const t = row[ti],
        v = row[vi];
      if (
        typeof t !== "number" ||
        t < Date.UTC(1990, 0, 1) ||
        t > Date.UTC(2200, 0, 1)
      )
        return [];
      return [
        {
          time: t,
          value:
            typeof v === "number" &&
            Number.isFinite(v) &&
            v >= (config.min ?? -Infinity) &&
            v <= (config.max ?? Infinity)
              ? v
              : null,
        },
      ];
    })
    .sort((a, b) => a.time - b.time);
}
