/**
 * Pure National Air Quality Index (NAQI) computation module.
 *
 * Implements the CPCB 2014 breakpoint table and sub-index interpolation
 * formula. This module contains no I/O — all functions are pure and
 * independently testable.
 *
 * Reference: Central Pollution Control Board, "National Air Quality Index",
 * November 2014.
 */

import type {
  AQICategory,
  AQICategoryInfo,
  AQIComputeResult,
  Pollutant,
  SubIndexMap,
} from "../types/aqi";
import { MAX_AQI_VALUE, MIN_POLLUTANTS_REQUIRED } from "./constants";

/** One breakpoint band in the CPCB concentration-to-AQI table. */
interface Breakpoint {
  concLow: number;
  concHigh: number;
  aqiLow: number;
  aqiHigh: number;
}

/** AQI category boundary entry mapping an integer range to category metadata. */
interface CategoryBoundary {
  min: number;
  max: number;
  category: AQICategory;
  color: string;
}

/**
 * CPCB 2014 breakpoint table for NAQI sub-index computation.
 *
 * Concentration ranges use continuous lower bounds (each band's concLow equals
 * the previous band's concHigh) rather than the printed integer offsets (+1).
 * This enables correct linear interpolation for real-valued sensor readings
 * such as 30.5 µg/m³ without leaving undefined gaps between bands.
 *
 * Units:
 *   - CO: mg/m³   (all other pollutants: µg/m³)
 *
 * ⚠ Severe upper bounds (the highest concHigh in each pollutant's list) are
 *   IMPLEMENTATION SENTINELS chosen to give the linear interpolation formula
 *   a finite range. CPCB's original 2014 notification leaves the Severe
 *   category open-ended with no published upper concentration limit. Any
 *   concentration exceeding a sentinel saturates to AQI 500.
 */
const CPCB_BREAKPOINTS: Record<Pollutant, Breakpoint[]> = {
  pm25: [
    { concLow: 0, concHigh: 30, aqiLow: 0, aqiHigh: 50 },
    { concLow: 30, concHigh: 60, aqiLow: 50, aqiHigh: 100 },
    { concLow: 60, concHigh: 90, aqiLow: 100, aqiHigh: 200 },
    { concLow: 90, concHigh: 120, aqiLow: 200, aqiHigh: 300 },
    { concLow: 120, concHigh: 250, aqiLow: 300, aqiHigh: 400 },
    // Severe sentinel: 380 µg/m³ — not from CPCB; see file-level note above
    { concLow: 250, concHigh: 380, aqiLow: 400, aqiHigh: 500 },
  ],
  pm10: [
    { concLow: 0, concHigh: 50, aqiLow: 0, aqiHigh: 50 },
    { concLow: 50, concHigh: 100, aqiLow: 50, aqiHigh: 100 },
    { concLow: 100, concHigh: 250, aqiLow: 100, aqiHigh: 200 },
    { concLow: 250, concHigh: 350, aqiLow: 200, aqiHigh: 300 },
    { concLow: 350, concHigh: 430, aqiLow: 300, aqiHigh: 400 },
    // Severe sentinel: 510 µg/m³ — not from CPCB; see file-level note above
    { concLow: 430, concHigh: 510, aqiLow: 400, aqiHigh: 500 },
  ],
  no2: [
    { concLow: 0, concHigh: 40, aqiLow: 0, aqiHigh: 50 },
    { concLow: 40, concHigh: 80, aqiLow: 50, aqiHigh: 100 },
    { concLow: 80, concHigh: 180, aqiLow: 100, aqiHigh: 200 },
    { concLow: 180, concHigh: 280, aqiLow: 200, aqiHigh: 300 },
    { concLow: 280, concHigh: 400, aqiLow: 300, aqiHigh: 400 },
    // Severe sentinel: 800 µg/m³ — not from CPCB; see file-level note above
    { concLow: 400, concHigh: 800, aqiLow: 400, aqiHigh: 500 },
  ],
  o3: [
    { concLow: 0, concHigh: 50, aqiLow: 0, aqiHigh: 50 },
    { concLow: 50, concHigh: 100, aqiLow: 50, aqiHigh: 100 },
    { concLow: 100, concHigh: 168, aqiLow: 100, aqiHigh: 200 },
    { concLow: 168, concHigh: 208, aqiLow: 200, aqiHigh: 300 },
    { concLow: 208, concHigh: 748, aqiLow: 300, aqiHigh: 400 },
    // Severe sentinel: 1000 µg/m³ — not from CPCB; see file-level note above
    { concLow: 748, concHigh: 1000, aqiLow: 400, aqiHigh: 500 },
  ],
  so2: [
    { concLow: 0, concHigh: 40, aqiLow: 0, aqiHigh: 50 },
    { concLow: 40, concHigh: 80, aqiLow: 50, aqiHigh: 100 },
    { concLow: 80, concHigh: 380, aqiLow: 100, aqiHigh: 200 },
    { concLow: 380, concHigh: 800, aqiLow: 200, aqiHigh: 300 },
    { concLow: 800, concHigh: 1600, aqiLow: 300, aqiHigh: 400 },
    // Severe sentinel: 2100 µg/m³ — not from CPCB; see file-level note above
    { concLow: 1600, concHigh: 2100, aqiLow: 400, aqiHigh: 500 },
  ],
  co: [
    { concLow: 0, concHigh: 1.0, aqiLow: 0, aqiHigh: 50 },
    { concLow: 1.0, concHigh: 2.0, aqiLow: 50, aqiHigh: 100 },
    { concLow: 2.0, concHigh: 10.0, aqiLow: 100, aqiHigh: 200 },
    { concLow: 10.0, concHigh: 17.0, aqiLow: 200, aqiHigh: 300 },
    { concLow: 17.0, concHigh: 34.0, aqiLow: 300, aqiHigh: 400 },
    // Severe sentinel: 50 mg/m³ — not from CPCB; see file-level note above
    { concLow: 34.0, concHigh: 50.0, aqiLow: 400, aqiHigh: 500 },
  ],
  nh3: [
    { concLow: 0, concHigh: 200, aqiLow: 0, aqiHigh: 50 },
    { concLow: 200, concHigh: 400, aqiLow: 50, aqiHigh: 100 },
    { concLow: 400, concHigh: 800, aqiLow: 100, aqiHigh: 200 },
    { concLow: 800, concHigh: 1200, aqiLow: 200, aqiHigh: 300 },
    { concLow: 1200, concHigh: 1800, aqiLow: 300, aqiHigh: 400 },
    // Severe sentinel: 2400 µg/m³ — not from CPCB; see file-level note above
    { concLow: 1800, concHigh: 2400, aqiLow: 400, aqiHigh: 500 },
  ],
};

/**
 * Official CPCB category boundaries and hex colors.
 * Colors sourced from CPCB's published AQI color palette.
 */
const AQI_CATEGORY_BOUNDARIES: CategoryBoundary[] = [
  { min: 0, max: 50, category: "Good", color: "#55a84f" },
  { min: 51, max: 100, category: "Satisfactory", color: "#a3c853" },
  { min: 101, max: 200, category: "Moderately Polluted", color: "#fff833" },
  { min: 201, max: 300, category: "Poor", color: "#f29c33" },
  { min: 301, max: 400, category: "Very Poor", color: "#e93f33" },
  { min: 401, max: 500, category: "Severe", color: "#af2d24" },
];

/**
 * Returns the first breakpoint band whose concHigh is ≥ the given concentration,
 * or `undefined` if the concentration exceeds all defined bands.
 *
 * @param breakpoints - Ordered list of breakpoint bands for one pollutant
 * @param concentration - Measured concentration value
 */
function findBreakpointBand(
  breakpoints: Breakpoint[],
  concentration: number,
): Breakpoint | undefined {
  return breakpoints.find((bp) => concentration <= bp.concHigh);
}

/**
 * Applies the CPCB linear interpolation formula to one pollutant concentration.
 *
 * Formula:
 *   subIndex = aqiLow + ((concentration - concLow) × (aqiHigh - aqiLow))
 *                       / (concHigh - concLow)
 *
 * @param pollutant - Pollutant identifier
 * @param concentration - Concentration in µg/m³ (mg/m³ for CO)
 * @returns Sub-index clamped to [0, 500], or `undefined` for negative inputs
 */
export function computeSubIndex(pollutant: Pollutant, concentration: number): number | undefined {
  if (concentration < 0) return undefined;

  const breakpoints = CPCB_BREAKPOINTS[pollutant];
  const band = findBreakpointBand(breakpoints, concentration);

  if (!band) {
    // Concentration exceeds every sentinel — saturate to MAX_AQI_VALUE
    return MAX_AQI_VALUE;
  }

  const { concLow, concHigh, aqiLow, aqiHigh } = band;
  if (concHigh === concLow) return aqiLow;

  const raw = aqiLow + ((concentration - concLow) * (aqiHigh - aqiLow)) / (concHigh - concLow);
  return Math.max(0, Math.min(MAX_AQI_VALUE, raw));
}

/**
 * Checks whether the pollutant set meets CPCB minimum validity requirements:
 * at least MIN_POLLUTANTS_REQUIRED pollutants present, one of which must be PM2.5 or PM10.
 *
 * @param pollutants - Array of available pollutant identifiers
 */
function hasRequiredPollutants(pollutants: Pollutant[]): boolean {
  if (pollutants.length < MIN_POLLUTANTS_REQUIRED) return false;
  return pollutants.includes("pm25") || pollutants.includes("pm10");
}

/**
 * Computes the overall National AQI as the maximum sub-index across all
 * available pollutants (CPCB rule: overall NAQI = worst individual sub-index).
 *
 * Validity guard: requires ≥ 3 pollutants, at least one of which is PM2.5
 * or PM10. Returns `{ ok: false, reason: "insufficient_data" }` otherwise.
 *
 * @param subIndices - Map of pollutant → computed sub-index
 * @returns `{ ok: true, aqi }` on success, or `{ ok: false, reason }` on failure
 */
export function computeOverallAQI(subIndices: SubIndexMap): AQIComputeResult {
  const pollutants = (Object.keys(subIndices) as Pollutant[]).filter(
    (p) => subIndices[p] !== undefined,
  );

  if (!hasRequiredPollutants(pollutants)) {
    return { ok: false, reason: "insufficient_data" };
  }

  const values = pollutants.map((p) => subIndices[p] as number);
  return { ok: true, aqi: Math.max(...values) };
}

/**
 * Returns the CPCB category name and official hex color for a given AQI value.
 * Values above 500 are clamped to Severe.
 *
 * @param aqi - Overall NAQI value
 * @returns `{ category, color }` from the official CPCB palette
 */
export function getAQICategory(aqi: number): AQICategoryInfo {
  const rounded = Math.round(aqi);
  const entry = AQI_CATEGORY_BOUNDARIES.find((c) => rounded >= c.min && rounded <= c.max);

  if (!entry) {
    const severe = AQI_CATEGORY_BOUNDARIES[AQI_CATEGORY_BOUNDARIES.length - 1];
    return { category: severe.category, color: severe.color };
  }

  return { category: entry.category, color: entry.color };
}
