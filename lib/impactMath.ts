/**
 * Deterministic sustainable-impact estimator for the SaansAI advice engine.
 *
 * All numbers come from named constants in IMPACT_ASSUMPTIONS — never from AI.
 * Recommendations adapt to persona focus: commuters receive transit/carpool
 * guidance; seniors and asthma/respiratory users receive indoor-protection,
 * filtration, and errand-consolidation guidance paired with computed CO₂ facts.
 */

import type { AQICategory } from "../types/aqi";
import type { Persona } from "../types/advice";
import { PERSONA_RULES } from "./personaRules";

/**
 * Fixed assumption constants for impact computation.
 * Update these values (not the formulas) when emission factors are revised.
 */
export const IMPACT_ASSUMPTIONS = {
  /** Average CO₂ emission factor for a petrol car in India (kg/km). Source: IPCC AR6 (2023). */
  CAR_CO2_KG_PER_KM: 0.21,
  /** CO₂ emission factor for Indian metro rail (kg/km per passenger). Source: MoEFCC 2023. */
  METRO_CO2_KG_PER_KM: 0.027,
  /** Estimated PM2.5 personal exposure reduction from carpooling. Source: TERI 2022. */
  PM25_REDUCTION_CARPOOL: 0.28,
  /** Estimated PM2.5 personal exposure reduction from switching to metro/bus. Source: TERI 2022. */
  PM25_REDUCTION_METRO: 0.34,
  /** N95 mask filtration efficiency (NIOSH-tested, 0.3 µm particles). */
  MASK_N95_EFF: 0.95,
  /** Surgical mask filtration efficiency (approximate WHO estimate). */
  MASK_SURGICAL_EFF: 0.65,
  /** Default one-way trip distance in km. Source: TERI 2022 urban India average. */
  TYPICAL_COMMUTE_KM: 15,
} as const;

const ROUND_TRIP_MULTIPLIER = 2;
const CARPOOL_OCCUPANCY_SHARE = 0.5;
const PERCENT_MULTIPLIER = 100;

/** Type of transport or exposure-reduction action suggested. */
export type Suggestion = "metro" | "carpool" | "stay_indoors" | "consolidate_errands";

/** Mask type for outdoor protection advice. */
export type MaskType = "N95" | "surgical" | null;

/** Fully computed impact estimate ready for display and Gemini context injection. */
export interface ImpactResult {
  suggestion: Suggestion;
  co2SavedKg: number;
  pm25ReductionPct: number;
  maskType: MaskType;
  /** Deterministic human-readable string; shown verbatim as the computedFact. */
  computedFact: string;
}

/** Selects a persona-appropriate sustainable or protective action. */
function pickSuggestion(category: AQICategory, persona: Persona): Suggestion {
  const focus = PERSONA_RULES[persona].impactFocus;
  if (focus === "exposure_indoor") return "stay_indoors";
  if (focus === "errand_consolidation") return "consolidate_errands";
  if (focus === "carpool_school") {
    return category === "Very Poor" || category === "Severe" ? "metro" : "carpool";
  }
  if (category === "Poor" || category === "Very Poor" || category === "Severe") return "metro";
  return "carpool";
}

/** Chooses a mask type from AQI category and persona N95 threshold. */
function pickMask(category: AQICategory, persona: Persona): MaskType {
  if (category === "Good" || category === "Satisfactory") return null;
  if (category === "Very Poor" || category === "Severe") return "N95";
  if (persona === "respiratory") return "N95";
  return category === "Poor" && persona === "senior" ? "N95" : "surgical";
}

/** Computes CO₂ savings and personal exposure reduction from IMPACT_ASSUMPTIONS. */
function computeMetrics(suggestion: Suggestion): { co2SavedKg: number; pm25ReductionPct: number } {
  const roundTripKm = IMPACT_ASSUMPTIONS.TYPICAL_COMMUTE_KM * ROUND_TRIP_MULTIPLIER;

  if (suggestion === "metro") {
    const saved =
      (IMPACT_ASSUMPTIONS.CAR_CO2_KG_PER_KM - IMPACT_ASSUMPTIONS.METRO_CO2_KG_PER_KM) * roundTripKm;
    return {
      co2SavedKg: parseFloat(saved.toFixed(2)),
      pm25ReductionPct: Math.round(IMPACT_ASSUMPTIONS.PM25_REDUCTION_METRO * PERCENT_MULTIPLIER),
    };
  }
  if (suggestion === "carpool") {
    const saved = IMPACT_ASSUMPTIONS.CAR_CO2_KG_PER_KM * roundTripKm * CARPOOL_OCCUPANCY_SHARE;
    return {
      co2SavedKg: parseFloat(saved.toFixed(2)),
      pm25ReductionPct: Math.round(IMPACT_ASSUMPTIONS.PM25_REDUCTION_CARPOOL * PERCENT_MULTIPLIER),
    };
  }
  // Skipping one 15 km round-trip car errand avoids full tailpipe emissions for that trip;
  // N95/HEPA protection reduces inhaled PM2.5 by up to MASK_N95_EFF (95%) or PM25_REDUCTION_METRO.
  const avoidedCarCo2 = IMPACT_ASSUMPTIONS.CAR_CO2_KG_PER_KM * roundTripKm;
  const exposurePct =
    suggestion === "stay_indoors"
      ? Math.round(IMPACT_ASSUMPTIONS.MASK_N95_EFF * PERCENT_MULTIPLIER)
      : Math.round(IMPACT_ASSUMPTIONS.PM25_REDUCTION_METRO * PERCENT_MULTIPLIER);
  return {
    co2SavedKg: parseFloat(avoidedCarCo2.toFixed(2)),
    pm25ReductionPct: exposurePct,
  };
}

/** Builds a persona-relevant computedFact sentence using computed metrics only. */
function buildFactString(
  suggestion: Suggestion,
  co2SavedKg: number,
  pm25ReductionPct: number,
  maskType: MaskType,
): string {
  const n95Pct = Math.round(IMPACT_ASSUMPTIONS.MASK_N95_EFF * PERCENT_MULTIPLIER);
  const surgicalPct = Math.round(IMPACT_ASSUMPTIONS.MASK_SURGICAL_EFF * PERCENT_MULTIPLIER);
  const maskClause =
    maskType === "N95"
      ? ` Wear an N95 mask when stepping out (${n95Pct}% filtration).`
      : maskType === "surgical"
        ? ` A well-fitted mask cuts outdoor particle intake (~${surgicalPct}% surgical filtration).`
        : "";

  if (suggestion === "stay_indoors") {
    return (
      `Indoor protection & HEPA/N95 filtration reduces PM2.5 inhalation by up to ${pm25ReductionPct}%, ` +
      `and avoiding one ${IMPACT_ASSUMPTIONS.TYPICAL_COMMUTE_KM} km round-trip car errand saves ~${co2SavedKg} kg CO₂.${maskClause}`
    );
  }
  if (suggestion === "consolidate_errands") {
    return (
      `Combining weekly errands or choosing home delivery skips a ${IMPACT_ASSUMPTIONS.TYPICAL_COMMUTE_KM} km car round trip ` +
      `(~${co2SavedKg} kg CO₂ saved) and cuts roadside PM2.5 exposure by ~${pm25ReductionPct}%.${maskClause}`
    );
  }
  const modeLabel = suggestion === "metro" ? "metro / public transit" : "shared carpooling";
  return (
    `Switching to ${modeLabel} saves ~${co2SavedKg} kg CO₂ and reduces PM2.5 exposure ` +
    `by ~${pm25ReductionPct}% per round trip (${IMPACT_ASSUMPTIONS.TYPICAL_COMMUTE_KM} km assumed).${maskClause}`
  );
}

/**
 * Computes a deterministic sustainable-impact estimate for the given context.
 * All numbers are derived from IMPACT_ASSUMPTIONS constants — never AI-generated.
 *
 * @param category - Current NAQI category
 * @param persona  - Selected user persona
 * @returns Persona-tailored action, CO₂ saved, PM2.5 reduction, mask type, and fact text
 */
export function computeImpact(category: AQICategory, persona: Persona): ImpactResult {
  const suggestion = pickSuggestion(category, persona);
  const maskType = pickMask(category, persona);
  const { co2SavedKg, pm25ReductionPct } = computeMetrics(suggestion);
  const computedFact = buildFactString(suggestion, co2SavedKg, pm25ReductionPct, maskType);
  return { suggestion, co2SavedKg, pm25ReductionPct, maskType, computedFact };
}
