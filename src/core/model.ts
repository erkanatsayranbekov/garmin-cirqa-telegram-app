export type Scalar = number | string | boolean;
export type Group =
  | "Сон"
  | "Пульс"
  | "HRV"
  | "Body Battery"
  | "Стресс"
  | "Дыхание и SpO₂"
  | "Движение"
  | "Тренировки"
  | "Форма"
  | "Журналы";
export type Metric = {
  id: string;
  label: string;
  english: string;
  group: Group;
  unit: string;
  family: string;
  path: string;
  endpoint: string;
  type: string;
  origin: string;
  device: string;
  aggregation: "sum" | "mean" | "none";
  grain: string;
  evidence: string;
  reason?: string;
};
export type Point = { time: number; value: number | null };
export type Phase = {
  start: number;
  end: number;
  stage: "deep" | "light" | "rem" | "awake";
};
export type State =
  | "ok"
  | "missing"
  | "access"
  | "temporary"
  | "schema"
  | "configuration"
  | "http"
  | "size";
export type Reading = { values: Scalar[]; times?: (string | null)[] };
export type Day = {
  date: string;
  values: Record<string, Scalar>;
  issues: Record<string, State>;
  retrieved: string | null;
  measured: Record<string, number>;
};
export type Activity = {
  id: string;
  day: string;
  name: string;
  sport: string;
  start: string | null;
  duration: number | null;
  distance: number | null;
  calories: number | null;
  heartRate: number | null;
};
export type ActivityDetail = {
  activity: Activity;
  fields: Record<string, Reading>;
  workouts?: unknown;
  fit?: unknown;
  issues?: string[];
};
export type Detail = {
  readings: Record<string, Reading>;
  series: Record<string, Point[]>;
  phases: Phase[];
  ranges?: { day: string; min: number | null; max: number | null }[];
  issue?: State;
};
export type Dashboard = {
  today: string;
  days: Day[];
  activities: Activity[];
  retrieved: string | null;
  statuses: Record<string, State>;
  sync?: string;
};
export const zone = "Asia/Almaty";
export const fmt = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
export function civil(date: Date = new Date(), tz = zone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (key: string) => parts.find((p) => p.type === key)?.value;
  return [part("year"), part("month"), part("day")].join("-");
}
export function shift(day: string, by: number) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}
export function range(end: string, n: number) {
  return Array.from({ length: n }, (_, i) => shift(end, i - n + 1));
}
export function dateLabel(
  day: string,
  opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long" },
) {
  return new Date(day + "T12:00:00Z").toLocaleDateString("ru-RU", {
    ...opts,
    timeZone: "UTC",
  });
}
export function clock(value: number | string) {
  return new Date(value).toLocaleTimeString("ru-RU", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
  });
}
export function duration(sec: number) {
  const m = Math.round(sec / 60);
  return Math.floor(m / 60) + " ч " + String(m % 60).padStart(2, "0") + " мин";
}
export function blank(date: string): Day {
  return { date, values: {}, issues: {}, retrieved: null, measured: {} };
}
export function number(day: Day | undefined, id: string): number | null {
  const v = day?.values[id];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
export function aggregate(
  values: (number | null)[],
  mode: Metric["aggregation"],
) {
  const nums = values.filter((v): v is number => v !== null);
  if (!nums.length || mode === "none") return null;
  return nums.reduce((a, b) => a + b, 0) / (mode === "mean" ? nums.length : 1);
}
export function rhrDelta(days: Day[], end: string) {
  const completed = range(shift(end, -1), 14);
  const values = completed.map((date) =>
    number(
      days.find((d) => d.date === date),
      "rhr",
    ),
  );
  const a = values
    .slice(0, 7)
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  const b = values
    .slice(7)
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  const med = (v: number[]) =>
    (v[Math.floor((v.length - 1) / 2)] + v[Math.floor(v.length / 2)]) / 2;
  return {
    delta: a.length >= 5 && b.length >= 5 ? med(b) - med(a) : null,
    previous: a.length,
    current: b.length,
  };
}
export const reasons: Record<State, string> = {
  ok: "Значение получено",
  missing: "За выбранный день нет измерений",
  access: "Доступ Garmin истёк или отозван",
  temporary: "Garmin временно недоступен",
  schema: "Ответ отличается от контракта",
  configuration: "Подключение не настроено",
  http: "Garmin отклонил запрос",
  size: "Превышен лимит размера ответа",
};
