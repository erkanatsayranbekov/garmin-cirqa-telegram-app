import {
  authenticate,
  checkOrigin,
  cookie,
  Denied,
  issueSession,
  ownerFromInit,
} from "../../../src/server/auth";
import { GarminError } from "../../../src/garmin/client";
import { calendarDate } from "../../../src/garmin/requests";
import { civil, shift } from "../../../src/core/model";
import { registry } from "../../../src/garmin/registry";
import { enabledFamilies, synchronize } from "../../../src/server/sync";
import { db, overview } from "../../../src/server/db";
import { metricDetail, workout, fitFor } from "../../../src/server/details";
import { consentFor, journals } from "../../../src/garmin/normalize";
import { storedSnapshot, fillMissingDays } from "../../../src/server/snapshot";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ path: string[] }> };
function json(
  value: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return Response.json(value, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      Vary: "Cookie",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}
async function handle(req: Request, ctx: Context) {
  try {
    const { path } = await ctx.params,
      route = path.join("/"),
      url = new URL(req.url),
      get = req.method === "GET";
    if (!get) checkOrigin(req);
    if (!get && route === "auth") {
      if (Number(req.headers.get("content-length")) > 20000)
        return json({}, 413);
      const raw = await req.text();
      if (raw.length > 20000) return json({}, 413);
      const input = JSON.parse(raw);
      const owner = ownerFromInit(
        typeof input.initData === "string" ? input.initData : "",
        process.env.BOT_TOKEN ?? "",
        process.env.TELEGRAM_USER_ID ?? "",
      );
      return json({ ok: true }, 200, {
        "Set-Cookie": cookie(issueSession(owner)),
      });
    }
    if (get && route === "catalog") return json(registry);
    authenticate(req);
    if (get && route === "overview") {
      const snapshot = await storedSnapshot();
      const data = await overview(
        civil(),
        enabledFamilies().map((f) => f.name),
      ).then(primary => fillMissingDays(primary,snapshot)).catch(e=>{if(snapshot)return snapshot;throw e});
      for (const day of data.days) {
        for (const key of Object.keys(day.values)) {
          const scope = consentFor(key);
          if (scope && !journals().has(scope)) delete day.values[key];
        }
      }
      return json(data);
    }
    if (!get && route === "sync") {
      const r = await synchronize();
      return json(r, r.busy ? 409 : 200);
    }
    if (get && route === "metric") {
      const day = calendarDate(url.searchParams.get("day") ?? "");
      if (day > civil() || day < shift(civil(), -179)) return json({}, 400);
      return json(await metricDetail(url.searchParams.get("id") ?? "", day));
    }
    if (
      get &&
      path[0] === "activities" &&
      path.length === 2 &&
      /^\d{1,19}$/.test(path[1])
    )
      return json(await workout(path[1]));
    if (
      get &&
      path[0] === "fit" &&
      path.length === 2 &&
      /^\d{1,19}$/.test(path[1])
    )
      return json(await fitFor(path[1]));
    return json({ error: "missing" }, 404);
  } catch (e) {
    if (e instanceof Denied) return json({ error: "access" }, 403);
    if (e instanceof RangeError || e instanceof SyntaxError)
      return json({ error: "input" }, 400);
    if (e instanceof GarminError)
      return json({ error: e.kind }, e.kind === "missing" ? 404 : 502);
    return json({ error: "temporary" }, 503);
  }
}
export const GET = handle,
  POST = handle;
