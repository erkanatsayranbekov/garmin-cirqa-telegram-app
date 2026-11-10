// Garmin calendar dates are civil dates, independent of the host time zone.
export function calendarDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new RangeError("Invalid calendar date");
  const parsed = new Date(value + "T00:00:00Z");
  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  )
    throw new RangeError("Invalid calendar date");
  return value;
}

function dates(start: string, end: string) {
  const range = { startDate: calendarDate(start), endDate: calendarDate(end) };
  if (start > end) throw new RangeError("Reversed date range");
  return range;
}

function query(path: string, fields: Record<string, string>): string {
  return path + "?" + new URLSearchParams(fields).toString();
}

function pathRange(path: string, start: string, end: string): string {
  const { startDate, endDate } = dates(start, end);
  return [path, startDate, endDate].join("/");
}

function idPath(path: string, id: string | number): string {
  if (
    (typeof id === "number" && !Number.isSafeInteger(id)) ||
    !/^[1-9]\d{0,19}$/.test(String(id))
  )
    throw new RangeError("Invalid Garmin activity ID");
  return path + "/" + id;
}

const stats = "/usersummary-service/stats";
const wellness = "/wellness-service/wellness";
const sleep = "/sleep-service/sleep";
const period = "/periodichealth-service/menstrualcycle";
const activity = "/activity-service/activity";

export const requests = {
  dailySummaries: (start: string, end: string) =>
    query("/usersummary-service/v2/dailysummaries", dates(start, end)),
  dailySummary: (date: string) =>
    query("/usersummary-service/usersummary/daily", {
      calendarDate: calendarDate(date),
    }),
  steps: (start: string, end: string) =>
    pathRange(stats + "/steps/daily", start, end),
  stress: (start: string, end: string) =>
    pathRange(stats + "/stress/daily", start, end),
  hydration: (start: string, end: string) =>
    pathRange(stats + "/hydration/daily", start, end),
  sleep: (date: string) =>
    query(sleep + "/dailySleep", { date: calendarDate(date) }),
  sleepSummaries: (start: string, end: string) =>
    query(sleep + "/dailySleepSummariesByDate", dates(start, end)),
  bodyBattery: (start: string, end: string, chunks?: number) => {
    if (chunks !== undefined && (!Number.isSafeInteger(chunks) || chunks < 1))
      throw new RangeError("Invalid number of intervals");
    return query(wellness + "/bodyBattery/reports/daily", {
      ...dates(start, end),
      ...(chunks === undefined ? {} : { chunks: String(chunks) }),
    });
  },
  heartRate: (date: string) =>
    query(wellness + "/dailyHeartRate", { date: calendarDate(date) }),
  spo2: (date: string) =>
    wellness + "/daily/spo2acclimation/" + calendarDate(date),
  hrv: (date: string) => "/hrv-service/hrv/" + calendarDate(date),
  hrvSummaries: (start: string, end: string) =>
    pathRange("/hrv-service/hrv/daily", start, end),
  fitnessAge: (date: string) =>
    "/fitnessage-service/fitnessage/v2/" + calendarDate(date),
  zones: () => "/biometric-service/heartRateZones/v2",
  wellnessActivities: (start: string, end: string) =>
    pathRange("/wellnessactivity-service/activity/summary/range", start, end),
  weight: (start: string, end: string) =>
    query(pathRange("/weight-service/weight/range", start, end), {
      includeAll: "true",
    }),
  weighIns: (start: string, end: string) =>
    pathRange("/weight-service/weight/all", start, end),
  weightGoals: (start: string, end: string) =>
    pathRange("/goal-service/goal/user/effective/weightgoal", start, end),
  food: (date: string) => "/nutrition-service/food/logs/" + calendarDate(date),
  cycle: (date: string) => period + "/summary/" + calendarDate(date),
  cycleDay: (date: string, today: string) =>
    query(period + "/dayview/" + calendarDate(date), {
      todayDate: calendarDate(today),
    }),
  profile: () => "/userprofile-service/userprofile/settings",
  activities: (
    startDate: string,
    endDate: string,
    offset = 0,
    limit = 20,
    activityType?: string,
  ) => {
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      !Number.isSafeInteger(limit) ||
      limit <= 0
    )
      throw new RangeError("Invalid activity pagination");
    return query("/activitylist-service/activities/search/activities", {
      start: String(offset),
      limit: String(limit),
      ...dates(startDate, endDate),
      ...(activityType ? { activityType } : {}),
    });
  },
  activity: (id: string | number) => idPath(activity, id),
  workouts: (id: string | number) => idPath(activity, id) + "/workouts",
  download: (id: string | number) =>
    idPath("/download-service/files/activity", id),
};
