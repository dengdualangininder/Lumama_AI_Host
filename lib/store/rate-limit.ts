import "server-only";

type Bucket = {
  count: number;
  resetAt: number;
};

const buckets = new Map<string, Bucket>();

export type RateLimitResult =
  | { ok: true }
  | { ok: false; status: 429; error: "rate_limited"; retryAfterSeconds: number };

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true };
  }

  if (existing.count >= limit) {
    return {
      ok: false,
      status: 429,
      error: "rate_limited",
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return { ok: true };
}

export function getClientIp(request: Request) {
  if (process.env.VIBESTAGE_TRUST_PROXY_HEADERS !== "1") {
    return "local";
  }

  return (
    sanitizeIp(request.headers.get("cf-connecting-ip")) ??
    sanitizeIp(request.headers.get("x-real-ip")) ??
    sanitizeIp(request.headers.get("x-forwarded-for")?.split(",")[0]) ??
    "local"
  );
}

function sanitizeIp(value: string | null | undefined) {
  const trimmed = value?.trim();
  if (!trimmed) {
    return null;
  }
  return /^[A-Fa-f0-9:.]{2,45}$/u.test(trimmed) ? trimmed : null;
}

export function rateLimitResponse(result: Extract<RateLimitResult, { ok: false }>) {
  return {
    body: {
      error: result.error,
      retryAfterSeconds: result.retryAfterSeconds,
    },
    init: {
      status: result.status,
      headers: {
        "Retry-After": String(result.retryAfterSeconds),
      },
    },
  };
}
