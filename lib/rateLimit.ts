/**
 * Lightweight per-IP sliding-window rate limiter for API routes.
 *
 * Note: Serverless instances maintain independent in-memory Maps; this guards
 * against bursts hitting a warm instance and prevents quota exhaustion.
 */

import type { NextRequest } from "next/server";

/** Default rate-limit window duration (1 minute in milliseconds). */
export const RATE_LIMIT_WINDOW_MS = 60 * 1000;

/** Maximum requests per minute per IP for /api/advice. */
export const ADVICE_RATE_LIMIT_MAX = 20;

/** Maximum requests per minute per IP for /api/aqi. */
export const AQI_RATE_LIMIT_MAX = 30;

interface RateLimitBucket {
  timestamps: number[];
}

/** Result returned by checkRateLimit. */
export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

const buckets = new Map<string, RateLimitBucket>();

/**
 * Extracts a client identifier from standard proxy/Vercel headers.
 *
 * @param request - Incoming Next.js request
 * @returns IP string or "unknown"
 */
export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp || "unknown";
}

/**
 * Checks and records a request against a per-(namespace, ip) sliding window.
 *
 * @param namespace - Route identifier (e.g. "advice" or "aqi")
 * @param ip        - Client IP address
 * @param maxReqs   - Maximum allowed requests in RATE_LIMIT_WINDOW_MS
 * @param nowMs     - Optional timestamp override for deterministic tests
 * @returns RateLimitResult indicating whether the request is allowed
 */
export function checkRateLimit(
  namespace: string,
  ip: string,
  maxReqs: number,
  nowMs: number = Date.now(),
): RateLimitResult {
  const key = `${namespace}::${ip}`;
  const cutoff = nowMs - RATE_LIMIT_WINDOW_MS;
  const existing = buckets.get(key)?.timestamps ?? [];
  const active = existing.filter((ts) => ts > cutoff);

  if (active.length >= maxReqs) {
    const oldest = active[0] ?? nowMs;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - nowMs) / 1000));
    buckets.set(key, { timestamps: active });
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  active.push(nowMs);
  buckets.set(key, { timestamps: active });
  return {
    allowed: true,
    remaining: Math.max(0, maxReqs - active.length),
    retryAfterSec: 0,
  };
}

/**
 * Clears all rate-limit buckets (used by unit tests for isolation).
 */
export function resetRateLimits(): void {
  buckets.clear();
}
