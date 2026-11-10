import contract from "./contract.json";
import { families } from "./families";
import { deviceCapabilities } from "./device";
import { fitFields } from "./fit";
import { labels } from "../core/labels";
import type { Metric, Group } from "../core/model";
type Schema = {
  allOf?: Schema[];
  type?: string;
  properties?: Record<string, Schema>;
  $ref?: string;
  items?: Schema;
  additionalProperties?: Schema | boolean;
  "x-unit-ru"?: string;
};
const schemas = contract.components.schemas as Record<string, Schema>;
const operations = contract.paths as Record<
  string,
  {
    get: {
      responses: Record<
        string,
        { content?: Record<string, { schema?: Schema }> }
      >;
    };
  }
>;

const aliases: Record<string, string> = {
  "daily.data[].bodyBattery.latestValue": "battery",
  "daily.data[].bodyBattery.minValue": "batteryMin",
  "daily.data[].bodyBattery.maxValue": "batteryMax",
  "daily.data[].bodyBattery.chargedValue": "charge",
  "daily.data[].bodyBattery.drainedValue": "drain",
  "daily.data[].heartRate.restingValue": "rhr",
  "daily.data[].heartRate.minValue": "hrMin",
  "daily.data[].heartRate.maxValue": "hrMax",
  "daily.data[].movement.steps.value": "steps",
  "daily.data[].movement.steps.goal": "stepGoal",
  "daily.data[].movement.steps.distanceInMeters": "distance",
  "daily.data[].stress.avgLevel": "stress",
  "daily.data[].calories.burnedTotal": "calories",
  "daily.data[].calories.burnedActive": "activeCalories",
  "daily.data[].intensityMinutes.moderate": "intensity",
  "daily.data[].respiration.avgValue": "respiration",
  "daily.data[].pulseOx.avgValue": "spo2",
  "sleep.[].sleepTimeSeconds": "sleep",
  "sleep.[].deepSleepSeconds": "deep",
  "sleep.[].lightSleepSeconds": "light",
  "sleep.[].remSleepSeconds": "rem",
  "sleep.[].awakeSleepSeconds": "awake",
  "sleep.[].sleepStartTimestampGMT": "sleepStart",
  "sleep.[].sleepEndTimestampGMT": "sleepEnd",
  "hrv.hrvSummaries[].lastNightAvg": "hrv",
};
const common: Record<string, string> = {
  calendarDate: "Дата Garmin",
  status: "Статус",
  lastNight5MinHigh: "Максимальная ВСР за 5 минут ночью",
  weeklyAvg: "Средняя ВСР за неделю",
  balancedLow: "Нижняя граница диапазона ВСР",
  balancedUpper: "Верхняя граница диапазона ВСР",
  fitnessAge: "Спортивный возраст",
  chronologicalAge: "Календарный возраст",
  lastUpdated: "Дата оценки",
  aerobicTrainingEffect: "Аэробный тренировочный эффект",
  anaerobicTrainingEffect: "Анаэробный тренировочный эффект",
  activityTrainingLoad: "Тренировочная нагрузка",
  vO2MaxValue: "Оценка VO₂ max",
  napTimeSeconds: "Дневной сон",
  awakeCount: "Количество пробуждений",
  avgSleepStress: "Стресс во сне",
  breathingDisruptionSeverity: "Вариации дыхания во сне",
  lastSleepMidpointMins: "Середина последнего сна",
  hrvValue: "Ночные отсчёты ВСР",
  runningCadence: "Каденс бега",
  restStressDuration: "Продолжительность отдыха",
  sleepNeedBaselineMins: "Базовая потребность во сне",
  lowestSpO2: "Минимум SpO₂",
  avgSleepSpO2: "SpO₂ во сне",
  sleepScoreFeedback: "Комментарий к оценке сна",
  bodyFat: "Доля жира",
  weight: "Вес",
  bmi: "ИМТ",
  valueInML: "Вода за день",
  avgHeartRate: "Средний пульс",
  averageHR: "Средний пульс",
  burnedResting: "Базовые калории",
  vigorous: "Высокая интенсивность",
  lowStressDurationInMillis: "Время низкого стресса",
  highStressDurationInMillis: "Время высокого стресса",
  mediumStressDurationInMillis: "Время среднего стресса",
  restDurationInMillis: "Время отдыха",
};
const skipMeta =
  /userProfile|owner|[uU][uU][iI][dD]|displayName|imageUrl|photo|comment|privacy|author|likedBy|[uU]ser[Nn]ote|^id$|^userId$|canEdit|canDelete|accessControl|description|^notes$|feedbackPhrase|[vV]ideoUrl|activityLike/i;
function unit(path: string) {
  if (/milliseconds|InMillis/i.test(path)) return "мс";
  if (/seconds$/i.test(path)) return "с";
  if (/InMeters$|Meters$/.test(path)) return "м";
  if (/InML$|InMl$/i.test(path)) return "мл";
  if (/minutes$|mins$/i.test(path)) return "мин";
  if (/kilocalories$/i.test(path)) return "ккал";
  if (/percentage$|percent$/i.test(path)) return "%";
  return "";
}
function groupFor(p: string, initial: Group): Group {
  if (/bodyBattery/i.test(p)) return "Body Battery";
  if (/heartRate|restingHeart|[.]rhr/i.test(p)) return "Пульс";
  if (/sleep|night/i.test(p) && initial !== "HRV") return "Сон";
  if (/stress/i.test(p)) return "Стресс";
  if (/respiration|pulseox|spo2/i.test(p)) return "Дыхание и SpO₂";
  return initial;
}
const words: Record<string, string> = {
  avg: "среднее",
  average: "среднее",
  max: "максимум",
  min: "минимум",
  lowest: "минимум",
  highest: "максимум",
  duration: "длительность",
  distance: "дистанция",
  speed: "скорость",
  cadence: "каденс",
  steps: "шаги",
  training: "тренировка",
  activity: "активность",
  score: "оценка",
  scores: "оценки",
  sleep: "сон",
  heart: "сердце",
  rate: "частота",
  stress: "стресс",
  respiration: "дыхание",
  temperature: "температура",
  time: "время",
  start: "начало",
  end: "конец",
  weight: "вес",
  body: "тело",
  oxygen: "кислород",
  zone: "зона",
  power: "мощность",
  calories: "калории",
  energy: "энергия",
  fat: "жир",
  muscle: "мышцы",
  bone: "кость",
  mass: "масса",
  hydration: "вода",
  elevation: "высота",
  altitude: "высота",
  gain: "набор",
  loss: "снижение",
  running: "бег",
  biking: "велосипед",
  swim: "плавание",
  count: "количество",
  load: "нагрузка",
  recovery: "восстановление",
  laps: "круги",
  lap: "круг",
  sets: "подходы",
  reps: "повторения",
  exercise: "упражнение",
  ascent: "подъём",
  descent: "спуск",
  length: "длина",
  total: "всего",
  baseline: "база",
  level: "уровень",
  resting: "покой",
  water: "вода",
  intensity: "интенсивность",
  vigorous: "высокая",
  moderate: "умеренная",
  period: "период",
  cycle: "цикл",
  goal: "цель",
  intake: "потребление",
  carbohydrates: "углеводы",
  protein: "белок",
  fiber: "клетчатка",
  sodium: "натрий",
  food: "питание",
};
function searchable(name: string) {
  const tokens = name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-zа-яё]+/i);
  return tokens
    .map((t) => words[t])
    .filter(Boolean)
    .join(" ");
}
const pretty = (s: string) =>
  s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ");
const baseEvidence =
  "Garmin Connect Personal API · OpenAPI 3.0.1 · версия 1.0.0";
export const registry: Metric[] = [];
for (const family of families) {
  const push = (
    path: string,
    type: string,
    sourceUnit?: string,
    extraReason?: string,
  ) => {
    const key = family.name + "." + path,
      id = aliases[key] ?? key,
      name = path.split(".").at(-1) ?? path,
      label = labels[id];
    const reason =
      family.why ??
      (skipMeta.test(path)
        ? "Служебное поле, социальный контент или идентификатор."
        : /dive|apnea|videoGame|gameName|gameType|decoDive|endCns|startCns/i.test(
              path,
            )
          ? "Дайвинг или игровые события. Источник CIRQA для этого спортивного профиля не подтверждён."
          : extraReason);
    const group =
      label?.[2] ?? (family.consent ? "Журналы" : groupFor(path, family.group));
    const periodAggregate: Metric["aggregation"] =
      label?.[4] ??
      (type === "number" &&
      family.load !== "detail" &&
      family.load !== "activity" &&
      family.group !== "Журналы" &&
      /Week|rolling|lastSeven/i.test(path)
        ? "none"
        : type === "number" &&
            /lastNight5MinHigh|fitnessAge$|avgSleepStress$|avgHeartRate$|avgSleepSpO2$|lowestSpO2$/.test(
              path,
            ) &&
            ["fitness", "sleep", "hrv"].includes(family.name)
          ? "mean"
          : "none");
    registry.push({
      id,
      label:
        label?.[0] ??
        common[name] ??
        pretty(path.replace(/^data\[\]\.|^\[\]\./, "")),
      english: label?.[1] ?? pretty(name) + " " + searchable(path),
      group,
      unit: label?.[3] ?? sourceUnit ?? unit(path),
      type,
      family: family.name,
      path,
      endpoint: family.endpoint,
      origin: "Garmin Connect",
      device: family.consent
        ? "Журнал аккаунта"
        : family.name.includes("activ") || group === "Тренировки"
          ? "Зависит от устройства или датчика записи"
          : label
            ? "Возможность устройства подтверждена на уровне семейства"
            : "Устройство конкретной записи не установлено",
      aggregation: periodAggregate,
      grain:
        family.load === "activity"
          ? "тренировка"
          : /\[\].+\[\]|(Readings|Array|Values)\[\]/.test(path)
            ? "запись"
            : "сводка или поле записи",
      evidence: baseEvidence,
      reason,
    });
  };
  function visit(node: Schema, path: string, depth = 0) {
    if (depth > 24) throw Error("Unexpected recursive Garmin schema");
    if (node.allOf) {
      for (const child of node.allOf) visit(child, path, depth + 1);
      return;
    }
    if (node.$ref) {
      const name = node.$ref.split("/").pop()!;
      visit(schemas[name], path, depth + 1);
      return;
    }
    if (node.items) {
      visit(node.items, path + "[]", depth + 1);
      return;
    }
    if (node.properties) {
      for (const [key, child] of Object.entries(node.properties))
        visit(child, (path ? path + "." : "") + key, depth + 1);
      return;
    }
    if (
      node.additionalProperties &&
      typeof node.additionalProperties === "object"
    ) {
      visit(node.additionalProperties, path + ".*", depth + 1);
      return;
    }
    push(
      path,
      node.type === "integer"
        ? "number"
        : node.type === "object"
          ? "tuple"
          : (node.type ?? "unknown"),
      node["x-unit-ru"],
    );
  }
  const root =
    operations[family.endpoint]?.get.responses["200"].content?.[
      "application/json"
    ]?.schema;
  if (!root) throw Error("Missing response schema for " + family.name);
  visit(root, "");
}
for (const [group, fields] of Object.entries(fitFields))
  for (const f of Object.values(fields)) {
    registry.push({
      id: "fit." + group + "." + f.name,
      label: common[f.name] ?? pretty(f.name),
      english: pretty(f.name) + " " + searchable(f.name),
      group: "Тренировки",
      unit: f.unit,
      type: f.type,
      family: "fit",
      path: group + "[]." + f.name,
      endpoint: "/download-service/files/activity/{activityId}",
      origin: "Файл FIT",
      device: "Датчик или устройство тренировки",
      aggregation: "none",
      grain: group,
      evidence: "Garmin FIT Global Profile",
    });
  }
for (const [feature, reason] of Object.entries({
  trainingReadiness:
    "Отдельный объект готовности и его компоненты отсутствуют в Personal API.",
  trainingStatus: "В контракте нет истории Training Status.",
  recoveryTime: "Не найдено документированное поле времени восстановления.",
  healthStatus: "Нет сводного контракта Health Status.",
  skinTemperature:
    "Не найден подтверждённый путь ночной температуры кожи или отклонения.",
  lifestyle: "У Personal API нет маршрута журнала привычек.",
  sleepConsistency: "Отдельная оценка регулярности не описана.",
  sleepMovement:
    "Нет интервалов ночных движений и последовательности фаз в DailySleepDTO.",
})) {
  const cap = deviceCapabilities[feature as keyof typeof deviceCapabilities];
  registry.push({
    id: "unavailable." + feature,
    label: cap.label,
    english: feature,
    group: feature.startsWith("sleep")
      ? "Сон"
      : feature === "skinTemperature"
        ? "Дыхание и SpO₂"
        : feature === "lifestyle"
          ? "Журналы"
          : "Форма",
    unit: "",
    family: "unavailable",
    path: "—",
    endpoint: "—",
    type: "—",
    grain: "—",
    origin: "Garmin Connect",
    device: cap.origin,
    aggregation: "none",
    evidence: cap.evidence,
    reason,
  });
}
