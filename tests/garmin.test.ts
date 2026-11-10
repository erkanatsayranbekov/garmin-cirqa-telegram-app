import assert from "node:assert/strict";
import test from "node:test";
import { GarminClient } from "../src/garmin/client";
import { calendarDate, requests } from "../src/garmin/requests";

const now = Date.UTC(2026, 10, 10);
function jwt(sequence = 1, exp = now / 1000 + 86400): string {
  return (
    "aaa." +
    Buffer.from(JSON.stringify({ exp, sequence })).toString("base64url") +
    ".ccc"
  );
}

type Stub = (url: URL, init: RequestInit) => Response | Promise<Response>;
function fixture(
  stub: Stub,
  clock = () => now,
  wait = async (_ms: number) => {},
) {
  return new GarminClient("synthetic", {
    now: clock,
    sleep: wait,
    fetch: (async (input, init) =>
      stub(new URL(String(input)), init ?? {})) as typeof fetch,
  });
}

test("independent requests share the same exchange and only send the key to the token endpoint", async () => {
  let exchanges = 0;
  const client = fixture((url, init) => {
    assert.equal(url.origin, "https://personal.connectapi.garmin.com");
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    const auth = new Headers(init.headers).get("authorization");
    if (init.method === "POST") {
      assert.equal(
        url.pathname,
        "/personalapitoken-service/personal-api/personal-api-key/token",
      );
      assert.equal(auth, "ApiKey synthetic");
      exchanges++;
      return new Response(jwt());
    }
    assert.equal(auth, "Bearer " + jwt());
    return Response.json({ totalSteps: 0 });
  });
  const result = await Promise.all([client.get("/test"), client.get("/test")]);
  assert.deepEqual(result, [{ totalSteps: 0 }, { totalSteps: 0 }]);
  assert.equal(exchanges, 1);
  await assert.rejects(client.get("//outside.invalid"), {
    kind: "configuration",
  });
});

test("a revoked bearer is replaced once and a transient error respects Retry-After", async () => {
  const waits: number[] = [];
  let clock = now,
    exchanges = 0,
    gets = 0;
  const client = fixture(
    (_url, init) => {
      if (init.method === "POST") return new Response(jwt(++exchanges));
      const auth = new Headers(init.headers).get("authorization");
      assert.equal(auth, "Bearer " + jwt(exchanges));
      gets++;
      if (gets === 1) return new Response(null, { status: 401 });
      if (gets === 2)
        return new Response(null, {
          status: 503,
          headers: { "Retry-After": "2" },
        });
      return new Response(null, { status: 204 });
    },
    () => clock,
    async (ms) => {
      clock += ms;
      waits.push(ms);
    },
  );
  assert.equal(await client.get("/test"), null);
  assert.deepEqual(waits, [2000]);
  assert.equal(exchanges, 2);
  assert.equal(gets, 3);
});

test("bearer expires based on JWT exp and a denied personal key maps to access", async () => {
  let clock = now,
    exchanges = 0;
  const client = fixture(
    (_url, init) => {
      if (init.method === "GET") return new Response(null, { status: 204 });
      exchanges++;
      if (exchanges === 2)
        return new Response("private upstream message", { status: 401 });
      return new Response(jwt(1, now / 1000 + 7200));
    },
    () => clock,
  );
  await client.get("/test");
  clock += 61 * 60 * 1000;
  await assert.rejects(client.get("/test"), {
    kind: "access",
    status: 401,
    message: "Garmin: access",
  });
  assert.equal(exchanges, 2);
});

test("a long HTTP-date Retry-After suppresses further requests for that client", async () => {
  let gets = 0;
  const retryAt = now + 120_000;
  const client = fixture((_url, init) => {
    if (init.method === "POST") return new Response(jwt());
    gets++;
    return new Response(null, {
      status: 429,
      headers: { "Retry-After": new Date(retryAt).toUTCString() },
    });
  });
  for (let i = 0; i < 2; i++)
    await assert.rejects(client.get("/test"), {
      kind: "temporary",
      status: 429,
      retryAt,
    });
  assert.equal(gets, 1);
});

test("activity search advances by offset, propagates sport and skips duplicated IDs", async () => {
  const offsets: string[] = [];
  const client = fixture((url, init) => {
    if (init.method === "POST") return new Response(jwt());
    assert.equal(
      url.pathname,
      "/activitylist-service/activities/search/activities",
    );
    assert.equal(url.searchParams.get("activityType"), "running");
    const start = url.searchParams.get("start")!;
    offsets.push(start);
    if (start === "0")
      return Response.json([{ activityId: 42 }, { activityId: 21 }]);
    if (start === "2")
      return Response.json([{ activityId: 21 }, { activityId: 7 }]);
    return Response.json([]);
  });
  const pages = [];
  for await (const page of client.activityPages(
    "2026-11-01",
    "2026-11-10",
    "running",
    2,
  ))
    pages.push(page);
  assert.deepEqual(offsets, ["0", "2", "4"]);
  assert.deepEqual(pages, [
    [{ activityId: 42 }, { activityId: 21 }],
    [{ activityId: 7 }],
  ]);
});

test("chunked ZIP exceeding the byte cap cancels the stream without writing a file", async () => {
  let cancelled = false;
  const client = fixture((_url, init) => {
    if (init.method === "POST") return new Response(jwt());
    return new Response(
      new ReadableStream({
        pull(controller) {
          controller.enqueue(new Uint8Array(1024 * 1024));
        },
        cancel() {
          cancelled = true;
        },
      }),
    );
  });
  await assert.rejects(client.downloadActivity("42"), { kind: "size" });
  assert.ok(cancelled);
});

test("Gregorian date and activity ID validation rejects rollover and path injection", () => {
  assert.equal(calendarDate("2024-02-29"), "2024-02-29");
  assert.throws(() => calendarDate("2026-02-29"), RangeError);
  assert.throws(
    () => requests.dailySummaries("2026-11-03", "2026-11-01"),
    RangeError,
  );
  assert.throws(() => requests.download("42/../7"), RangeError);
  assert.equal(requests.hrv("2026-11-10"), "/hrv-service/hrv/2026-11-10");
});
