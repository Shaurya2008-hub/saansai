/**
 * Deterministic sustainable-impact estimator for the SaansAI advice engine.
 *
 * All numbers come from named constants in IMPACT_ASSUMPTIONS — never from AI.
 * Sources are noted inline for each constant.
 */

import type { AQICategory } from "../types/aqi";
import type { Persona } from "../types/advice";

/**
 * Fixed assumption constants for impact computation.
 * Update these values (not the formulas) when emission factors are revised.
 */
export const IMPACT_ASSUMPTIONS = {
  /**
   * Average CO₂ emission factor for a petrol car in India (kg/km).
   * Source: IPCC AR6 (2023), Indian fleet average.
   */
  CAR_CO2_KG_PER_KM: 0.21,

  /**
   * CO₂ emission factor for Indian metro rail (kg/km per passenger).
   * Source: MoEFCC 2023 grid emission factor × traction energy per km.
   */
  METRO_CO2_KG_PER_KM: 0.027,

  /**
   * Estimated PM2.5 personal exposure reduction from carpooling (halving vehicle count).
   * Source: TERI Urban Mobility Study 2022, aggregate roadside concentration model.
   */
  PM25_REDUCTION_CARPOOL: 0.28,

  /**
   * Estimated PM2.5 personal exposure reduction from switching to metro/bus.
   * Source: TERI Urban Mobility Study 2022.
   */
  PM25_REDUCTION_METRO: 0.34,

  /** N95 mask filtration efficiency (NIOSH-tested, 0.3 µm particles). */
  MASK_N95_EFF: 0.95,

  /** Surgical mask filtration efficiency (approximate WHO estimate). */
  MASK_SURGICAL_EFF: 0.65,

  /**
   * Default one-way commute distance in km.
   * Source: TERI 2022 average urban commute, top-10 Indian cities.
   */
  TYPICAL_COMMUTE_KM: 15,
} as const;

/** Round-trip multiplier applied to one-way commute distance. */
const ROUND_TRIP_MULTIPLIER = 2;

/** Carpooling with 1 co-rider halves per-person vehicle emissions. */
const CARPOOL_OCCUPANCY_SHARE = 0.5;

/** Scalar converting fractional ratios (e.g. 0.34) to whole percentages (34). */
const PERCENT_MULTIPLIER = 100;

/** Type of transport mode suggestion. */
export type Suggestion = "metro" | "carpool";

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

/**
 * Chooses a transport mode suggestion based on AQI severity and persona.
 *
 * @param category - Current NAQI category
 * @param persona  - Selected user persona
 */
function pickSuggestion(category: AQICategory, persona: Persona): Suggestion {
  if (category === "Very Poor" || category === "Severe") return "metro";
  if (category === "Poor") return "metro";
  if (persona === "commuter" || persona === "parent") return "carpool";
  return "metro";
}

/**
 * Chooses a mask type appropriate for the current AQI category.
 *
 * @param category - Current NAQI category
 */
function pickMask(category: AQICategory): MaskType {
  if (category === "Good" || category === "Satisfactory") return null;
  if (category === "Very Poor" || category === "Severe") return "N95";
  return "surgical";
}

/**
 * Computes CO₂ savings and PM2.5 reduction for a suggestion.
 * Values are based on a round-trip of TYPICAL_COMMUTE_KM.
 *
 * @param suggestion - The chosen transport mode
 */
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
  const saved = IMPACT_ASSUMPTIONS.CAR_CO2_KG_PER_KM * roundTripKm * CARPOOL_OCCUPANCY_SHARE;
  return {
    co2SavedKg: parseFloat(saved.toFixed(2)),
    pm25ReductionPct: Math.round(IMPACT_ASSUMPTIONS.PM25_REDUCTION_CARPOOL * PERCENT_MULTIPLIER),
  };
}

/**
 * Builds the human-readable computed fact string from impact metrics.
 *
 * @param suggestion       - Chosen mode
 * @param co2SavedKg       - CO₂ saved per round trip (kg)
 * @param pm25ReductionPct - PM2.5 exposure reduction (%)
 * @param maskType         - Recommended mask type, or null
 */
function buildFactString(
  suggestion: Suggestion,
  co2SavedKg: number,
  pm25ReductionPct: number,
  maskType: MaskType,
): string {
  const mode = suggestion === "metro" ? "metro / public transit" : "carpooling";
  const n95Pct = Math.round(IMPACT_ASSUMPTIONS.MASK_N95_EFF * PERCENT_MULTIPLIER);
  const surgicalPct = Math.round(IMPACT_ASSUMPTIONS.MASK_SURGICAL_EFF * PERCENT_MULTIPLIER);
  const maskStr =
    maskType === "N95"
      ? ` Wear an N95 mask outdoors (${n95Pct}% filtration).`
      : maskType === "surgical"
        ? ` A surgical mask reduces outdoor exposure by ~${surgicalPct}%.`
        : "";
  return (
    `Switching to ${mode} saves ~${co2SavedKg} kg CO₂ and reduces PM2.5 exposure ` +
    `by ~${pm25ReductionPct}% per round trip (${IMPACT_ASSUMPTIONS.TYPICAL_COMMUTE_KM} km assumed).${maskStr}`
  );
}

/**
 * Computes a deterministic sustainable-impact estimate for the given context.
 * All numbers are derived from IMPACT_ASSUMPTIONS constants — never AI-generated.
 *
 * @param category - Current NAQI category
 * @param persona  - Selected user persona
 * @returns Computed transport suggestion, CO₂ saved, PM2.5 reduction, mask type, and fact text
 */
export function computeImpact(category: AQICategory, persona: Persona): ImpactResult {
  const suggestion = pickSuggestion(category, persona);
  const maskType = pickMask(category);
  const { co2SavedKg, pm25ReductionPct } = computeMetrics(suggestion);
  const computedFact = buildFactString(suggestion, co2SavedKg, pm25ReductionPct, maskType);
  return { suggestion, co2SavedKg, pm25ReductionPct, maskType, computedFact };
}
