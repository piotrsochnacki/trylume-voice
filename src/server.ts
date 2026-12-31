import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type KVLike = {
  get: (key: string) => Promise<string | null>;
  put: (key: string, value: string, opts?: { expirationTtl?: number }) => Promise<void>;
};

type WorkerEnv = {
  RATE_LIMIT_KV?: KVLike;
  GEMINI_API_KEY?: string;
  DEEPSEEK_API_KEY?: string;
  VIP_ACCESS_TOKEN?: string;
  APP_PIN?: string;
  MAX_RPM_PER_IP?: string;
  MAX_DAILY_PER_IP?: string;
  MAX_GLOBAL_DAILY?: string;
  [key: string]: unknown;
};

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;
const memCounters = new Map<string, { value: number; expiresAt: number }>();

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

function bridgeWorkerEnv(env: unknown): WorkerEnv {
  const e = (env && typeof env === "object" ? env : {}) as WorkerEnv;
  (globalThis as Record<string, unknown>).__TRYLUME_ENV__ = e;
  if (typeof process !== "undefined" && process.env) {
    for (const key of ["GEMINI_API_KEY", "DEEPSEEK_API_KEY", "GOOGLE_CLOUD_PROJECT", "VERTEX_PROJECT_ID"]) {
      const val = e[key];
      if (typeof val === "string" && val.trim() && !process.env[key]) {
        process.env[key] = val.trim();
      }
    }
  }
  return e;
}

async function kvGetInt(kv: KVLike | undefined, key: string): Promise<number> {
  if (kv && typeof kv.get === "function") {
    const raw = await kv.get(key);
    return raw ? parseInt(raw, 10) || 0 : 0;
  }
  const hit = memCounters.get(key);
  if (!hit || Date.now() > hit.expiresAt) {
    memCounters.delete(key);
    return 0;
  }
  return hit.value;
}

async function kvPutInt(kv: KVLike | undefined, key: string, value: number, ttlSeconds: number): Promise<void> {
  if (kv && typeof kv.put === "function") {
    await kv.put(key, String(value), { expirationTtl: Math.max(60, ttlSeconds) });
    return;
  }
  memCounters.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
}

const MAX_VOICE_CONTENT_LENGTH = 8 * 1024 * 1024; // 8 MB cap for audio/image payload

async function checkPublicAiRateLimit(request: Request, env: WorkerEnv): Promise<Response | null> {
  if (request.method !== "POST") return null;

  // Normal PIN-unlocked users bypass all public rate limits (PIN itself protects the endpoint)
  const expectedPin = getAppPin(env);
  if (expectedPin) {
    const cookieHeader = request.headers.get("cookie") || "";
    const pinMatch = cookieHeader.match(/(?:^|;\s*)trylume_pin_auth=([^;]+)/);
    const cookiePin = pinMatch ? decodeURIComponent(pinMatch[1]).trim() : "";
    if (cookiePin && cookiePin === expectedPin) {
      return null;
    }
  }

  // VIP bypass (optional secondary token)
  const vipToken = typeof env.VIP_ACCESS_TOKEN === "string" ? env.VIP_ACCESS_TOKEN.trim() : "";
  if (vipToken) {
    const cookieHeader = request.headers.get("cookie") || "";
    const match = cookieHeader.match(/(?:^|;\s*)trylume_vip=([^;]+)/);
    const cookieVip = match ? decodeURIComponent(match[1]).trim() : "";
    if (cookieVip && cookieVip === vipToken) {
      return null;
    }
  }

  const contentLength = parseInt(request.headers.get("content-length") || "0", 10) || 0;
  if (contentLength > MAX_VOICE_CONTENT_LENGTH) {
    return new Response(
      JSON.stringify({
        error: "Payload too large for public demo (max 8 MB).",
        code: "payload_too_large",
      }),
      {
        status: 413,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const kv = env.RATE_LIMIT_KV;
  const ip = (request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "anon")
    .split(",")[0]
    .trim()
    .slice(0, 64);

  const now = Date.now();
  const minBucket = Math.floor(now / 60000);
  const dayBucket = new Date(now).toISOString().slice(0, 10);

  const rpmLimit = Math.max(1, parseInt(String(env.MAX_RPM_PER_IP || "6"), 10) || 6);
  const dailyIpLimit = Math.max(1, parseInt(String(env.MAX_DAILY_PER_IP || "30"), 10) || 30);
  const globalDailyLimit = Math.max(1, parseInt(String(env.MAX_GLOBAL_DAILY || "150"), 10) || 150);

  const minKey = `voice:min:${ip}:${minBucket}`;
  const dayKey = `voice:day:${ip}:${dayBucket}`;
  const globalKey = `voice:global:${dayBucket}`;

  const [minCount, dayCount, globalCount] = await Promise.all([
    kvGetInt(kv, minKey),
    kvGetInt(kv, dayKey),
    kvGetInt(kv, globalKey),
  ]);

  if (globalCount >= globalDailyLimit || dayCount >= dailyIpLimit || minCount >= rpmLimit) {
    const retryAfter = minCount >= rpmLimit ? 60 : 3600;
    return new Response(
      JSON.stringify({
        error: "Public demo rate limit reached. Please try again shortly.",
        code: globalCount >= globalDailyLimit ? "daily_demo_cap" : "rate_limit_exceeded",
        retryAfterSeconds: retryAfter,
      }),
      {
        status: 429,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Retry-After": String(retryAfter),
          "Cache-Control": "no-store",
        },
      },
    );
  }

  await Promise.all([
    kvPutInt(kv, minKey, minCount + 1, 120),
    kvPutInt(kv, dayKey, dayCount + 1, 86400),
    kvPutInt(kv, globalKey, globalCount + 1, 86400),
  ]);

  return null;
}

const ANTI_CACHE_HEADERS: Record<string, string> = {
  "Cache-Control": "no-cache, no-store, must-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

function shouldBypassCache(request: Request, response: Response): boolean {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("text/html")) return true;

  try {
    const { pathname } = new URL(request.url);
    if (pathname === "/sw.js" || pathname.endsWith("/sw.js") || pathname === "/manifest.json") {
      return true;
    }
  } catch {
    // Ignore malformed URLs
  }
  return false;
}

function withAntiCacheHeaders(request: Request, response: Response): Response {
  if (!shouldBypassCache(request, response)) return response;

  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(ANTI_CACHE_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: {
      "content-type": "text/html; charset=utf-8",
      ...ANTI_CACHE_HEADERS,
    },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

function getAppPin(workerEnv: WorkerEnv): string {
  const fromEnv = typeof workerEnv.APP_PIN === "string" ? workerEnv.APP_PIN.trim() : "";
  if (fromEnv) return fromEnv;
  if (typeof process !== "undefined" && process.env && typeof process.env.APP_PIN === "string") {
    return process.env.APP_PIN.trim();
  }
  return "";
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const workerEnv = bridgeWorkerEnv(env);
      const url = new URL(request.url);

      if (url.pathname === "/api/pin-status" && request.method === "GET") {
        const expectedPin = getAppPin(workerEnv);
        return new Response(JSON.stringify({ required: Boolean(expectedPin) }), {
          status: 200,
          headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
        });
      }

      if (url.pathname === "/api/verify-pin" && request.method === "POST") {
        const expectedPin = getAppPin(workerEnv);
        let suppliedPin = "";
        try {
          const body = (await request.json()) as { pin?: unknown };
          suppliedPin = typeof body.pin === "string" ? body.pin.trim() : "";
        } catch {}
        const ok = !expectedPin || suppliedPin === expectedPin;
        const headers: Record<string, string> = {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        };
        if (ok && expectedPin) {
          headers["Set-Cookie"] = `trylume_pin_auth=${encodeURIComponent(expectedPin)}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`;
        }
        return new Response(JSON.stringify({ ok }), {
          status: ok ? 200 : 401,
          headers,
        });
      }

      const rateLimited = await checkPublicAiRateLimit(request, workerEnv);
      if (rateLimited) return rateLimited;

      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      const normalized = await normalizeCatastrophicSsrResponse(response);
      return withAntiCacheHeaders(request, normalized);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: {
          "content-type": "text/html; charset=utf-8",
          ...ANTI_CACHE_HEADERS,
        },
      });
    }
  },
};
