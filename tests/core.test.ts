import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  ownerFromInit,
  issueSession,
  authenticate,
  cookie,
  checkOrigin,
} from "../src/server/auth";
import { POST, GET } from "../app/api/[...path]/route";
import { civil, range, rhrDelta, aggregate, blank } from "../src/core/model";
import {
  demoOverview,
  demoDetail,
  demoDate,
  correctedSleep,
} from "../src/core/demo";
import { decodeActivityFit } from "../src/garmin/fit";
import { familyByName, families } from "../src/garmin/families";
import {
  normalize,
  partition,
  detailFor,
  redactJournals,
  gmt,
  inspectSchema,
} from "../src/garmin/normalize";
import { decodeTuples } from "../src/garmin/series";
import { registry } from "../src/garmin/registry";
import contract from "../src/garmin/contract.json";
const now = 1800000000;
function launch(id: number, t = now) {
  const p = new URLSearchParams({
    auth_date: String(t),
    query_id: "q",
    user: JSON.stringify({ id }),
  });
  p.sort();
  const secret = createHmac("sha256", "WebAppData").update("test-bot").digest();
  const hash = createHmac("sha256", secret)
    .update(Array.from(p, ([k, v]) => k + "=" + v).join("\n"))
    .digest("hex");
  p.set("hash", hash);
  return p;
}
test("Telegram HMAC, owner, tampering, duplicate keys, expiry, future", () => {
  const p = launch(13);
  assert.equal(ownerFromInit(p.toString(), "test-bot", "13", now), "13");
  p.set("user", '{"id":14}');
  assert.throws(() => ownerFromInit(p.toString(), "test-bot", "14", now));
  for (const data of [
    launch(14).toString(),
    launch(13, now - 301).toString(),
    launch(13, now + 60).toString(),
    launch(13).toString() + "&user=x",
  ])
    assert.throws(() => ownerFromInit(data, "test-bot", "13", now));
});
test("session authenticates owner, rejects expiry and cross-origin mutations", () => {
  process.env.SESSION_SECRET = "fixture-only".repeat(4);
  process.env.TELEGRAM_USER_ID = "13";
  process.env.APP_ORIGIN = "https://example.test";
  const s = issueSession("13", now);
  const req = new Request("https://example.test/api/overview", {
    headers: { Cookie: cookie(s).split(";")[0] },
  });
  assert.equal(authenticate(req, now + 60), "13");
  assert.throws(() => authenticate(req, now + 1800));
  assert.throws(() => checkOrigin(req));
});
test("all personal routes deny anonymous access, including FIT; auth mutation rejects CSRF", async () => {
  for (const path of ["overview", "activities/123", "fit/123", "metric"]) {
    const r = await GET(new Request("https://example.test/api/" + path), {
      params: Promise.resolve({ path: path.split("/") }),
    });
    assert.equal(r.status, 403);
    assert.match(r.headers.get("cache-control")!, /no-store/);
  }
  const r = await POST(
    new Request("https://example.test/api/sync", {
      method: "POST",
      headers: { origin: "https://elsewhere.test", "x-cirqa-request": "1" },
    }),
    { params: Promise.resolve({ path: ["sync"] }) },
  );
  assert.equal(r.status, 403);
});
test("civil dates respect midnight in Almaty, GMT strings keep the instant through travel", () => {
  assert.equal(civil(new Date("2026-11-09T19:04:00Z")), "2026-11-10");
  assert.equal(
    civil(new Date("2026-11-09T19:04:00Z"), "America/New_York"),
    "2026-11-09",
  );
  assert.equal(gmt("2026-11-09 19:04:00"), Date.parse("2026-11-09T19:04:00Z"));
  const detail = demoDetail(demoDate);
  assert.ok(
    civil(new Date(detail.phases[0].start)) <
      civil(new Date(detail.phases.at(-1)!.end)),
  );
});
test("missing day, zero steps, partial family failure and corrected sleep fixture", () => {
  const d = demoOverview();
  assert.ok(d.days.some((day) => day.values.steps === 0));
  assert.ok(d.days.some((day) => !Object.keys(day.values).length));
  assert.ok(d.days.some((day) => day.issues.spo2 === "temporary"));
  assert.equal(d.activities[0].distance, null);
  const old = normalize("sleep", correctedSleep.date, [
    { sleepTimeSeconds: correctedSleep.before },
  ]);
  const fixed = normalize("sleep", old.date, [
    { sleepTimeSeconds: correctedSleep.after },
  ]);
  assert.equal(fixed.values.sleep, 26700);
  assert.deepEqual(
    fixed,
    normalize("sleep", old.date, [{ sleepTimeSeconds: 26700 }]),
  );
});
test("range partitions preserve Garmin night date, reject malformed envelope, support zero", () => {
  const payload = {
    data: [{ calendarDate: "2026-11-10", movement: { steps: { value: 0 } } }],
  };
  const result = partition(familyByName.daily, payload, [
    "2026-11-09",
    "2026-11-10",
  ]);
  assert.deepEqual(result["2026-11-09"], { data: [] });
  assert.equal(
    normalize("daily", "2026-11-10", result["2026-11-10"]).values.steps,
    0,
  );
  assert.throws(() => partition(familyByName.daily, {}, ["2026-11-10"]));
  assert.deepEqual(
    redactJournals(
      { hydration: { v: 1 }, calories: { burnedTotal: 123, consumedValue: 9 } },
      new Set(),
    ),
    { calories: { burnedTotal: 123 } },
  );
});
test("descriptor order, null samples and HRV units; min–max is never decoded as a sample", () => {
  const cfg = {
      indexName: "index",
      keyName: "key",
      timeKey: "timestamp",
      valueKey: "heartrate",
      min: 1,
    },
    t = Date.UTC(2026, 1, 1);
  assert.deepEqual(
    decodeTuples(
      [
        [56, t],
        [null, t + 60_000],
      ],
      [
        { key: "heartrate", index: 0 },
        { key: "timestamp", index: 1 },
      ],
      cfg,
    ),
    [
      { time: t, value: 56 },
      { time: t + 60000, value: null },
    ],
  );
  assert.deepEqual(
    decodeTuples(
      [[10, 80, t]],
      [
        { key: "min", index: 0 },
        { key: "max", index: 1 },
        { key: "timestamp", index: 2 },
      ],
      cfg,
    ),
    [],
  );
  assert.equal(
    detailFor("hrvNight", {
      hrvReadings: [{ readingTimeGMT: "2026-11-10T01:00:00", hrvValue: 64 }],
    }).series.hrv[0].value,
    64,
  );
  assert.equal(registry.find((m) => m.id === "hrv")?.unit, "мс");
  assert.equal(registry.find((m) => m.id === "rhr")?.unit, "уд/мин");
});
test("real contract inventory spans every path and has unique leaf IDs; drift report excludes measured values", () => {
  assert.deepEqual(
    new Set([
      ...families.map((f) => f.endpoint),
      "/download-service/files/activity/{activityId}",
    ]),
    new Set(Object.keys(contract.paths)),
  );
  assert.equal(new Set(registry.map((m) => m.id)).size, registry.length);
  const chk = inspectSchema("daily", {
    data: [{ movement: { steps: { value: "invalid" } }, futureFlag: 12345 }],
  });
  assert.ok(chk.errors.has("data[].movement.steps.value"));
  assert.ok(chk.unexpected.has("data[].futureFlag"));
  assert.ok(
    !JSON.stringify([...chk.unexpected, ...chk.errors]).includes("12345"),
  );
});
test("RHR uses completed windows, 5/7 threshold and median; zero is included in sum", () => {
  const d = range("2026-11-10", 15).map((s, i) => ({
    ...blank(s),
    values: { rhr: i < 7 ? 58 : 54 },
  }));
  assert.equal(rhrDelta(d, "2026-11-10").delta, -4);
  assert.equal(rhrDelta(d.slice(3), "2026-11-10").delta, null);
  assert.equal(aggregate([0, null, 12], "sum"), 12);
});
test("FIT decoding validates CRC, zip paths, scale, coordinates and invalid sentinels", () => {
  const zip = readFileSync("tests/fixtures/synthetic-activity.zip");
  const f = decodeActivityFit(zip);
  assert.equal(f.records[0].heart_rate, 168);
  assert.equal(f.records[0].distance, 123.45);
  assert.equal(f.records[0].position_lat, 90);
  assert.notEqual(f.records[1].heart_rate, 255);
  assert.throws(() =>
    decodeActivityFit(readFileSync("tests/fixtures/unsafe-name.zip")),
  );
  assert.throws(() => decodeActivityFit(zip.subarray(0, 42)));
});
