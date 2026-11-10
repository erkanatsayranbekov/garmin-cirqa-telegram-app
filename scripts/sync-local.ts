import { mkdir, rename, writeFile } from "node:fs/promises";
import { db } from "../src/server/db";
import { synchronize } from "../src/server/sync";

async function run() {
  const started = new Date();
  const result = await synchronize();
  const { rows } = await db().query(
    "SELECT day::text AS day FROM cirqa_daily WHERE fetched >= $1 AND (values_json ?| ARRAY['rhr','steps','sleep','battery','hrv']) GROUP BY day ORDER BY day DESC",
    [started],
  );
  const receipt = {
    started: started.toISOString(), finished: new Date().toISOString(),
    busy: result.busy, sources: result.statuses,
    measuredDaysWritten: rows.length, lastMeasuredDay: rows[0]?.day ?? null,
  };
  await mkdir(".private", {recursive:true,mode:0o700});
  const tmp = ".private/sync-" + process.pid + ".tmp";
  await writeFile(tmp, JSON.stringify(receipt), {mode:0o600});
  await rename(tmp, ".private/last-sync.json");
  console.log(receipt);
  if (!rows.length || Object.values(result.statuses).some(status=>status!=="ok")) process.exitCode=1;
}
run().catch(()=>{console.error("Ошибка синхронизации с Garmin или PostgreSQL.");process.exitCode=1}).finally(async()=>{if(process.env.DATABASE_URL)await db().end()});
