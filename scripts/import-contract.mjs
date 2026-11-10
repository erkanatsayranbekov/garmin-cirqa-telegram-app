import { readFileSync, writeFileSync } from "node:fs";
const raw = JSON.parse(readFileSync(process.argv[2], "utf8"));
if (
  raw.info?.title !== "Garmin Connect Personal API" ||
  !raw.components?.schemas
)
  throw Error("Expected Garmin Personal API OpenAPI document");
const units = [
  [/milliseconds|in ms\b/, "мс"],
  [/meters per second|metres per second|in m\/s/, "м/с"],
  [/beats per minute|\bbpm\b/, "уд/мин"],
  [/breaths per minute/, "вдох/мин"],
  [/steps per minute/, "шаг/мин"],
  [/revolutions per minute/, "об/мин"],
  [/milliliters|millilitres/, "мл"],
  [/kilograms/, "кг"],
  [/in grams/, "г"],
  [/kilocalories|in kcal/, "ккал"],
  [/millimeters/, "мм"],
  [/in meters|in metres/, "м"],
  [/in seconds|duration in seconds/, "с"],
  [/in minutes/, "мин"],
  [/degrees celsius/, "°C"],
  [/percentage|in percent/, "%"],
  [/in years/, "лет"],
];
function compact(node, parent = "") {
  if (Array.isArray(node)) return node.map((item) => compact(item));
  if (!node || typeof node !== "object") return node;
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (
      parent !== "properties" &&
      [
        "examples",
        "example",
        "description",
        "summary",
        "externalDocs",
        "x-displayName",
      ].includes(k)
    )
      continue;
    out[k] = compact(v, k);
  }
  if (["number", "integer"].includes(node.type)) {
    const pair = units.find(([re]) =>
      re.test((node.description ?? "").toLowerCase()),
    );
    if (pair) out["x-unit-ru"] = pair[1];
  }
  return out;
}
writeFileSync("src/garmin/contract.json", JSON.stringify(compact(raw)) + "\n");
