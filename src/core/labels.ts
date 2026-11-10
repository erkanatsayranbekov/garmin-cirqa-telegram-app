import type { Group, Metric } from "./model";
type Label = [string, string, Group, string, Metric["aggregation"]];
export const labels: Record<string, Label> = {
  battery: ["Body Battery", "Body Battery", "Body Battery", "", "mean"],
  batteryMin: [
    "Минимум энергии",
    "Body Battery minimum",
    "Body Battery",
    "",
    "mean",
  ],
  batteryMax: [
    "Максимум энергии",
    "Body Battery maximum",
    "Body Battery",
    "",
    "mean",
  ],
  charge: ["Заряд", "Body Battery charged", "Body Battery", "", "mean"],
  drain: ["Расход", "Body Battery drained", "Body Battery", "", "mean"],
  sleep: ["Длительность сна", "Sleep duration", "Сон", "с", "mean"],
  sleepScore: ["Оценка сна", "Sleep score", "Сон", "балл", "mean"],
  deep: ["Глубокий сон", "Deep sleep", "Сон", "с", "mean"],
  light: ["Лёгкий сон", "Light sleep", "Сон", "с", "mean"],
  rem: ["REM-сон", "REM sleep", "Сон", "с", "mean"],
  awake: ["Бодрствование", "Awake", "Сон", "с", "mean"],
  sleepStart: ["Начало сна", "Sleep start", "Сон", "", "none"],
  sleepEnd: ["Пробуждение", "Sleep end", "Сон", "", "none"],
  rhr: ["Пульс в покое", "Resting heart rate", "Пульс", "уд/мин", "mean"],
  hrMax: [
    "Максимальный пульс",
    "Maximum heart rate",
    "Пульс",
    "уд/мин",
    "mean",
  ],
  hrMin: ["Минимальный пульс", "Minimum heart rate", "Пульс", "уд/мин", "mean"],
  hrv: ["Ночная ВСР", "Nightly HRV", "HRV", "мс", "mean"],
  stress: ["Уровень стресса", "Average stress", "Стресс", "", "mean"],
  steps: ["Шаги", "Steps", "Движение", "шагов", "sum"],
  stepGoal: ["Цель по шагам", "Step goal", "Движение", "шагов", "none"],
  distance: ["Дистанция", "Distance", "Движение", "м", "sum"],
  calories: ["Расход калорий", "Total kilocalories", "Движение", "ккал", "sum"],
  activeCalories: [
    "Активные калории",
    "Active kilocalories",
    "Движение",
    "ккал",
    "sum",
  ],
  intensity: [
    "Умеренная интенсивность",
    "Intensity minutes",
    "Движение",
    "мин",
    "sum",
  ],
  respiration: [
    "Частота дыхания",
    "Respiration",
    "Дыхание и SpO₂",
    "вдох/мин",
    "mean",
  ],
  spo2: [
    "Насыщение кислородом",
    "Pulse Oximetry SpO₂",
    "Дыхание и SpO₂",
    "%",
    "mean",
  ],
};
export function formatted(id: string, v: unknown, unit?: string) {
  if (v == null) return "—";
  if (
    (id === "sleepStart" || id === "sleepEnd") &&
    (typeof v === "string" || typeof v === "number")
  ) {
    const d = new Date(
      typeof v === "string" && !/Z$|[+-]\d\d:\d\d$/.test(v)
        ? v.replace(" ", "T") + "Z"
        : v,
    );
    return Number.isNaN(+d)
      ? String(v)
      : d.toLocaleTimeString("ru-RU", {
          timeZone: "Asia/Almaty",
          hour: "2-digit",
          minute: "2-digit",
        });
  }
  if (typeof v !== "number") return String(v);
  const u = unit ?? labels[id]?.[3] ?? "";
  if (u === "с") {
    const m = Math.round(v / 60);
    return Math.floor(m / 60) > 0
      ? Math.floor(m / 60) + " ч " + (m % 60) + " мин"
      : m + " мин";
  }
  if (u === "м" && v >= 1000)
    return (
      (v / 1000).toLocaleString("ru-RU", { maximumFractionDigits: 2 }) + " км"
    );
  return (
    v.toLocaleString("ru-RU", { maximumFractionDigits: 2 }) + (u ? " " + u : "")
  );
}
