/**
 * Unit tests for lib/gemini.ts with mocked fetch responses.
 * Verifies Gemini JSON parsing, markdown fence stripping, and safe rule-based
 * fallbacks when GEMINI_API_KEY is missing, HTTP fails, or JSON is invalid.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { generateAdvicePillars } from "../lib/gemini";
import type { AdviceRequest } from "../types/advice";

const ORIGINAL_KEY = process.env.GEMINI_API_KEY;

const SAMPLE_REQUEST: AdviceRequest = {
  aqi: 310,
  category: "Very Poor",
  subIndices: { pm25: 310, pm10: 190 },
  bestOutdoorWindow: { startHour: 14, endHour: 16, avgPm25: 65.4 },
  persona: "commuter",
  cityName: "Delhi",
};

const INDOOR_FACT = "Seal all windows and doors.";
const IMPACT_FACT = "Switching to metro saves ~5.49 kg CO₂.";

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
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (ORIGINAL_KEY === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = ORIGINAL_KEY;
  });

  it("returns isAiGenerated=true when Gemini responds with valid JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        mockGeminiResponse(
          JSON.stringify({
            routine: "Go out between 14:00 and 16:00 IST with an N95 mask.",
            indoor: "Keep windows closed today.",
            impact: "Taking metro cuts 5.49 kg CO2.",
          }),
        ),
      ),
    );

    const res = await generateAdvicePillars(SAMPLE_REQUEST, INDOOR_FACT, IMPACT_FACT);
    expect(res.isAiGenerated).toBe(true);
    expect(res.routine).toContain("14:00");
    expect(res.impact).toContain("5.49");
  });

  it("strips markdown code fences if Gemini wraps JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        mockGeminiResponse('```json\n{"routine":"R","indoor":"I","impact":"M"}\n```'),
      ),
    );

    const res = await generateAdvicePillars(SAMPLE_REQUEST, INDOOR_FACT, IMPACT_FACT);
    expect(res.isAiGenerated).toBe(true);
    expect(res).toEqual({ routine: "R", indoor: "I", impact: "M", isAiGenerated: true });
  });

  it("falls back to rule-based advice when GEMINI_API_KEY is missing", async () => {
    delete process.env.GEMINI_API_KEY;
    const res = await generateAdvicePillars(SAMPLE_REQUEST, INDOOR_FACT, IMPACT_FACT);
    expect(res.isAiGenerated).toBe(false);
    expect(res.indoor).toContain(INDOOR_FACT);
    expect(res.impact).toContain(IMPACT_FACT);
  });

  it("falls back gracefully on HTTP 429 rate-limit, invalid JSON, or network error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          ({
            ok: false,
            status: 429,
            json: async () => ({ error: { message: "Quota exceeded" } }),
          }) as Response,
      ),
    );
    expect(
      (await generateAdvicePillars(SAMPLE_REQUEST, INDOOR_FACT, IMPACT_FACT)).isAiGenerated,
    ).toBe(false);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => mockGeminiResponse("not valid json")),
    );
    expect(
      (await generateAdvicePillars(SAMPLE_REQUEST, INDOOR_FACT, IMPACT_FACT)).isAiGenerated,
    ).toBe(false);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("ECONNRESET");
      }),
    );
    expect(
      (await generateAdvicePillars(SAMPLE_REQUEST, INDOOR_FACT, IMPACT_FACT)).isAiGenerated,
    ).toBe(false);
  });
});
