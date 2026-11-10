import { requests } from "./requests";

const ORIGIN = "https://personal.connectapi.garmin.com";
const TOKEN = "/personalapitoken-service/personal-api/personal-api-key/token";
const MAX_JSON = 12 * 1024 * 1024;
const MAX_FIT_ZIP = 16 * 1024 * 1024;
const REFRESH_MARGIN_MS = 60 * 60 * 1000;
const MAX_INLINE_WAIT_MS = 5000;

export type GarminFailure =
  | "access"
  | "temporary"
  | "missing"
  | "schema"
  | "configuration"
  | "http"
  | "size";

export class GarminError extends Error {
  constructor(
    readonly kind: GarminFailure,
    readonly status?: number,
    readonly retryAt?: number,
  ) {
    // All outward errors omit personal values, URLs, upstream bodies and headers.
    super("Garmin: " + kind);
    this.name = "GarminError";
  }
}

type Options = {
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
};

function parseRetryAt(header: string | null, now: number): number | undefined {
  if (!header) return;
  const time = /^\d+$/.test(header.trim())
    ? now + Number(header) * 1000
    : Date.parse(header);
  if (Number.isFinite(time)) return Math.max(now, time);
}

async function readBounded(
  response: Response,
  maxBytes: number,
): Promise<Uint8Array> {
  if (Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    throw new GarminError("size");
  }
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array(0);
  let length = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      length += next.value.byteLength;
      if (length > maxBytes) {
        await reader.cancel();
        throw new GarminError("size");
      }
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  const output = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}

function retryFailure(error: unknown): GarminError {
  return error instanceof GarminError ? error : new GarminError("temporary");
}

function safeUrl(path: string): URL {
  if (
    !path.startsWith("/") ||
    path.startsWith("//") ||
    /[\\#\u0000-\u001f]/.test(path)
  )
    throw new GarminError("configuration");
  const url = new URL(path, ORIGIN);
  if (url.origin !== ORIGIN) throw new GarminError("configuration");
  return url;
}

type Token = { value: string; expires: number };

export class GarminClient {
  private readonly key: string;
  private readonly fetcher: typeof fetch;
  private readonly now: () => number;
  private readonly wait: (ms: number) => Promise<void>;
  private readonly timeout: number;
  private cached?: Token;
  private exchange?: Promise<Token>;
  private blockedUntil = 0;

  constructor(
    key = process.env.GARMIN_PERSONAL_API_KEY,
    options: Options = {},
  ) {
    if (!key?.trim() || /[\r\n]/.test(key))
      throw new GarminError("configuration");
    this.key = key.trim();
    this.fetcher = options.fetch ?? fetch;
    this.now = options.now ?? Date.now;
    this.wait =
      options.sleep ??
      ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.timeout = options.timeoutMs ?? 15_000;
  }

  private async request(
    path: string,
    authorization: string,
    maxBytes: number,
    method: "GET" | "POST",
  ) {
    const url = safeUrl(path);
    for (let attempt = 0; ; attempt++) {
      const cooldown = this.blockedUntil - this.now();
      if (cooldown > MAX_INLINE_WAIT_MS)
        throw new GarminError("temporary", 429, this.blockedUntil);
      if (cooldown > 0) await this.wait(cooldown);
      try {
        const response = await this.fetcher(url, {
          method,
          headers: { Authorization: authorization },
          cache: "no-store",
          redirect: "error",
          credentials: "omit",
          signal: AbortSignal.timeout(this.timeout),
        });
        if (response.ok) return await readBounded(response, maxBytes);
        const status = response.status;
        await response.body?.cancel();
        if (status === 429 || status === 408 || status >= 500) {
          const retryAt = parseRetryAt(
            response.headers.get("Retry-After"),
            this.now(),
          );
          if (status === 429) {
            this.blockedUntil = Math.max(
              this.blockedUntil,
              retryAt ?? this.now() + 1000,
            );
          }
          throw new GarminError("temporary", status, retryAt);
        }
        if (
          status === 401 ||
          status === 403 ||
          (status === 400 && method === "POST")
        )
          throw new GarminError("access", status);
        if (status === 404) throw new GarminError("missing", status);
        throw new GarminError("http", status);
      } catch (cause) {
        const error = retryFailure(cause);
        const backoff =
          error.retryAt === undefined
            ? 250 * 2 ** attempt
            : error.retryAt - this.now();
        if (
          error.kind !== "temporary" ||
          attempt >= 2 ||
          backoff > MAX_INLINE_WAIT_MS
        )
          throw error;
        await this.wait(Math.max(0, backoff));
      }
    }
  }

  private async obtainToken(): Promise<Token> {
    const raw = await this.request(TOKEN, "ApiKey " + this.key, 32_768, "POST");
    const value = new TextDecoder().decode(raw).trim();
    const parts = value.split(".");
    if (
      parts.length !== 3 ||
      !parts.every((part) => /^[a-zA-Z0-9_-]+$/.test(part))
    )
      throw new GarminError("schema");
    let payload: unknown;
    try {
      payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    } catch {
      throw new GarminError("schema");
    }
    // exp is only a cache hint. Garmin validates the bearer on every API call.
    if (
      !payload ||
      typeof payload !== "object" ||
      !("exp" in payload) ||
      typeof payload.exp !== "number" ||
      !Number.isFinite(payload.exp)
    )
      throw new GarminError("schema");
    const expires = payload.exp * 1000;
    if (expires <= this.now()) throw new GarminError("access");
    return { value, expires };
  }

  private async token(): Promise<Token> {
    if (this.cached && this.cached.expires - this.now() > REFRESH_MARGIN_MS)
      return this.cached;
    // Independent sync families share a single in-flight key exchange.
    this.exchange ??= this.obtainToken()
      .then((token) => (this.cached = token))
      .finally(() => {
        this.exchange = undefined;
      });
    return this.exchange;
  }

  private async authorized(path: string, cap: number): Promise<Uint8Array> {
    const current = await this.token();
    try {
      return await this.request(path, "Bearer " + current.value, cap, "GET");
    } catch (error) {
      if (!(error instanceof GarminError) || error.status !== 401) throw error;
      if (this.cached?.value === current.value) this.cached = undefined;
      const replacement = await this.token();
      return this.request(path, "Bearer " + replacement.value, cap, "GET");
    }
  }

  async get(path: string): Promise<unknown> {
    const bytes = await this.authorized(path, MAX_JSON);
    if (!bytes.byteLength) return null;
    try {
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new GarminError("schema");
    }
  }

  async downloadActivity(id: string | number): Promise<Uint8Array> {
    const bytes = await this.authorized(requests.download(id), MAX_FIT_ZIP);
    if (!bytes.byteLength) throw new GarminError("missing");
    return bytes;
  }

  async *activityPages(
    startDate: string,
    endDate: string,
    activityType?: string,
    pageSize = 20,
  ) {
    let offset = 0;
    const seen = new Set<string>();
    for (;;) {
      const rows = await this.get(
        requests.activities(startDate, endDate, offset, pageSize, activityType),
      );
      if (rows === null) return;
      if (!Array.isArray(rows) || rows.length > pageSize)
        throw new GarminError("schema");
      const unique: unknown[] = [];
      for (const row of rows) {
        const id: unknown = row?.activityId;
        if (typeof id !== "number" && typeof id !== "string")
          throw new GarminError("schema");
        if (!seen.has(String(id))) {
          seen.add(String(id));
          unique.push(row);
        }
      }
      if (rows.length && !unique.length) throw new GarminError("schema");
      if (unique.length) yield unique;
      if (rows.length < pageSize) return;
      offset += rows.length;
    }
  }
}
