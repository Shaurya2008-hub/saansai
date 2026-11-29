/**
 * Unit tests for lib/gemini.ts with mocked fetch responses.
 * Verifies one-call JSON parsing, numeric grounding validation (rejecting
 * hallucinated numbers with fallbackReason="validation"), and fallbackReason
 * mapping for auth, quota, model, timeout, and network failures.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { generateAdvicePillars, hasOnlyGroundedNumbers } from "../lib/gemini";
import type { AdviceRequest } from "../types/advice";

const ORIGINAL_KEY = process.env.GEMINI_API_KEY;

const SAMPLE_REQUEST: AdviceRequest = {
  aqi: 310,
  category: "Very Poor",
  subIndices: { pm25: 310, pm10: 190 },
  bestOutdoorWindow: { startHour: 18, endHour: 20, avgPm25: 65.4, dayLabel: "today" },
  persona: "commuter",
  cityName: "Delhi",
};

const ROUTINE_FACT = "Best remaining outdoor window: 18:00–20:00 IST (avg PM2.5: 65.4 µg/m³).";
const INDOOR_FACT = "Seal all windows and doors.";
const IMPACT_FACT =
  "Switching to metro saves ~5.49 kg CO₂ and cuts PM2.5 exposure by ~34% (15 km).";

function mockGeminiResponse(text: string): Response {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ text }] } }],
    }),
  } as Response;
}

describe("lib/gemini", () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (ORIGINAL_KEY === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = ORIGINAL_KEY;
  });

  it("parses one-call structured JSON and returns isAiGenerated=true when numbers match", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        mockGeminiResponse(
          JSON.stringify({
            routine: "At NAQI 310, limit walks to 18:00–20:00 IST with PM2.5 around 65.4 µg/m³.",
            indoor: "Seal all windows and doors to keep indoor PM2.5 lower.",
            impact:
              "Taking the metro over 15 km saves 5.49 kg CO2 and reduces PM2.5 exposure by 34%.",
          }),
        ),
      ),
    );

    const res = await generateAdvicePillars(SAMPLE_REQUEST, ROUTINE_FACT, INDOOR_FACT, IMPACT_FACT);
    expect(res.isAiGenerated).toBe(true);
    expect(res.fallbackReason).toBeUndefined();
    expect(res.routine).toContain("18:00");
  });

  it("rejects invented numbers with fallbackReason='validation'", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        mockGeminiResponse(
          JSON.stringify({
            routine: "Wait until AQI drops below 999 or walk 42 km.",
            indoor: "Keep windows closed.",
            impact: "Saves 5.49 kg CO2.",
          }),
        ),
      ),
    );

    const res = await generateAdvicePillars(SAMPLE_REQUEST, ROUTINE_FACT, INDOOR_FACT, IMPACT_FACT);
    expect(res.isAiGenerated).toBe(false);
    expect(res.fallbackReason).toBe("validation");
  });

  it("maps missing key to 'auth', 429 to 'quota', 404 to 'model', AbortError to 'timeout', throw to 'network'", async () => {
    delete process.env.GEMINI_API_KEY;
    const missing = await generateAdvicePillars(
      SAMPLE_REQUEST,
      ROUTINE_FACT,
      INDOOR_FACT,
      IMPACT_FACT,
    );
    expect(missing.fallbackReason).toBe("auth");

    process.env.GEMINI_API_KEY = "test-gemini-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          ({
            ok: false,
            status: 429,
            json: async () => ({ error: { message: "Quota" } }),
          }) as Response,
      ),
    );
    expect(
      (await generateAdvicePillars(SAMPLE_REQUEST, ROUTINE_FACT, INDOOR_FACT, IMPACT_FACT))
        .fallbackReason,
    ).toBe("quota");

    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          ({
            ok: false,
            status: 404,
            json: async () => ({ error: { message: "Not found" } }),
          }) as Response,
      ),
    );
    expect(
      (await generateAdvicePillars(SAMPLE_REQUEST, ROUTINE_FACT, INDOOR_FACT, IMPACT_FACT))
        .fallbackReason,
    ).toBe("model");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const err = new Error("aborted");
        err.name = "AbortError";
        throw err;
      }),
    );
    expect(
      (await generateAdvicePillars(SAMPLE_REQUEST, ROUTINE_FACT, INDOOR_FACT, IMPACT_FACT))
        .fallbackReason,
    ).toBe("timeout");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("ECONNRESET");
      }),
    );
    expect(
      (await generateAdvicePillars(SAMPLE_REQUEST, ROUTINE_FACT, INDOOR_FACT, IMPACT_FACT))
        .fallbackReason,
    ).toBe("network");
  });

  it("allows chemical tokens like PM2.5, CO2, and N95 without false validation failure", () => {
    const allowed = new Set([5.49, 34]);
    expect(
      hasOnlyGroundedNumbers(
        {
          routine: "Wear an N95 mask against PM2.5 and PM10.",
          indoor: "Block NO2 and SO2 indoors.",
          impact: "Save 5.49 kg CO2 and cut exposure by 34%.",
        },
        allowed,
      ),
    ).toBe(true);
  });
});
