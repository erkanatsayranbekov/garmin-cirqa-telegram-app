import { createHmac, timingSafeEqual, randomBytes } from "node:crypto";
const MAX_LAUNCH_AGE = 300,
  SESSION_AGE = 1800;
export class Denied extends Error {}
export function ownerFromInit(
  raw: string,
  token: string,
  owner: string,
  now = Math.floor(Date.now() / 1000),
) {
  if (!token || !/^\d+$/.test(owner) || raw.length > 16384) throw new Denied();
  const data = new URLSearchParams(raw);
  const seen = new Set<string>();
  for (const key of data.keys()) {
    if (seen.has(key)) throw new Denied();
    seen.add(key);
  }
  const hash = data.get("hash") || "";
  if (!/^[\da-f]{64}$/.test(hash)) throw new Denied();
  data.delete("hash");
  data.sort();
  const check = Array.from(data, ([k, v]) => k + "=" + v).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const expected = createHmac("sha256", secret).update(check).digest();
  if (!timingSafeEqual(expected, Buffer.from(hash, "hex"))) throw new Denied();
  const ts = Number(data.get("auth_date"));
  if (!Number.isSafeInteger(ts) || ts > now + 30 || now - ts > MAX_LAUNCH_AGE)
    throw new Denied();
  let id: unknown;
  try {
    id = JSON.parse(data.get("user") || "null")?.id;
  } catch {
    throw new Denied();
  }
  if (
    typeof id !== "number" ||
    !Number.isSafeInteger(id) ||
    String(id) !== owner
  )
    throw new Denied();
  return owner;
}
function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) throw new Denied();
  return secret;
}
export function issueSession(
  owner: string,
  now = Math.floor(Date.now() / 1000),
) {
  const v = [
    owner,
    now + SESSION_AGE,
    randomBytes(18).toString("base64url"),
  ].join(".");
  return v + "." + createHmac("sha256", key()).update(v).digest("hex");
}
export function authenticate(
  req: Request,
  now = Math.floor(Date.now() / 1000),
) {
  const cookies = req.headers.get("cookie") ?? "";
  const value = cookies
    .split(/;\s*/)
    .find((s) => s.startsWith("__Host-cirqa="))
    ?.slice(13);
  if (!value) throw new Denied();
  const parts = value.split("."),
    [owner, exp, , mac] = parts;
  if (
    parts.length !== 4 ||
    !owner ||
    owner !== process.env.TELEGRAM_USER_ID ||
    !/^\d+$/.test(exp) ||
    Number(exp) <= now ||
    !/^[\da-f]{64}$/.test(mac)
  )
    throw new Denied();
  const expected = createHmac("sha256", key())
    .update(parts.slice(0, 3).join("."))
    .digest();
  if (!timingSafeEqual(expected, Buffer.from(mac, "hex"))) throw new Denied();
  return owner;
}
export function checkOrigin(req: Request) {
  const origin = process.env.APP_ORIGIN || new URL(req.url).origin;
  if (
    req.headers.get("origin") !== origin ||
    req.headers.get("x-cirqa-request") !== "1"
  )
    throw new Denied();
}
export const cookie = (v: string) =>
  "__Host-cirqa=" +
  v +
  "; Path=/; Max-Age=" +
  SESSION_AGE +
  "; HttpOnly; Secure; SameSite=None";
