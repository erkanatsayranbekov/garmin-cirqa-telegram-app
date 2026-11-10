import { civil, type Detail, type Reading } from "../core/model";
import { GarminClient, GarminError } from "../garmin/client";
import { familyByName } from "../garmin/families";
import {
  detailFor,
  journals,
  metricById,
  redactJournals,
  consentFor,
} from "../garmin/normalize";
import { requests } from "../garmin/requests";
import { decodeActivityFit } from "../garmin/fit";
import { db } from "./db";
import { stateOf } from "./sync";
let shared: GarminClient | undefined;
function client() {
  return (shared ??= new GarminClient());
}
const running = new Map<string, Promise<unknown>>();
async function cached(
  family: string,
  item: string,
  get: () => Promise<unknown>,
) {
  const r = await db().query(
    "SELECT payload,fetched FROM cirqa_details WHERE family=$1 AND item=$2",
    [family, item],
  );
  if (r.rows[0] && Date.now() - r.rows[0].fetched.getTime() < 3600000)
    return r.rows[0].payload;
  const key = family + ":" + item;
  let pending = running.get(key);
  if (!pending) {
    pending = (async () => {
      const payload = redactJournals(await get(), journals());
      await db().query(
        "INSERT INTO cirqa_details(family,item,payload) VALUES($1,$2,$3) ON CONFLICT(family,item) DO UPDATE SET payload=EXCLUDED.payload,fetched=now()",
        [family, item, JSON.stringify(payload ?? null)],
      );
      return payload;
    })().finally(() => running.delete(key));
    running.set(key, pending);
  }
  return pending;
}
export async function metricDetail(id: string, day: string): Promise<Detail> {
  const m = metricById(id),
    empty: Detail = { readings: {}, series: {}, phases: [] };
  if (!m || m.reason) return { ...empty, issue: "missing" };
  const f = familyByName[m.family],
    consents = journals(),
    scope = f?.consent ?? consentFor(m.path);
  if (scope && !consents.has(scope))
    return { ...empty, issue: "configuration" };
  if (f?.load === "activity" || m.family === "fit") {
    const activities = await db().query(
      "SELECT id FROM cirqa_activities WHERE day=$1 ORDER BY id",
      [day],
    );
    const values: Reading["values"] = [];
    for (const { id: aid } of activities.rows) {
      const raw =
        m.family === "fit"
          ? await fitFor(aid)
          : await cached(m.family, aid, () => client().get(f.build!(aid, aid)));
      const r = detailFor(m.family, raw).readings[m.id];
      if (r) r.values.forEach((value) => values.push(value));
    }
    return { readings: { [m.id]: { values } }, series: {}, phases: [] };
  }
  if (!f) return empty;
  let payload;
  if (f.load === "range" || f.load === "day") {
    const r = await db().query(
      "SELECT payload FROM cirqa_batches WHERE family=$1 AND day=$2",
      [f.name, day],
    );
    payload = r.rows[0]?.payload;
  } else
    payload = await cached(f.name, f.load === "account" ? "account" : day, () =>
      client().get(f.build!(day, f.name === "cycleDay" ? civil() : day)),
    );
  let result = detailFor(f.name, redactJournals(payload, consents));
  // Fetch only the series opened by the owner. Preserve the summary during partial failure.
  const additional: Record<string, string> = {
    rhr: "pulse",
    hrv: "hrvNight",
    spo2: "spo2",
    battery: "battery",
    sleep: "night",
  };
  const extra = additional[id];
  if (extra) {
    try {
      const raw = await cached(extra, day, () =>
        client().get(familyByName[extra].build!(day, day)),
      );
      const detail = detailFor(extra, raw);
      result = {
        ...detail,
        readings: { ...result.readings, ...detail.readings },
      };
    } catch (e) {
      result.issue = stateOf(e);
    }
  }
  return result;
}
export async function workout(id: string) {
  const r = await db().query(
    "SELECT record FROM cirqa_activities WHERE id=$1",
    [id],
  );
  if (!r.rowCount) throw new GarminError("missing");
  const [activity, workouts] = await Promise.allSettled([
    cached("activity", id, () => client().get(requests.activity(id))),
    cached("workouts", id, () => client().get(requests.workouts(id))),
  ]);
  return {
    activity: r.rows[0].record,
    fields:
      activity.status === "fulfilled"
        ? detailFor("activity", activity.value).readings
        : {},
    workouts: workouts.status === "fulfilled" ? workouts.value : null,
    issues: [activity, workouts].flatMap((item) =>
      item.status === "rejected" ? [stateOf(item.reason)] : [],
    ),
  };
}
export async function fitFor(id: string) {
  const owned = await db().query("SELECT 1 FROM cirqa_activities WHERE id=$1", [
    id,
  ]);
  if (!owned.rowCount) throw new GarminError("missing");
  return cached("fit", id, async () =>
    decodeActivityFit(await client().downloadActivity(id)),
  );
}
