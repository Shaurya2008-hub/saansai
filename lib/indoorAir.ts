/**
 * Deterministic indoor ventilation recommendation engine.
 *
 * All logic is rule-based — no AI involvement. The output is used both as the
 * computedFact (shown verbatim) and as context injected into the Gemini prompt
 * so Gemini phrases it without inventing new information.
 */

import type { AQICategory } from "../types/aqi";
import type { OutdoorWindow, Persona } from "../types/advice";
import { formatOutdoorWindow } from "./bestOutdoorWindow";

/** Ventilation action levels, from least to most restrictive. */
export type VentilationAction =
  | "ventilate_freely"
  | "ventilate_morning_evening"
  | "ventilate_window_only"
  | "no_natural_ventilation"
  | "seal_completely";

/** Personas that require elevated caution. */
const SENSITIVE_PERSONAS: ReadonlySet<Persona> = new Set(["senior", "respiratory"]);

/** Human-readable base description for each ventilation action. */
const ACTION_DESCRIPTIONS: Record<VentilationAction, string> = {
  ventilate_freely: "Windows may be open freely throughout the day.",
  ventilate_morning_evening:
    "Ventilate during mornings and evenings; close windows at peak traffic hours.",
  ventilate_window_only:
    "Open windows only during the best outdoor window; keep them closed otherwise.",
  no_natural_ventilation: "Avoid natural ventilation. Use an air purifier if available.",
  seal_completely:
    "Seal all windows and doors. Use an air purifier. Avoid bringing in outdoor air.",
};

/** Default base action for each AQI category (general public). */
const BASE_ACTION: Record<AQICategory, VentilationAction> = {
  Good: "ventilate_freely",
  Satisfactory: "ventilate_morning_evening",
  "Moderately Polluted": "ventilate_window_only",
  Poor: "no_natural_ventilation",
  "Very Poor": "seal_completely",
  Severe: "seal_completely",
};

/**
 * Elevates the ventilation action for sensitive personas under Moderately Polluted air.
 *
 * @param base     - Base action for the AQI category
 * @param persona  - Selected user persona
 * @param category - Current NAQI category
 */
function resolveAction(
  base: VentilationAction,
  persona: Persona,
  category: AQICategory,
): VentilationAction {
  if (
    base === "ventilate_window_only" &&
    SENSITIVE_PERSONAS.has(persona) &&
    category === "Moderately Polluted"
  ) {
    return "no_natural_ventilation";
  }
  return base;
}

/**
 * Builds a persona-specific note appended to the base ventilation description.
 *
 * @param persona - Selected user persona
 * @param action  - Resolved ventilation action
 */
function buildPersonaNote(persona: Persona, action: VentilationAction): string {
  if (action === "seal_completely") {
    if (persona === "senior") return "Keep rescue medication nearby and avoid exertion.";
    if (persona === "respiratory") return "Keep inhaler accessible; avoid any outdoor exposure.";
    if (persona === "parent") return "Keep children indoors; minimise pet doors and drafts.";
    return "Work from home today if at all possible.";
  }
  if (action === "no_natural_ventilation") {
    return SENSITIVE_PERSONAS.has(persona)
      ? "Given your health profile, avoid opening windows even during the outdoor window."
      : "Use a HEPA purifier if available; avoid opening windows until the outdoor window.";
  }
  if (action === "ventilate_window_only") {
    return persona === "parent"
      ? "Children may go outdoors briefly during the window; keep masks on."
      : "Return indoors promptly after the outdoor window.";
  }
  return "";
}

/** Result of the indoor air computation. */
export interface IndoorAirResult {
  action: VentilationAction;
  /** Full deterministic sentence ready for display as the computedFact. */
  computedFact: string;
}

/**
 * Computes a deterministic indoor ventilation recommendation from AQI category
 * and persona. No AI is involved — all logic is rule-based.
 *
 * @param category   - Current NAQI category
 * @param persona    - Selected user persona
 * @param bestWindow - Best outdoor window (anchors "open during window" advice)
 * @returns Ventilation action level and deterministic guidance sentence
 */
export function computeIndoorAir(
  category: AQICategory,
  persona: Persona,
  bestWindow: OutdoorWindow,
): IndoorAirResult {
  const base = BASE_ACTION[category];
  const action = resolveAction(base, persona, category);
  const baseDesc = ACTION_DESCRIPTIONS[action];
  const personaNote = buildPersonaNote(persona, action);
  const windowStr = formatOutdoorWindow(bestWindow);

  const windowClause =
    action === "ventilate_window_only" ? ` Best window today: ${windowStr}.` : "";

  const noteClause = personaNote ? ` ${personaNote}` : "";
  const computedFact = `${baseDesc}${windowClause}${noteClause}`;

  return { action, computedFact };
}
