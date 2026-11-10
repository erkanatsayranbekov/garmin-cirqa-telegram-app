import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { persistBatch } from "../src/server/sync";
import { transaction } from "../src/server/db";
import { familyByName } from "../src/garmin/families";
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
