import { synchronize } from "../src/server/sync";
import { db } from "../src/server/db";
async function main() {
  try {
    const result = await synchronize(process.argv.includes("--full"));
    console.log(JSON.stringify(result));
    if (Object.values(result.statuses).some((v) => v !== "ok"))
      process.exitCode = 1;
  } finally {
    if (process.env.DATABASE_URL) await db().end();
  }
}
main().catch(() => {
  console.error("Синхронизация прервана. Проверьте настройки подключения.");
  process.exitCode = 1;
});
