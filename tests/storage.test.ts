import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { persistBatch } from "../src/server/sync";
import { transaction } from "../src/server/db";
import { familyByName } from "../src/garmin/families";
import { acquireSyncLock, releaseSyncLock } from "../src/server/sync-lock";
test("sync mutex releases after success and SQL failure, allowing the next invocation", async () => {
  const sql = new PGlite();
  const count = async () => (await sql.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM pg_locks WHERE locktype='advisory'",
  )).rows[0].n;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      assert.equal(await acquireSyncLock(sql), true);
      assert.equal(await count(), 1);
      if (attempt === 1) await assert.rejects(sql.query("SELECT 1/0"));
      await releaseSyncLock(sql);
      assert.equal(await count(), 0);
    }
  } finally {
    await sql.close();
  }
});
test("PostgreSQL engine applies migration and replaces corrected/deleted rows, preserving last good batch on rollback", async () => {
  const sql = new PGlite();
  const date = "2026-11-09";
  try {
    const migration = readFileSync("db/001_init.sql", "utf8");
    await sql.exec(migration);
    await sql.exec(migration);
    const sleep = (seconds: number) => [
      { calendarDate: date, sleepTimeSeconds: seconds },
    ];
    const save = (f: string, body: unknown) =>
      transaction(sql, () => persistBatch(sql, familyByName[f], [date], body));
    await save("sleep", sleep(25200));
    await save("sleep", sleep(26700));
    await save("sleep", sleep(26700));
    assert.deepEqual(
      (await sql.query("SELECT values_json FROM cirqa_daily")).rows,
      [{ values_json: { sleep: 26700, "sleep.[].calendarDate": date } }],
    );
    const start = Date.parse("2026-11-08T18:00:00Z");
    const end = start + 26700 * 1000;
    const night = {
      calendarDate: date, sleepTimeSeconds: 26700,
      sleepStartTimestampGMT: start, sleepEndTimestampGMT: end,
      sleepStartTimestampLocal: start + 5 * 3600000,
      sleepEndTimestampLocal: end + 5 * 3600000,
    };
    const placeholder = {
      calendarDate: null, sleepTimeSeconds: null,
      sleepStartTimestampGMT: null, sleepEndTimestampGMT: null,
      deviceRemCapable: false, retro: false,
      nextSleepNeed: { baseline: null },
    };
    const forecastOnly = {
      ...placeholder,
      sleepNeed: { calendarDate: date, baseline: 480, actual: 510 },
    };
    await save("sleep", [night, placeholder, forecastOnly]);
    const stored = (await sql.query<{ values_json: Record<string, unknown> }>(
      "SELECT values_json FROM cirqa_daily WHERE family='sleep'",
    )).rows[0].values_json;
    assert.equal(stored.sleep, 26700);
    assert.equal(stored.sleepStart, "2026-11-08T18:00:00.000Z");
    assert.equal(stored["sleep.[].sleepStartTimestampLocal"], "2026-11-08T23:00:00.000");
    assert.equal(night.sleepStartTimestampGMT, start); // Input stays untouched.
    await assert.rejects(save("sleep", [night, { ...placeholder, sleepTimeSeconds: 1 }]));
    await assert.rejects(save("sleep", [{ ...night, sleepStartTimestampGMT: NaN }]));
    assert.equal((await sql.query<{ values_json: Record<string, unknown> }>(
      "SELECT values_json FROM cirqa_daily WHERE family='sleep'",
    )).rows[0].values_json.sleep, 26700);
    const activity = {
      activityId: 123,
      startTimeLocal: date + " 14:30:00",
      duration: 120,
      activityName: "Test",
    };
    await save("activities", [activity]);
    await assert.rejects(
      save("activities", [{ ...activity, activityId: "bad" }]),
    );
    assert.equal(
      (await sql.query("SELECT id FROM cirqa_activities")).rows.length,
      1,
    );
    await save("activities", []);
    assert.equal(
      (await sql.query("SELECT id FROM cirqa_activities")).rows.length,
      0,
    );
    assert.equal(
      (await sql.query("SELECT family FROM cirqa_daily")).rows.length,
      2,
    );
  } finally {
    await sql.close();
  }
});
