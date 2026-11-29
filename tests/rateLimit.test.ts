/**
 * Unit tests for lib/rateLimit.ts — per-IP sliding-window rate limiting.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { checkRateLimit, resetRateLimits } from "../lib/rateLimit";

describe("lib/rateLimit", () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it("allows requests within limit and blocks once maxReqs is reached", () => {
    const now = 1_000_000;
    expect(checkRateLimit("advice", "1.2.3.4", 2, now).allowed).toBe(true);
    expect(checkRateLimit("advice", "1.2.3.4", 2, now + 1000).allowed).toBe(true);

    const blocked = checkRateLimit("advice", "1.2.3.4", 2, now + 2000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);

    // Different IP remains unaffected
    expect(checkRateLimit("advice", "5.6.7.8", 2, now + 2000).allowed).toBe(true);
  });

  it("recovers once the sliding window expires", () => {
    const now = 1_000_000;
    checkRateLimit("aqi", "1.2.3.4", 1, now);
    expect(checkRateLimit("aqi", "1.2.3.4", 1, now + 10_000).allowed).toBe(false);
    expect(checkRateLimit("aqi", "1.2.3.4", 1, now + 61_000).allowed).toBe(true);
  });
});
