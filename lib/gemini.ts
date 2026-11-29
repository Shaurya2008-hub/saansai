/**
 * Gemini API client for SaansAI persona advice.
 *
 * Uses the Gemini REST API directly (no SDK dependency) with a stable,
 * verified model ID.
 *
 * MODEL ID: gemini-2.5-flash
 * SOURCE: Verified live against GET /v1beta/models on 2026-11-29
 *   (gemini-1.5-flash-002 returned 404 NOT_FOUND on v1beta).
 *   Metadata: "Stable version of Gemini 2.5 Flash... released in June of 2025."
 *   Supports generateContent; verifiable in Google AI Studio at https://aistudio.google.com
 *
 * On any failure (missing key, HTTP error, rate-limit, parse error), the module
 * silently falls back to rule-based advice — the app never crashes.
 */

import type { AQICategory, SubIndexMap } from "../types/aqi";
import type { AdviceRequest, OutdoorWindow, Persona } from "../types/advice";
import { PERSONA_LABELS } from "../types/advice";
import { formatOutdoorWindow } from "./bestOutdoorWindow";
import { GEMINI_MODEL_ID, MASK_REQUIRED_AQI_THRESHOLD } from "./constants";

export { GEMINI_MODEL_ID };

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

/** Temperature for advice generation — kept low to minimise hallucination risk. */
const GENERATION_TEMPERATURE = 0.3;

/**
 * Token budget for response + internal thinking tokens (Gemini 2.5 Flash
 * includes thinking tokens within maxOutputTokens).
 */
const MAX_OUTPUT_TOKENS = 2048;

/** Three phrased sentences — one per advice pillar. */
interface PhrasedAdvice {
  routine: string;
  indoor: string;
  impact: string;
}

/** What generateAdvicePillars returns to the route. */
export interface GeminiAdviceResult {
  routine: string;
  indoor: string;
  impact: string;
  /** true = Gemini-generated; false = deterministic rule-based fallback. */
  isAiGenerated: boolean;
}

/** Minimal shape of a Gemini generateContent REST response. */
interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
  }>;
  error?: { message?: string };
}

/** Typed result of a Gemini REST generateContent call. */
type GeminiCallResult = { ok: true; advice: PhrasedAdvice } | { ok: false; error: string };

/** Request body for the Gemini generateContent endpoint. */
interface GeminiRequestBody {
  contents: Array<{ role: string; parts: Array<{ text: string }> }>;
  generationConfig: {
    temperature: number;
    maxOutputTokens: number;
    responseMimeType: string;
  };
}

/** Formats an OutdoorWindow with its average PM2.5 for prompt injection. */
function formatWindowForPrompt(win: OutdoorWindow): string {
  const windowRange = formatOutdoorWindow(win);
  const pm25 = win.avgPm25 < 0 ? "forecast unavailable" : `${win.avgPm25} µg/m³ avg PM2.5`;
  return `${windowRange} (${pm25})`;
}

/** Finds the pollutant with the highest sub-index from the subIndices map. */
function findWorstPollutant(subIndices: SubIndexMap): { name: string; value: number } {
  let worst = { name: "PM2.5", value: 0 };
  for (const [name, value] of Object.entries(subIndices)) {
    if (value !== undefined && value > worst.value) {
      worst = { name: name.toUpperCase(), value };
    }
  }
  return worst;
}

/**
 * Builds the structured prompt injected into Gemini.
 * All placeholders are pre-computed values — Gemini is instructed not to change them.
 */
function buildPrompt(request: AdviceRequest, indoorFact: string, impactFact: string): string {
  const personaLabel = PERSONA_LABELS[request.persona];
  const windowStr = formatWindowForPrompt(request.bestOutdoorWindow);
  const worst = findWorstPollutant(request.subIndices);
  const maskNeeded = request.aqi > MASK_REQUIRED_AQI_THRESHOLD;

  return [
    "You are SaansAI, a health communication assistant for Indian urban air quality.",
    "TASK: Rephrase the COMPUTED DATA below into clear, empathetic 1–2 sentence guidance.",
    "RULES: DO NOT invent, change, or contradict any numbers, times, pollutants, or facts below.",
    "OUTPUT: Respond ONLY with valid JSON in the exact shape shown. No markdown. No extra text.",
    "",
    "--- COMPUTED DATA (DO NOT MODIFY) ---",
    `City: ${request.cityName}`,
    `Persona: ${personaLabel}`,
    `Current NAQI: ${request.aqi} (${request.category})`,
    `Worst pollutant sub-index: ${worst.name} at ${Math.round(worst.value)}`,
    `Best outdoor window: ${windowStr}`,
    `Mask needed outdoors: ${maskNeeded ? "Yes" : "No"}`,
    `Indoor ventilation rule: ${indoorFact}`,
    `Sustainable impact: ${impactFact}`,
    "--- END COMPUTED DATA ---",
    "",
    "Required JSON (exact keys, no markdown):",
    '{"routine":"<1-2 sentences: best window + mask + persona context>",',
    ' "indoor":"<1-2 sentences: ventilation rule rephrased for this persona>",',
    ' "impact":"<1-2 sentences: explain the impact fact in plain language>"}',
  ].join("\n");
}

/**
 * Strips optional markdown code-fence wrappers and parses the JSON response
 * from Gemini into the expected PhrasedAdvice shape.
 *
 * @param raw - Raw text from the Gemini response candidate
 */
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
    throw new Error("Unexpected Gemini response shape.");
  }

  const p = parsed as PhrasedAdvice;
  return { routine: p.routine, indoor: p.indoor, impact: p.impact };
}

/**
 * Makes a single generateContent call to the Gemini REST API wrapped in try/catch.
 * Returns a typed GeminiCallResult on all paths so callers handle errors cleanly.
 *
 * @param prompt - Full structured prompt text
 */
async function callGemini(prompt: string): Promise<GeminiCallResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { ok: false, error: "GEMINI_API_KEY environment variable is not set." };
  }

  const url = `${GEMINI_API_BASE}/${GEMINI_MODEL_ID}:generateContent?key=${apiKey}`;
  const body: GeminiRequestBody = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: GENERATION_TEMPERATURE,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      responseMimeType: "application/json",
    },
  };

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const data = (await response.json()) as GeminiResponse;
    if (!response.ok) {
      return { ok: false, error: data.error?.message ?? `Gemini HTTP ${response.status}` };
    }

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return { ok: false, error: "Gemini returned an empty response." };

    return { ok: true, advice: parseGeminiText(text) };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gemini request failed";
    return { ok: false, error: message };
  }
}

/**
 * Generates rule-based advice sentences without any AI involvement.
 * Used as the fallback when Gemini is unavailable or fails.
 *
 * @param persona    - Selected user persona
 * @param category   - Current NAQI category
 * @param indoorFact - Pre-computed indoor ventilation fact
 * @param impactFact - Pre-computed sustainable impact fact
 * @param windowStr  - Formatted outdoor window string
 */
function generateRuleBasedAdvice(
  persona: Persona,
  category: AQICategory,
  indoorFact: string,
  impactFact: string,
  windowStr: string,
): PhrasedAdvice {
  const personaLabel = PERSONA_LABELS[persona];
  const isHazardous = category === "Very Poor" || category === "Severe";

  const routine =
    `As a ${personaLabel}, the best time to go outdoors today is ${windowStr}. ` +
    (isHazardous
      ? "Wear an N95 mask and keep outdoor time to a minimum."
      : "Consider wearing a mask and limiting your time outside.");

  const indoor = `${indoorFact} Following this for ${personaLabel.toLowerCase()}s is especially important today.`;
  const impact = `${impactFact} Every greener trip contributes to cleaner air for the whole city.`;

  return { routine, indoor, impact };
}

/**
 * Generates phrased advice for all three pillars using Gemini.
 * Falls back to rule-based text if Gemini is unavailable, fails, or rate-limits.
 * Always sets isAiGenerated to reflect which path was taken.
 *
 * @param request    - Validated advice request (AQI data + persona + city)
 * @param indoorFact - Pre-computed indoor ventilation computedFact string
 * @param impactFact - Pre-computed sustainable impact computedFact string
 * @returns Phrased routine/indoor/impact strings and an `isAiGenerated` flag
 */
export async function generateAdvicePillars(
  request: AdviceRequest,
  indoorFact: string,
  impactFact: string,
): Promise<GeminiAdviceResult> {
  const windowStr = formatWindowForPrompt(request.bestOutdoorWindow);
  const prompt = buildPrompt(request, indoorFact, impactFact);
  const result = await callGemini(prompt);

  if (result.ok) {
    return { ...result.advice, isAiGenerated: true };
  }

  const fallback = generateRuleBasedAdvice(
    request.persona,
    request.category,
    indoorFact,
    impactFact,
    windowStr,
  );
  return { ...fallback, isAiGenerated: false };
}
