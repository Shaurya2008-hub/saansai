/**
 * Gemini API client for SaansAI persona advice.
 *
 * Uses ONE Gemini REST call per /api/advice request returning all three pillars
 * as structured JSON (responseMimeType: application/json, low temperature,
 * explicit timeout). Validates that every number in Gemini's output matches
 * pre-computed facts; on mismatch or error, logs fallbackReason + upstream HTTP
 * status (never API keys) and falls back to rule-based guidance.
 *
 * MODEL ID: gemini-2.5-flash (verified live on 2026-11-29 via GET /v1beta/models).
 */

import type { AQICategory, SubIndexMap } from "../types/aqi";
import type { AdviceFallbackReason, AdviceRequest, OutdoorWindow, Persona } from "../types/advice";
import { formatOutdoorWindow } from "./bestOutdoorWindow";
import { GEMINI_MODEL_ID, HOURS_PER_DAY, MASK_REQUIRED_AQI_THRESHOLD } from "./constants";
import { PERSONA_RULES } from "./personaRules";

export { GEMINI_MODEL_ID };

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const GENERATION_TEMPERATURE = 0.2;
const MAX_OUTPUT_TOKENS = 2048;
const GEMINI_TIMEOUT_MS = 10_000;
const HALF_DAY_HOURS = HOURS_PER_DAY / 2;

const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_RATE_LIMITED = 429;

/** Regex matching chemical/mask identifiers whose digits are not quantities. */
const CHEMICAL_TOKEN_REGEX =
  /\b(?:PM2\.5|PM10|NO2|NO₂|SO2|SO₂|O3|O₃|NH3|NH₃|CO2|CO₂|N95|KN95|KF94)\b/gi;
const NUMBER_TOKEN_REGEX = /\d+(?:\.\d+)?/g;

/** Three phrased sentences — one per advice pillar. */
interface PhrasedAdvice {
  routine: string;
  indoor: string;
  impact: string;
}

/** Return value of generateAdvicePillars. */
export interface GeminiAdviceResult {
  routine: string;
  indoor: string;
  impact: string;
  /** True when Gemini generated the text; false when rule-based fallback ran. */
  isAiGenerated: boolean;
  /** Structured fallback reason when isAiGenerated is false. */
  fallbackReason?: AdviceFallbackReason;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
  }>;
  error?: { message?: string };
}

interface GeminiRequestBody {
  contents: Array<{ role: string; parts: Array<{ text: string }> }>;
  generationConfig: {
    temperature: number;
    maxOutputTokens: number;
    responseMimeType: string;
  };
}

type GeminiCallResult =
  | { ok: true; advice: PhrasedAdvice }
  | { ok: false; reason: AdviceFallbackReason; status?: number };

/** Strips chemical/mask names and extracts numeric values from text. */
function extractNumbers(text: string): number[] {
  const cleaned = text.replace(CHEMICAL_TOKEN_REGEX, " ");
  const matches = cleaned.match(NUMBER_TOKEN_REGEX) ?? [];
  return matches.map((m) => Number(m)).filter((n) => Number.isFinite(n));
}

/** Builds the whitelist of numbers allowed to appear in Gemini's output. */
function buildAllowedNumberSet(
  request: AdviceRequest,
  routineFact: string,
  indoorFact: string,
  impactFact: string,
): Set<number> {
  const allowed = new Set<number>([
    request.aqi,
    Math.round(request.bestOutdoorWindow.avgPm25),
    request.bestOutdoorWindow.startHour,
    request.bestOutdoorWindow.endHour,
    request.bestOutdoorWindow.startHour % HALF_DAY_HOURS || HALF_DAY_HOURS,
    request.bestOutdoorWindow.endHour % HALF_DAY_HOURS || HALF_DAY_HOURS,
    0,
  ]);

  for (const val of Object.values(request.subIndices)) {
    if (val !== undefined) {
      allowed.add(val);
      allowed.add(Math.round(val));
    }
  }
  for (const src of [routineFact, indoorFact, impactFact]) {
    for (const num of extractNumbers(src)) allowed.add(num);
  }
  return allowed;
}

/** Checks that every number in Gemini's text appears in allowedNumbers. */
export function hasOnlyGroundedNumbers(
  advice: PhrasedAdvice,
  allowedNumbers: Set<number>,
): boolean {
  const texts = [advice.routine, advice.indoor, advice.impact];
  for (const text of texts) {
    for (const num of extractNumbers(text)) {
      if (!allowedNumbers.has(num)) return false;
    }
  }
  return true;
}

/** Formats an OutdoorWindow with average PM2.5 for prompt injection. */
function formatWindowForPrompt(win: OutdoorWindow): string {
  const windowRange = formatOutdoorWindow(win);
  const pm25 = win.avgPm25 < 0 ? "forecast unavailable" : `${win.avgPm25} µg/m³ avg PM2.5`;
  return `${windowRange} (${pm25})`;
}

/** Finds the pollutant with the highest sub-index from subIndices. */
function findWorstPollutant(subIndices: SubIndexMap): { name: string; value: number } {
  let worst = { name: "PM2.5", value: 0 };
  for (const [name, value] of Object.entries(subIndices)) {
    if (value !== undefined && value > worst.value) {
      worst = { name: name.toUpperCase(), value };
    }
  }
  return worst;
}

/** Builds one structured prompt covering all three pillars + persona rules. */
function buildPrompt(
  request: AdviceRequest,
  routineFact: string,
  indoorFact: string,
  impactFact: string,
): string {
  const rule = PERSONA_RULES[request.persona];
  const windowStr = formatWindowForPrompt(request.bestOutdoorWindow);
  const worst = findWorstPollutant(request.subIndices);
  const maskNeeded = request.aqi > MASK_REQUIRED_AQI_THRESHOLD;

  return [
    "You are SaansAI, an urban air quality communication assistant for India.",
    "TASK: Rephrase the COMPUTED FACTS below into clear 1–2 sentence guidance for each pillar.",
    "STRICT RULE: Use ONLY numbers already present in the computed facts below. Do NOT invent new numbers, percentages, times, or thresholds. Keep 24-hour IST times as given.",
    "OUTPUT: Valid JSON only with keys routine, indoor, impact.",
    "",
    "--- COMPUTED DATA (DO NOT ALTER NUMBERS OR FACTS) ---",
    `City: ${request.cityName}`,
    `Persona: ${rule.singularLabel} (${rule.routineActionNote})`,
    `Current NAQI: ${request.aqi} (${request.category}), primary driver: ${worst.name} at ${Math.round(worst.value)}`,
    `Mask needed outdoors: ${maskNeeded ? "Yes" : "No"}`,
    `Best outdoor window: ${windowStr}`,
    `Routine fact: ${routineFact}`,
    `Indoor fact: ${indoorFact}`,
    `Impact fact: ${impactFact}`,
    "--- END COMPUTED DATA ---",
    "",
    '{"routine":"<1-2 sentences>","indoor":"<1-2 sentences>","impact":"<1-2 sentences>"}',
  ].join("\n");
}

/** Parses Gemini JSON output into PhrasedAdvice or throws on schema mismatch. */
function parseGeminiText(raw: string): PhrasedAdvice {
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();

  const parsed = JSON.parse(cleaned) as unknown;
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    typeof (parsed as Record<string, unknown>)["routine"] !== "string" ||
    typeof (parsed as Record<string, unknown>)["indoor"] !== "string" ||
    typeof (parsed as Record<string, unknown>)["impact"] !== "string"
  ) {
    throw new Error("Unexpected Gemini JSON shape.");
  }

  const p = parsed as PhrasedAdvice;
  return { routine: p.routine, indoor: p.indoor, impact: p.impact };
}

/** Maps an upstream HTTP error status and message to a typed AdviceFallbackReason. */
function classifyHttpError(status: number, message?: string): AdviceFallbackReason {
  if (status === HTTP_RATE_LIMITED) return "quota";
  if (status === HTTP_UNAUTHORIZED || status === HTTP_FORBIDDEN) return "auth";
  if (status === HTTP_NOT_FOUND) return "model";
  const lower = (message ?? "").toLowerCase();
  if (lower.includes("quota") || lower.includes("rate")) return "quota";
  if (lower.includes("api key") || lower.includes("permission")) return "auth";
  return "network";
}

/** Calls the Gemini generateContent endpoint with timeout and typed error result. */
async function callGemini(prompt: string, allowedNumbers: Set<number>): Promise<GeminiCallResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { ok: false, reason: "auth" };

  const url = `${GEMINI_API_BASE}/${GEMINI_MODEL_ID}:generateContent?key=${apiKey}`;
  const body: GeminiRequestBody = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: GENERATION_TEMPERATURE,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      responseMimeType: "application/json",
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify(body),
    });

    const data = (await response.json()) as GeminiResponse;
    if (!response.ok) {
      return {
        ok: false,
        reason: classifyHttpError(response.status, data.error?.message),
        status: response.status,
      };
    }

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return { ok: false, reason: "validation", status: response.status };

    const parsed = parseGeminiText(text);
    if (!hasOnlyGroundedNumbers(parsed, allowedNumbers)) {
      return { ok: false, reason: "validation", status: response.status };
    }
    return { ok: true, advice: parsed };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { ok: false, reason: "timeout" };
    }
    if (err instanceof SyntaxError || (err instanceof Error && err.message.includes("JSON"))) {
      return { ok: false, reason: "validation" };
    }
    return { ok: false, reason: "network" };
  } finally {
    clearTimeout(timer);
  }
}

/** Generates grammatical rule-based advice without any AI involvement. */
function generateRuleBasedAdvice(
  persona: Persona,
  category: AQICategory,
  routineFact: string,
  indoorFact: string,
  impactFact: string,
  windowStr: string,
): PhrasedAdvice {
  const rule = PERSONA_RULES[persona];
  const isHazardous = category === "Very Poor" || category === "Severe";
  const routine =
    `Guidance ${rule.forPhrase}: best outdoor window is ${windowStr}. ${routineFact} ` +
    (isHazardous ? rule.maskGuidanceAboveLimit : rule.routineActionNote);

  const indoor = `${indoorFact} Prioritise this ${rule.forPhrase} today.`;
  const impact = `${impactFact} Taking this step ${rule.forPhrase} lowers both personal exposure and emissions.`;

  return { routine, indoor, impact };
}

/**
 * Generates phrased advice for all three pillars in a single Gemini call.
 * Validates numeric grounding and falls back to rule-based guidance with a
 * typed `fallbackReason` on any failure (logged server-side without secrets).
 *
 * @param request     - Validated advice request (AQI data + persona + city)
 * @param routineFact - Pre-computed routine computedFact string
 * @param indoorFact  - Pre-computed indoor ventilation computedFact string
 * @param impactFact  - Pre-computed sustainable impact computedFact string
 * @returns Phrased routine/indoor/impact strings, `isAiGenerated`, and optional `fallbackReason`
 */
export async function generateAdvicePillars(
  request: AdviceRequest,
  routineFact: string,
  indoorFact: string,
  impactFact: string,
): Promise<GeminiAdviceResult> {
  const windowStr = formatWindowForPrompt(request.bestOutdoorWindow);
  const prompt = buildPrompt(request, routineFact, indoorFact, impactFact);
  const allowed = buildAllowedNumberSet(request, routineFact, indoorFact, impactFact);
  const result = await callGemini(prompt, allowed);

  if (result.ok) {
    return { ...result.advice, isAiGenerated: true };
  }

  console.warn(
    `[SaansAI Gemini fallback] reason=${result.reason} status=${result.status ?? "n/a"}`,
  );

  const fallback = generateRuleBasedAdvice(
    request.persona,
    request.category,
    routineFact,
    indoorFact,
    impactFact,
    windowStr,
  );
  return { ...fallback, isAiGenerated: false, fallbackReason: result.reason };
}
