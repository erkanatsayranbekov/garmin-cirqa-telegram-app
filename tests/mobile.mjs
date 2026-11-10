import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import { createJiti } from "jiti";
export async function checkMobile(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(process.env.E2E_BASE_URL || "https://cirqa.test", {
    waitUntil: "networkidle",
  });
  await page.getByRole("button", { name: "Открыть демо", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Мобильная навигация" })
    .getByRole("button", { name: "Тренды" })
    .click();
  await page.getByRole("heading", { name: "Тренды", exact: true }).waitFor();
  const bars = page.locator("button.cirqa-trend-day");
  assert.equal(await bars.count(), 7);
  await bars.nth(2).click();
  await page.getByRole("heading", { name: "Обзор дня", exact: true }).waitFor();
  assert.match(await page.locator(".date-line").textContent(), /6 ноября/);
  await page
    .getByRole("navigation", { name: "Мобильная навигация" })
    .getByRole("button", { name: "Активности" })
    .click();
  assert.equal(await page.locator(".activity-row").count(), 10);
  await page.getByRole("button", { name: "Следующая страница" }).click();
  assert.equal(await page.locator(".activity-row").count(), 20);
  await page.locator(".activity-row").first().click();
  await page.getByRole("button", { name: "Открыть отсчёты и круги" }).click();
  await page.getByText("Данные графика", { exact: true }).waitFor();
  await page
    .getByRole("navigation", { name: "Мобильная навигация" })
    .getByRole("button", { name: "Показатели" })
    .click();
  await page
    .getByRole("textbox", { name: "Найти показатель" })
    .fill("resting heart rate");
  assert.ok((await page.locator(".data-row").count()) > 0);
  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "overflow " + width,
    );
  }
}
async function run() {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH }
      : { channel: "chrome" }),
  });
  try {
    const page = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    if (!process.env.E2E_BASE_URL) {
      const { registry } = createJiti(import.meta.url)(
        "../src/garmin/registry.ts",
      );
      await page.route("https://cirqa.test/**", async (route) => {
        const p = new URL(route.request().url()).pathname;
        if (p === "/api/catalog") return route.fulfill({ json: registry });
        const file =
          p === "/"
            ? ".next/server/app/index.html"
            : p.startsWith("/_next/static/")
              ? ".next/" + p.slice(7)
              : null;
        if (!file) return route.fulfill({ status: 404, body: "" });
        const type = file.endsWith(".html")
          ? "text/html"
          : file.endsWith(".css")
            ? "text/css"
            : file.endsWith(".js")
              ? "text/javascript"
              : "application/octet-stream";
        return route.fulfill({
          contentType: type,
          body: await readFile(resolve(file)),
        });
      });
    }
    await checkMobile(page);
    assert.deepEqual(errors, []);
    console.log("Mobile E2E passed · 320–430 px");
  } finally {
    await browser.close();
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === new URL(import.meta.url).pathname
)
  run().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
