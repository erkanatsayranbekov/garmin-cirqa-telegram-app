import { writeFileSync } from "node:fs";
import { registry } from "../src/garmin/registry";
import { families } from "../src/garmin/families";
const out = [
  "# Покрытие Garmin CIRQA",
  "",
  "Единица учёта — уникальный маршрут и путь поля, либо сообщение и поле FIT. Разные представления одного физиологического показателя считаются отдельно. Ноль в колонке наблюдений означает отсутствие успешной проверки этого аккаунта при поставке. Демо в статистику не входит.",
  "",
  "| Группа | Кандидаты | Доступны через REST | Доступны через FIT | Пропущены | Проверены на аккаунте |",
  "|---|---:|---:|---:|---:|---:|",
];
for (const group of new Set(registry.map((m) => m.group))) {
  const all = registry.filter((m) => m.group === group),
    ok = all.filter((x) => !x.reason);
  out.push(
    "| " +
      [
        group,
        all.length,
        ok.filter((m) => m.family !== "fit").length,
        ok.filter((m) => m.family === "fit").length,
        all.length - ok.length,
        0,
      ].join(" | ") +
      " |",
  );
}
out.push(
  "",
  "## Разделы API",
  "",
  "| Семейство | Метод и путь | Режим | Ограничение |",
  "|---|---|---|---|",
);
for (const f of families)
  out.push(
    "| " +
      [
        f.name,
        "GET `" + f.endpoint + "`",
        f.load,
        f.why ?? (f.consent ? "Нужно разрешение " + f.consent : "—"),
      ].join(" | ") +
      " |",
  );
out.push(
  "| fit | GET `/download-service/files/activity/{activityId}` | По запросу | Лимиты и поля в src/garmin/fit.ts |",
  "",
  "## Реестр полей",
  "",
  "API-пути и DTO взяты из Personal API. Даты GMT и локальное время записи сохраняются отдельно. Единицы, которые не удалось подтвердить, в интерфейсе опускаются. Семантика закрытых оценок берётся из ответов Garmin. Для интервальных массивов числовые столбцы разбираются по дескрипторам.",
  "",
  "| ID | Название | Семейство и путь | Единица | Тип | Гранулярность | Агрегация | Возможность / источник | Место в UI или причина пропуска |",
  "|---|---|---|---|---|---|---|---|---|",
);
const escape = (s: string) => s.replaceAll("|", "\\|").replaceAll("\n", " ");
for (const m of registry)
  out.push(
    "| " +
      [
        m.id,
        m.label,
        m.family + " · `" + m.path + "`",
        m.unit || "—",
        m.type,
        m.grain,
        m.aggregation,
        m.device + " · " + m.origin,
        m.reason ??
          (m.family === "fit"
            ? "Каталог, запись тренировки"
            : "Каталог, детали показателя"),
      ]
        .map(escape)
        .join(" | ") +
      " |",
  );
writeFileSync("docs/coverage.md", out.join("\n") + "\n");
