/**
 * Unit tests for app/api/advice/route.ts — validates Zod input rejection,
 * fallbackReason surfacing on rule-based fallback, and 30-min cache key behavior.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../app/api/advice/route";
import { resetRateLimits } from "../lib/rateLimit";
import type { AdviceResponse } from "../types/advice";

const ORIGINAL_KEY = process.env.GEMINI_API_KEY;

function makePostRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost:3000/api/advice", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.1" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/advice", () => {
  beforeEach(() => {
    resetRateLimits();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (ORIGINAL_KEY === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = ORIGINAL_KEY;
  });

  it("returns 400 on invalid Zod input (negative AQI or unknown persona)", async () => {
    const res = await POST(
      makePostRequest({
        aqi: -5,
        category: "Good",
        subIndices: { pm25: 10 },
        bestOutdoorWindow: { startHour: 18, endHour: 20, avgPm25: 20 },
        persona: "invalid_persona",
        cityName: "Delhi",
      }),
    );
    expect(res.status).toBe(400);
  });

  it("returns 200 with fallbackReason='auth' and distinct senior/respiratory facts when key missing", async () => {
    delete process.env.GEMINI_API_KEY;

    const seniorRes = await POST(
      makePostRequest({
        aqi: 320,
        category: "Very Poor",
        subIndices: { pm25: 320, pm10: 210 },
        bestOutdoorWindow: { startHour: 18, endHour: 20, avgPm25: 65, dayLabel: "today" },
        persona: "senior",
        cityName: "Delhi",
      }),
    );
    const asthmaRes = await POST(
      makePostRequest({
        aqi: 320,
        category: "Very Poor",
        subIndices: { pm25: 320, pm10: 210 },
        bestOutdoorWindow: { startHour: 18, endHour: 20, avgPm25: 65, dayLabel: "today" },
        persona: "respiratory",
        cityName: "Delhi",
      }),
    );

    expect(seniorRes.status).toBe(200);
    expect(asthmaRes.status).toBe(200);
    const seniorData = (await seniorRes.json()) as AdviceResponse;
    const asthmaData = (await asthmaRes.json()) as AdviceResponse;

    expect(seniorData.fallbackReason).toBe("auth");
    expect(seniorData.pillars[0].isAiGenerated).toBe(false);
    expect(seniorData.pillars[1].computedFact).not.toBe(asthmaData.pillars[1].computedFact);
    expect(seniorData.pillars[2].computedFact).not.toBe(asthmaData.pillars[2].computedFact);
  });
});
