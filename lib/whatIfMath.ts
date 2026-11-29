/**
 * Pure deterministic math for the SaansAI What-If Simulator.
 *
 * Reuses computeOverallAQI and getAQICategory from lib/aqiMath.ts for all
 * simulated AQI computations and IMPACT_ASSUMPTIONS from lib/impactMath.ts
 * for commute scenario comparisons — never duplicates AQI logic or invents numbers.
 */

import type { AQICategory, AQICategoryInfo, SubIndexMap } from "../types/aqi";
import { computeOverallAQI, getAQICategory } from "./aqiMath";
import { MAX_AQI_VALUE } from "./constants";
import { IMPACT_ASSUMPTIONS } from "./impactMath";

/** Minimum smog spike offset allowed on the simulator slider. */
export const MIN_SPIKE_OFFSET = 0;

/** Maximum smog spike offset allowed on the simulator slider. */
export const MAX_SPIKE_OFFSET = 150;

/** Commute comparison constants (days per workweek and weeks per month). */
const WORK_DAYS_PER_WEEK = 5;
const METRO_DAYS_PER_WEEK = 3;
const WEEKS_PER_MONTH = 4;
const ROUND_TRIP_MULTIPLIER = 2;
const PERCENT_MULTIPLIER = 100;

/** Commute scenario options supported by the simulator toggle. */
export type CommuteScenario = "car_daily" | "metro_3x_week";

/** Result of simulating a particulate smog spike through aqiMath.ts. */
export type SmogSimulationResult =
  | {
      ok: true;
      aqi: number;
      category: AQICategory;
      color: string;
      subIndices: SubIndexMap;
      categoryChanged: boolean;
    }
  | {
      ok: false;
      reason: "insufficient_data";
    };

/** Computed emissions and exposure metrics for one commute scenario. */
export interface CommuteComparisonResult {
  scenario: CommuteScenario;
  weeklyCo2Kg: number;
  monthlyCo2SavedKg: number;
  pm25ReductionPct: number;
  metroTripsPerWeek: number;
  carTripsPerWeek: number;
}

/**
 * Clamps a numeric value to [min, max].
 *
 * @param value - Input value
 * @param min   - Lower bound
 * @param max   - Upper bound
 */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Shifts available particulate sub-indices (PM2.5 and PM10) by a clamped
 * smog spike offset, preserving other gaseous pollutant sub-indices.
 *
 * @param baseSubIndices - Live sub-index map from /api/aqi
 * @param spikeOffset    - Simulated AQI increase (clamped to [0, 150])
 */
function applyParticulateSpike(baseSubIndices: SubIndexMap, spikeOffset: number): SubIndexMap {
  const safeOffset = clamp(Math.round(spikeOffset), MIN_SPIKE_OFFSET, MAX_SPIKE_OFFSET);
  const next: SubIndexMap = { ...baseSubIndices };

  if (next.pm25 !== undefined) {
    next.pm25 = clamp(next.pm25 + safeOffset, 0, MAX_AQI_VALUE);
  }
  if (next.pm10 !== undefined) {
    next.pm10 = clamp(next.pm10 + safeOffset, 0, MAX_AQI_VALUE);
  }
  return next;
}

/**
 * Simulates a particulate smog spike (+0 to +150 AQI offset) using the exact
 * same computeOverallAQI and getAQICategory functions from lib/aqiMath.ts.
 *
 * @param baseSubIndices - Live sub-index map from current station readings
 * @param liveCategory   - Current live CPCB category name (to detect category shifts)
 * @param spikeOffset    - Simulated spike offset in AQI points [0, 150]
 * @returns Simulated AQI, category, color, shifted subIndices, and categoryChanged flag
 */
export function simulateSmogSpike(
  baseSubIndices: SubIndexMap,
  liveCategory: AQICategory,
  spikeOffset: number,
): SmogSimulationResult {
  const simulatedSubIndices = applyParticulateSpike(baseSubIndices, spikeOffset);
  const overall = computeOverallAQI(simulatedSubIndices);

  if (!overall.ok) {
    return { ok: false, reason: "insufficient_data" };
  }

  const simulatedAqi = Math.round(overall.aqi);
  const categoryInfo: AQICategoryInfo = getAQICategory(simulatedAqi);

  return {
    ok: true,
    aqi: simulatedAqi,
    category: categoryInfo.category,
    color: categoryInfo.color,
    subIndices: simulatedSubIndices,
    categoryChanged: categoryInfo.category !== liveCategory,
  };
}

/**
 * Computes weekly CO₂ emissions, monthly CO₂ savings vs daily car commuting,
 * and PM2.5 exposure reduction for a commute scenario using IMPACT_ASSUMPTIONS.
 *
 * @param scenario - Selected commute mode ("car_daily" or "metro_3x_week")
 * @returns Weekly/monthly CO₂ footprint, CO₂ savings, and PM2.5 reduction percentage
 */
export function compareCommuteScenarios(scenario: CommuteScenario): CommuteComparisonResult {
  const roundTripKm = IMPACT_ASSUMPTIONS.TYPICAL_COMMUTE_KM * ROUND_TRIP_MULTIPLIER;
  const carPerTripKg = IMPACT_ASSUMPTIONS.CAR_CO2_KG_PER_KM * roundTripKm;
  const metroPerTripKg = IMPACT_ASSUMPTIONS.METRO_CO2_KG_PER_KM * roundTripKm;

  const metroTrips = scenario === "metro_3x_week" ? METRO_DAYS_PER_WEEK : 0;
  const carTrips = WORK_DAYS_PER_WEEK - metroTrips;

  const weeklyCo2Kg = parseFloat(
    (carTrips * carPerTripKg + metroTrips * metroPerTripKg).toFixed(2),
  );
  const baselineWeeklyCo2Kg = WORK_DAYS_PER_WEEK * carPerTripKg;
  const monthlyCo2SavedKg = parseFloat(
    ((baselineWeeklyCo2Kg - weeklyCo2Kg) * WEEKS_PER_MONTH).toFixed(2),
  );
  const pm25ReductionPct =
    scenario === "metro_3x_week"
      ? Math.round(
          IMPACT_ASSUMPTIONS.PM25_REDUCTION_METRO *
            (METRO_DAYS_PER_WEEK / WORK_DAYS_PER_WEEK) *
            PERCENT_MULTIPLIER,
        )
      : 0;

  return {
    scenario,
    weeklyCo2Kg,
    monthlyCo2SavedKg,
    pm25ReductionPct,
    metroTripsPerWeek: metroTrips,
    carTripsPerWeek: carTrips,
  };
}
