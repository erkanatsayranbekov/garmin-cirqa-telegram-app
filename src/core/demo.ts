import {
  blank,
  range,
  shift,
  type Activity,
  type Dashboard,
  type Detail,
  type Phase,
  type Point,
} from "./model";
// A fixed example day keeps the demo reproducible and never implies a recent real sync.
export const demoDate = "2026-11-10";
const sample = (i: number, base: number, spread: number) =>
  Math.round(
    base + spread * (Math.sin(i * 1.9) * 0.6 + Math.cos(i * 0.73) * 0.4),
  );
const dayTime = (day: string, hour: number) =>
  Date.parse(day + "T00:00:00+05:00") + hour * 3600000;
export function demoOverview(): Dashboard {
  const dates = range(demoDate, 180);
  const days = dates.map((date, i) => {
    const d = blank(date);
    if (i === dates.length - 9) return d;
    const sleep = sample(i, 455, 47) * 60,
      start = dayTime(date, 7.1) - sleep - 1200;
    d.values = {
      sleep,
      sleepScore: sample(i, 83, 9),
      deep: Math.round(sleep * 0.21),
      rem: Math.round(sleep * 0.25),
      light: Math.round(sleep * 0.54),
      awake: 1200,
      sleepStart: start,
      sleepEnd: dayTime(date, 7.1),
      battery: sample(i, 69, 17),
      charge: sample(i, 49, 10),
      drain: sample(i, 24, 10),
      batteryMin: sample(i, 26, 9),
      batteryMax: sample(i, 85, 8),
      rhr: sample(i, 56, 4),
      hrMin: sample(i, 48, 4),
      hrMax: sample(i, 128, 24),
      steps: i === dates.length - 10 ? 0 : sample(i, 8250, 3700),
      stepGoal: 10000,
      hrv: sample(i, 58, 11),
      stress: sample(i, 28, 13),
      distance: sample(i, 5800, 1800),
      calories: sample(i, 2200, 220),
      activeCalories: sample(i, 415, 132),
      respiration: sample(i, 15, 2),
      spo2: sample(i, 97, 2),
      intensity: sample(i, 32, 18),
    };
    if (i === dates.length - 1)
      Object.assign(d.values, {
        battery: 76,
        charge: 52,
        drain: 21,
        batteryMin: 37,
        batteryMax: 94,
        sleep: 27720,
        deep: 5820,
        rem: 6960,
        light: 14940,
        awake: 1020,
        rhr: 54,
        steps: 7842,
        hrv: 62,
        sleepScore: 86,
      });
    d.values.sleepStart =
      Number(d.values.sleepEnd) -
      (Number(d.values.sleep) + Number(d.values.awake)) * 1000;
    if (i === dates.length - 4) {
      delete d.values.spo2;
      d.issues.spo2 = "temporary";
    }
    d.measured.battery = dayTime(date, 18 + 42 / 60);
    d.retrieved = new Date(dayTime(date, 18 + 46 / 60)).toISOString();
    return d;
  });
  const activities: Activity[] = dates
    .slice(-90)
    .filter((_, i) => i % 3 === 1 || i === 89)
    .reverse()
    .map((day, i) => ({
      id: String(1000 + i),
      day,
      name: ["Силовая тренировка", "Вечерняя прогулка", "Утренняя пробежка"][
        i % 3
      ],
      sport: ["strength_training", "walking", "running"][i % 3],
      start: day + (i % 3 === 2 ? "T07:00:00+05:00" : "T16:30:00+05:00"),
      duration: [2730, 3680, 2180][i % 3],
      distance: [null, 4800, 5500][i % 3],
      calories: [312, 224, 385][i % 3],
      heartRate: [118, 97, 146][i % 3],
    }));
  return {
    today: demoDate,
    days,
    activities,
    retrieved: days.at(-1)!.retrieved,
    statuses: {},
  };
}
export function demoDetail(day: string): Detail {
  const d = demoOverview().days.find((d) => d.date === day);
  if (!d || !Object.keys(d.values).length)
    return { readings: {}, series: {}, phases: [] };
  const battery = Number(d.values.battery);
  const shape = [
    37, 41, 39, 48, 53, 55, 64, 63, 72, 76, 83, 87, 91, 93, 94, 89, 84, 86, 79,
    82, 78, 80, 74, 76,
  ];
  const wave = (base: number, span: number): Point[] =>
    Array.from({ length: 58 }, (_, i) => ({
      time: dayTime(day, i / 3),
      value: i === 34 ? null : sample(i, base, span),
    }));
  const vals = {
    battery: shape.map((v, i) => ({
      time: dayTime(day, (18.7 * i) / (shape.length - 1)),
      value: Math.min(100, Math.max(0, v + battery - 76)),
    })),
    rhr: wave(63, 16),
    hrv: wave(62, 15).slice(0, 19),
    stress: wave(32, 17),
    spo2: wave(97, 2),
  };
  const labels = [
    "light",
    "deep",
    "light",
    "rem",
    "awake",
    "light",
    "deep",
    "rem",
    "light",
    "rem",
    "awake",
    "light",
  ] as Phase["stage"][];
  const totals = {
    deep: Number(d.values.deep),
    light: Number(d.values.light),
    rem: Number(d.values.rem),
    awake: Number(d.values.awake),
  };
  let t =
    Number(d.values.sleepEnd) -
    Object.values(totals).reduce((a, b) => a + b) * 1000;
  const phases = labels.map((stage) => {
    const start = t;
    t += (1000 * totals[stage]) / labels.filter((x) => x === stage).length;
    return { stage, start, end: t };
  });
  return {
    readings: Object.fromEntries(
      Object.entries(d.values).map(([id, v]) => [id, { values: [v] }]),
    ),
    series: vals,
    phases,
  };
}
export const correctedSleep = {
  date: shift(demoDate, -2),
  before: 25200,
  after: 26700,
};
