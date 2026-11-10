import { readFileSync } from "node:fs";
import { db } from "../src/server/db";
async function run() {
  try {
    await db().query(readFileSync("db/001_init.sql", "utf8"));
    console.log("Миграция применена.");
  } finally {
    await db().end();
  }
}
run().catch(() => {
  console.error(
    "Не удалось применить миграцию. Проверьте DATABASE_URL и доступ к PostgreSQL.",
  );
  process.exitCode = 1;
});
