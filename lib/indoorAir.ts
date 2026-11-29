/**
 * Deterministic indoor ventilation recommendation engine.
 *
 * All logic is rule-based — no AI involvement. Uses PERSONA_RULES so every
 * persona (Senior Citizen, Asthma/Respiratory, Parent, Working Commuter)
 * gets distinct, persona-specific ventilation guidance and computed facts.
 */

import type { AQICategory } from "../types/aqi";
import type { OutdoorWindow, Persona } from "../types/advice";
import { formatOutdoorWindow } from "./bestOutdoorWindow";
import { PERSONA_RULES } from "./personaRules";

/** Ventilation action levels, from least to most restrictive. */
export type VentilationAction =
  | "ventilate_freely"
  | "ventilate_morning_evening"
  | "ventilate_window_only"
  | "no_natural_ventilation"
  | "seal_completely";

/** Personas that elevate Moderately Polluted ventilation to no_natural_ventilation. */
const SENSITIVE_PERSONAS: ReadonlySet<Persona> = new Set(["senior", "respiratory"]);

/** Human-readable base description for each ventilation action. */
const ACTION_DESCRIPTIONS: Record<VentilationAction, string> = {
  ventilate_freely: "Windows may be open freely throughout the day.",
  ventilate_morning_evening:
    "Ventilate during mornings and evenings; close windows at peak traffic hours.",
  ventilate_window_only:
    "Open windows only during the best outdoor window; keep them closed otherwise.",
  no_natural_ventilation:
    "Avoid natural ventilation. Keep windows shut and run indoor air filtration.",
  seal_completely:
    "Seal all windows and doors. Use an air purifier and avoid bringing in outdoor air.",
};

/** Default base action for each AQI category. */
const BASE_ACTION: Record<AQICategory, VentilationAction> = {
  Good: "ventilate_freely",
  Satisfactory: "ventilate_morning_evening",
  "Moderately Polluted": "ventilate_window_only",
  Poor: "no_natural_ventilation",
  "Very Poor": "seal_completely",
  Severe: "seal_completely",
};

/** Elevates the ventilation action for sensitive personas under Moderately Polluted air. */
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

/** Builds a persona-distinct indoor note from PERSONA_RULES and ventilation action. */
function buildPersonaNote(persona: Persona, action: VentilationAction): string {
  const rule = PERSONA_RULES[persona];
  if (action === "seal_completely") {
    return rule.indoorPriorityNote;
  }
  if (action === "no_natural_ventilation") {
    return `${rule.indoorPriorityNote} Avoid opening windows even briefly.`;
  }
  if (action === "ventilate_window_only") {
    return persona === "parent"
      ? "Children should stay indoors outside the best window and avoid roadside rooms."
      : `Limit cross-ventilation to ${rule.maxOutdoorMinutes} minutes inside the best window.`;
  }
  return persona === "respiratory"
    ? "Keep your prescribed reliever inhaler handy even on cleaner days."
    : "";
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
    action === "ventilate_window_only"
      ? bestWindow.dayLabel === "tomorrow"
        ? ` No future window remains today — next window: ${windowStr}.`
        : ` Best window: ${windowStr}.`
      : "";

  const noteClause = personaNote ? ` ${personaNote}` : "";
  const computedFact = `${baseDesc}${windowClause}${noteClause}`;

  return { action, computedFact };
}
