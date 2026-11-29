/**
 * POST /api/advice
 *
 * Generates persona-specific, AQI-grounded advice covering three pillars:
 *   1. Low-emission routine (outdoor window + mask need)
 *   2. Indoor air quality (deterministic ventilation rule)
 *   3. Sustainable alternatives + impact (fixed constants, Gemini phrasing)
 *
 * Request body is Zod-validated. Results are cached in memory for 10 minutes,
 * keyed by (cityName, persona, aqiCategory).
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";
import type {
  AdviceApiError,
  AdviceRequest,
  AdviceResponse,
  PillarAdvice,
  Pillar,
  Persona,
} from "../../../types/advice";
import type { AQICategory } from "../../../types/aqi";
import { HOURS_PER_DAY, MASK_REQUIRED_AQI_THRESHOLD, MAX_AQI_VALUE } from "../../../lib/constants";
import { formatOutdoorWindow } from "../../../lib/bestOutdoorWindow";
import { computeIndoorAir } from "../../../lib/indoorAir";
import { computeImpact } from "../../../lib/impactMath";
import { generateAdvicePillars } from "../../../lib/gemini";
import type { GeminiAdviceResult } from "../../../lib/gemini";

const HTTP_BAD_REQUEST = 400;
const MAX_START_HOUR = HOURS_PER_DAY - 1;
const MAX_CITY_NAME_LENGTH = 100;

/** Cache TTL: 10 minutes in milliseconds. */
const CACHE_TTL_MS = 10 * 60 * 1000;

interface CacheEntry {
  response: AdviceResponse;
  expiresAt: number;
}

const adviceCache = new Map<string, CacheEntry>();

function buildCacheKey(city: string, persona: Persona, category: AQICategory): string {
  return `${city}::${persona}::${category}`;
}

function getCached(key: string): AdviceResponse | undefined {
  const entry = adviceCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    adviceCache.delete(key);
    return undefined;
  }
  return entry.response;
}

function setCache(key: string, response: AdviceResponse): void {
  adviceCache.set(key, { response, expiresAt: Date.now() + CACHE_TTL_MS });
}

const POLLUTANTS = ["pm25", "pm10", "no2", "o3", "so2", "co", "nh3"] as const;
const AQI_CATEGORIES = [
  "Good",
  "Satisfactory",
  "Moderately Polluted",
  "Poor",
  "Very Poor",
  "Severe",
] as const;

const adviceRequestSchema = z.object({
  aqi: z.number().int().min(0).max(MAX_AQI_VALUE),
  category: z.enum(AQI_CATEGORIES),
  subIndices: z.partialRecord(z.enum(POLLUTANTS), z.number()),
  bestOutdoorWindow: z.object({
    startHour: z.number().int().min(0).max(MAX_START_HOUR),
    endHour: z.number().int().min(0),
    avgPm25: z.number(),
  }),
  persona: z.enum(["senior", "parent", "commuter", "respiratory"]),
  cityName: z.string().min(1).max(MAX_CITY_NAME_LENGTH),
});

type ParsedBody = { ok: true; data: AdviceRequest } | { ok: false; error: string };

/** Reads and Zod-validates the POST JSON body into a typed ParsedBody union. */
async function parseAdviceRequest(request: NextRequest): Promise<ParsedBody> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { ok: false, error: "Invalid JSON body." };
  }

  const parsed = adviceRequestSchema.safeParse(body);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? "Invalid input.";
    return { ok: false, error: `Validation failed: ${msg}` };
  }
  return { ok: true, data: parsed.data };
}

/** Formats the outdoor window string for the routine pillar's computedFact. */
function buildRoutineFact(req: AdviceRequest): string {
  const { avgPm25 } = req.bestOutdoorWindow;
  const rangeStr = formatOutdoorWindow(req.bestOutdoorWindow);
  const pm25Str = avgPm25 < 0 ? "forecast unavailable" : `avg PM2.5: ${avgPm25} µg/m³`;
  const maskStr = req.aqi > MASK_REQUIRED_AQI_THRESHOLD ? " Mask recommended outdoors." : "";
  return `Best outdoor window: ${rangeStr} (${pm25Str}).${maskStr}`;
}

/** Assembles the three PillarAdvice objects from pre-computed facts and guidance. */
function assemblePillars(
  req: AdviceRequest,
  gemini: GeminiAdviceResult,
  indoorFact: string,
  impactFact: string,
): [PillarAdvice, PillarAdvice, PillarAdvice] {
  const makeCard = (pillar: Pillar, computedFact: string, aiGuidance: string): PillarAdvice => ({
    pillar,
    computedFact,
    aiGuidance,
    isAiGenerated: gemini.isAiGenerated,
  });

  return [
    makeCard("routine", buildRoutineFact(req), gemini.routine),
    makeCard("indoor", indoorFact, gemini.indoor),
    makeCard("impact", impactFact, gemini.impact),
  ];
}

/**
 * POST /api/advice
 *
 * Validates the request body, checks the cache, computes deterministic facts,
 * calls Gemini (or uses the rule-based fallback), and returns three pillar cards.
 *
 * @param request - Incoming Next.js request
 * @returns JSON AdviceResponse (200) or AdviceApiError (400)
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const parsed = await parseAdviceRequest(request);
  if (!parsed.ok) {
    return NextResponse.json<AdviceApiError>({ error: parsed.error }, { status: HTTP_BAD_REQUEST });
  }

  const req = parsed.data;
  const cacheKey = buildCacheKey(req.cityName, req.persona, req.category);
  const cached = getCached(cacheKey);
  if (cached) return NextResponse.json<AdviceResponse>(cached);

  const indoorResult = computeIndoorAir(req.category, req.persona, req.bestOutdoorWindow);
  const impactResult = computeImpact(req.category, req.persona);
  const gemini = await generateAdvicePillars(
    req,
    indoorResult.computedFact,
    impactResult.computedFact,
  );

  const pillars = assemblePillars(
    req,
    gemini,
    indoorResult.computedFact,
    impactResult.computedFact,
  );
  const response: AdviceResponse = { pillars, cachedAt: new Date().toISOString() };

  if (gemini.isAiGenerated) {
    setCache(cacheKey, response);
  }
  return NextResponse.json<AdviceResponse>(response);
}
