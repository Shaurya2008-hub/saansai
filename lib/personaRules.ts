/**
 * Deterministic per-persona rules and grammatical display labels.
 *
 * Ensures every persona — especially Senior Citizen vs Asthma / Respiratory —
 * receives distinct thresholds, distinct routine guidance, distinct indoor
 * advice, and persona-relevant Sustainable Impact facts.
 */

import type { AQICategory } from "../types/aqi";
import type { Persona } from "../types/advice";

/** Ordered AQI severity rank used for threshold comparisons. */
export const CATEGORY_SEVERITY: Record<AQICategory, number> = {
  Good: 0,
  Satisfactory: 1,
  "Moderately Polluted": 2,
  Poor: 3,
  "Very Poor": 4,
  Severe: 5,
};

/** Thresholds and deterministic advice templates for a single persona. */
export interface PersonaRule {
  /** Grammatical singular phrase, e.g. "working commuter". */
  singularLabel: string;
  /** Grammatical plural noun phrase, e.g. "working commuters". */
  pluralLabel: string;
  /** Phrase suitable after "for", e.g. "for someone with asthma or respiratory sensitivity". */
  forPhrase: string;
  /** AQI threshold above which outdoor exertion should be avoided. */
  exertionLimitAqi: number;
  /** AQI threshold above which an N95-type mask (vs surgical) is required. */
  n95ThresholdAqi: number;
  /** Maximum recommended continuous outdoor stay (minutes) above exertion limit. */
  maxOutdoorMinutes: number;
  /** Deterministic routine guidance clause appended to the outdoor window fact. */
  routineActionNote: string;
  /** Strict mask guidance when AQI exceeds MASK_REQUIRED_AQI_THRESHOLD. */
  maskGuidanceAboveLimit: string;
  /** Whether this persona focuses on commute switching vs exposure/errand protection. */
  impactFocus: "commute" | "carpool_school" | "exposure_indoor" | "errand_consolidation";
  /** Priority indoor precaution note. */
  indoorPriorityNote: string;
}

/**
 * Typed rule configuration for every supported persona.
 * Each persona has distinct thresholds and distinct guidance wording.
 */
export const PERSONA_RULES: Record<Persona, PersonaRule> = {
  respiratory: {
    singularLabel: "person with asthma or respiratory sensitivity",
    pluralLabel: "people with asthma or respiratory sensitivity",
    forPhrase: "for someone with asthma or respiratory sensitivity",
    exertionLimitAqi: 100,
    n95ThresholdAqi: 101,
    maxOutdoorMinutes: 15,
    routineActionNote:
      "Avoid outdoor exertion above Moderate (AQI > 100) and keep your prescribed reliever inhaler accessible.",
    maskGuidanceAboveLimit: "Wear a tight-fitting N95-type mask for any brief outdoor trip.",
    impactFocus: "exposure_indoor",
    indoorPriorityNote:
      "Prioritise running a HEPA air purifier continuously and keep reliever medication within reach.",
  },
  senior: {
    singularLabel: "senior citizen",
    pluralLabel: "senior citizens",
    forPhrase: "for a senior citizen",
    exertionLimitAqi: 100,
    n95ThresholdAqi: 201,
    maxOutdoorMinutes: 20,
    routineActionNote:
      "Skip long walks or outdoor exertion above Moderate (AQI > 100); keep outdoor stays brief with seated rest and family check-ins.",
    maskGuidanceAboveLimit: "Wear an N95 mask outdoors and rest promptly if you feel fatigued.",
    impactFocus: "errand_consolidation",
    indoorPriorityNote:
      "Rest indoors away from traffic-facing windows and schedule a daily check-in with family or caregivers.",
  },
  parent: {
    singularLabel: "parent with young kids",
    pluralLabel: "parents with young kids",
    forPhrase: "for a parent with young kids",
    exertionLimitAqi: 150,
    n95ThresholdAqi: 201,
    maxOutdoorMinutes: 30,
    routineActionNote:
      "Limit outdoor play and minimise school-run roadside exposure; keep outdoor time under 30 minutes.",
    maskGuidanceAboveLimit: "Use properly fitted child-sized masks (KN95/KF94) during school runs.",
    impactFocus: "carpool_school",
    indoorPriorityNote:
      "Keep children's play indoors away from open doors and close windows during morning/evening school-run traffic.",
  },
  commuter: {
    singularLabel: "working commuter",
    pluralLabel: "working commuters",
    forPhrase: "for a working commuter",
    exertionLimitAqi: 200,
    n95ThresholdAqi: 201,
    maxOutdoorMinutes: 45,
    routineActionNote:
      "Combine errands with your commute and time walking segments inside the best outdoor window.",
    maskGuidanceAboveLimit: "Wear an N95 mask along main roads and transit corridors.",
    impactFocus: "commute",
    indoorPriorityNote:
      "Work from home when AQI is Very Poor or Severe and keep office/home windows shut during peak traffic.",
  },
} as const;
