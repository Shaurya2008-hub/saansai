/**
 * POST /api/advice
 *
 * Generates persona-specific, AQI-grounded advice covering three pillars:
 *   1. Low-emission routine (future outdoor window + persona exertion/mask rules)
 *   2. Indoor air quality (deterministic ventilation rule)
 *   3. Sustainable alternatives + impact (persona-relevant computed CO₂/exposure fact)
 *
 * Request body is Zod-validated and protected by a per-IP rate limit.
 * Results are cached in memory for ADVICE_CACHE_TTL_MS (30 minutes), keyed by
 * city + category + persona + window. Note: Vercel serverless memory is per-instance.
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
} from "../../../types/advice";
import {
  ADVICE_CACHE_TTL_MS,
  HOURS_PER_DAY,
  MASK_REQUIRED_AQI_THRESHOLD,
  MAX_AQI_VALUE,
  MAX_CITY_NAME_LENGTH,
} from "../../../lib/constants";
import { formatOutdoorWindow } from "../../../lib/bestOutdoorWindow";
import { computeIndoorAir } from "../../../lib/indoorAir";
import { computeImpact } from "../../../lib/impactMath";
import { generateAdvicePillars } from "../../../lib/gemini";
import type { GeminiAdviceResult } from "../../../lib/gemini";
import { PERSONA_RULES } from "../../../lib/personaRules";
import { ADVICE_RATE_LIMIT_MAX, checkRateLimit, getClientIp } from "../../../lib/rateLimit";

const HTTP_BAD_REQUEST = 400;
const HTTP_TOO_MANY_REQUESTS = 429;
const MAX_START_HOUR = HOURS_PER_DAY - 1;

interface CacheEntry {
  response: AdviceResponse;
  expiresAt: number;
}

// Per-serverless-instance in-memory cache; prevents duplicate Gemini calls on warm instances.
const adviceCache = new Map<string, CacheEntry>();

function buildCacheKey(req: AdviceRequest): string {
  const { startHour, endHour, dayLabel } = req.bestOutdoorWindow;
  return `${req.cityName}::${req.category}::${req.persona}::${startHour}-${endHour}-${dayLabel ?? "today"}`;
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
  adviceCache.set(key, { response, expiresAt: Date.now() + ADVICE_CACHE_TTL_MS });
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
    dayLabel: z.enum(["today", "tomorrow"]).optional(),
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

/** Formats deterministic routine computedFact tailored to persona thresholds & future window. */
function buildRoutineFact(req: AdviceRequest): string {
  const { avgPm25, dayLabel } = req.bestOutdoorWindow;
  const rangeStr = formatOutdoorWindow(req.bestOutdoorWindow);
  const pm25Str = avgPm25 < 0 ? "forecast unavailable" : `avg PM2.5: ${avgPm25} µg/m³`;
  const rule = PERSONA_RULES[req.persona];

  const windowPrefix =
    dayLabel === "tomorrow"
      ? `No future outdoor window remains today; tomorrow's best window is ${rangeStr} (${pm25Str}).`
      : `Best remaining outdoor window: ${rangeStr} (${pm25Str}).`;

  const exertionClause = req.aqi > rule.exertionLimitAqi ? ` ${rule.routineActionNote}` : "";
  const maskClause = req.aqi > MASK_REQUIRED_AQI_THRESHOLD ? ` ${rule.maskGuidanceAboveLimit}` : "";

  return `${windowPrefix}${exertionClause}${maskClause}`;
}

/** Assembles the three PillarAdvice objects from pre-computed facts and guidance. */
function assemblePillars(
  gemini: GeminiAdviceResult,
  routineFact: string,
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
    makeCard("routine", routineFact, gemini.routine),
    makeCard("indoor", indoorFact, gemini.indoor),
    makeCard("impact", impactFact, gemini.impact),
  ];
}

/**
 * POST /api/advice
 *
 * Validates the request body, enforces per-IP rate limit, checks the 30-min
 * cache, computes persona-differentiated deterministic facts, runs a single
 * Gemini call (or rule-based fallback with `fallbackReason`), and returns 3 pillars.
 *
 * @param request - Incoming Next.js request
 * @returns JSON AdviceResponse (200) or AdviceApiError (400/429)
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const limit = checkRateLimit("advice", getClientIp(request), ADVICE_RATE_LIMIT_MAX);
  if (!limit.allowed) {
    return NextResponse.json<AdviceApiError>(
      { error: "Too many advice requests. Please wait a minute and retry." },
      { status: HTTP_TOO_MANY_REQUESTS, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }

  const parsed = await parseAdviceRequest(request);
  if (!parsed.ok) {
    return NextResponse.json<AdviceApiError>({ error: parsed.error }, { status: HTTP_BAD_REQUEST });
  }

  const req = parsed.data;
  const cacheKey = buildCacheKey(req);
  const cached = getCached(cacheKey);
  if (cached) return NextResponse.json<AdviceResponse>(cached);

  const routineFact = buildRoutineFact(req);
  const indoorResult = computeIndoorAir(req.category, req.persona, req.bestOutdoorWindow);
  const impactResult = computeImpact(req.category, req.persona);
  const gemini = await generateAdvicePillars(
    req,
    routineFact,
    indoorResult.computedFact,
    impactResult.computedFact,
  );

  const pillars = assemblePillars(
    gemini,
    routineFact,
    indoorResult.computedFact,
    impactResult.computedFact,
  );
  const response: AdviceResponse = {
    pillars,
    cachedAt: new Date().toISOString(),
    ...(gemini.fallbackReason ? { fallbackReason: gemini.fallbackReason } : {}),
  };

  if (gemini.isAiGenerated) setCache(cacheKey, response);
  return NextResponse.json<AdviceResponse>(response);
}
