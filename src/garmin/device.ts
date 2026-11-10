// Product capabilities and account-level provenance. Observation is determined at runtime.
const manual =
  "https://www8.garmin.com/manuals/webhelp/GUID-D3BE589F-1A6C-4B6F-9ABC-07DB9AA6C739/EN-US/";
export const deviceEvidence = {
  product: "https://www.garmin.com/en-GB/p/1989182/",
  launch:
    "https://www.garmin.com/en-US/newsroom/press-release/wearables-health/meet-cirqa-smart-band-the-screen-free-health-and-fitness-tracker-from-garmin/",
  health: manual + "GUID-EB0F3B24-4154-4DF1-B1B2-1EC42D1AFF0A.html",
  profile: manual + "GUID-E72380FD-50F8-4176-94F9-CA261A58AF8C.html",
  activities: manual + "GUID-A8BD9264-7716-4AE7-9A95-69E1E40AE390.html",
  battery: manual + "GUID-E944BD19-189D-4477-B72D-58A0B28BEE1E.html",
  home: "https://www8.garmin.com/manuals-apac/webhelp/cirqasmartband/EN-SG/GUID-82715C90-D032-4752-8C67-A1A08821E40A-7797.html",
  sleep:
    "https://www8.garmin.com/manuals-apac/webhelp/cirqasmartband/EN-SG/GUID-A92E4DF0-8A3F-4584-AFC1-E75DA487CD35-2559.html",
  breathing: "https://support.garmin.com/en-US/?faq=efzfZVuaKM8fLFgE36jvG9",
  load: "https://support.garmin.com/en-US/?faq=SEkNpdGyhR917js0qQL3Q6",
  connectedGps: "https://support.garmin.com/en-GB/?faq=0aPZYBMrrC38wtLAPuniP9",
  fit: "https://developer.garmin.com/fit/articles/file-types/activity.html",
} as const;

type Origin = "cirqa" | "phone" | "account" | "activity-file" | "unconfirmed";
type Evidence = keyof typeof deviceEvidence;
function capability(label: string, origin: Origin, evidence: Evidence) {
  return { label, origin, evidence };
}

export const deviceCapabilities = {
  sleep: capability("Время и фазы сна", "cirqa", "sleep"),
  sleepScore: capability("Оценка сна", "cirqa", "sleep"),
  sleepMovement: capability("Движения во сне", "cirqa", "sleep"),
  naps: capability("Дневной сон", "cirqa", "product"),
  sleepCoach: capability("Рекомендованная длительность сна", "cirqa", "sleep"),
  sleepConsistency: capability("Регулярность сна", "cirqa", "product"),
  sleepAlignment: capability(
    "Соответствие циркадному ритму",
    "cirqa",
    "product",
  ),
  heartRate: capability("Пульс", "cirqa", "health"),
  heartRateZones: capability("Настройки зон пульса", "account", "profile"),
  hrv: capability(
    "Вариабельность сердечного ритма и HRV Status",
    "cirqa",
    "launch",
  ),
  bodyBattery: capability("Body Battery", "cirqa", "battery"),
  stress: capability("Стресс", "cirqa", "health"),
  respiration: capability("Частота дыхания", "cirqa", "home"),
  breathingVariations: capability(
    "Вариации дыхания во сне",
    "cirqa",
    "breathing",
  ),
  pulseOx: capability("Насыщение крови кислородом", "cirqa", "health"),
  skinTemperature: capability("Ночная температура кожи", "cirqa", "product"),
  healthStatus: capability("Health Status", "cirqa", "home"),
  steps: capability("Шаги и цель", "cirqa", "health"),
  distance: capability("Дистанция", "cirqa", "activities"),
  intensityMinutes: capability("Минуты интенсивности", "cirqa", "health"),
  calories: capability("Энергозатраты", "cirqa", "activities"),
  pushes: capability("Толчки в режиме коляски", "cirqa", "activities"),
  autoActivity: capability(
    "Автоматическое определение активности",
    "cirqa",
    "activities",
  ),
  laps: capability("Круги", "cirqa", "activities"),
  repetitions: capability("Повторения упражнений", "cirqa", "activities"),
  route: capability("Маршрут по GPS телефона", "phone", "connectedGps"),
  sessionSensors: capability(
    "Данные датчиков тренировки",
    "activity-file",
    "fit",
  ),
  floors: capability("Этажи", "unconfirmed", "activities"),
  fitnessAge: capability("Спортивный возраст", "cirqa", "profile"),
  vo2Max: capability("Оценка VO₂ max", "cirqa", "profile"),
  trainingReadiness: capability("Готовность к тренировке", "cirqa", "launch"),
  trainingStatus: capability("Тренировочный статус", "cirqa", "launch"),
  trainingLoad: capability("Тренировочная нагрузка", "cirqa", "load"),
  trainingEffect: capability("Тренировочный эффект", "cirqa", "product"),
  recoveryTime: capability("Время восстановления", "cirqa", "launch"),
  weight: capability("Вес и состав тела", "account", "home"),
  hydration: capability("Потребление воды", "account", "home"),
  nutrition: capability("Питание", "account", "home"),
  menstrualCycle: capability("Журнал цикла", "account", "home"),
  lifestyle: capability("Журнал привычек", "account", "home"),
} as const;
export type DeviceCapabilityId = keyof typeof deviceCapabilities;

// These require an explicit documented field match before they become API metrics.
export const deviceCoverageCandidates: readonly DeviceCapabilityId[] = [
  "sleepCoach",
  "sleepConsistency",
  "sleepAlignment",
  "sleepMovement",
  "breathingVariations",
  "healthStatus",
  "trainingReadiness",
  "trainingStatus",
  "trainingLoad",
  "recoveryTime",
  "pushes",
  "floors",
  "lifestyle",
  "menstrualCycle",
];
