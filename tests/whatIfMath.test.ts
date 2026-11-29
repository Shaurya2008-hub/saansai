/**
 * Unit tests for lib/whatIfMath.ts — What-If Simulator math.
 *
 * Explicitly verifies that simulateSmogSpike delegates to computeOverallAQI
 * and getAQICategory in lib/aqiMath.ts (never duplicating AQI computation),
 * clamps offsets cleanly, enforces CPCB validity guards, and computes
 * commute comparisons strictly from IMPACT_ASSUMPTIONS.
 */

import { describe, it, expect, vi } from "vitest";
import * as aqiMath from "../lib/aqiMath";
import { IMPACT_ASSUMPTIONS } from "../lib/impactMath";
import {
  compareCommuteScenarios,
  MAX_SPIKE_OFFSET,
  MIN_SPIKE_OFFSET,
  simulateSmogSpike,
} from "../lib/whatIfMath";
import type { SubIndexMap } from "../types/aqi";

const SAMPLE_SUB_INDICES: SubIndexMap = {
  pm25: 220,
  pm10: 165,
  no2: 117,
  o3: 8,
  so2: 59,
  co: 1,
};

describe("simulateSmogSpike — delegates to aqiMath.ts", () => {
  it("calls computeOverallAQI and getAQICategory from lib/aqiMath.ts", () => {
    const overallSpy = vi.spyOn(aqiMath, "computeOverallAQI");
    const categorySpy = vi.spyOn(aqiMath, "getAQICategory");

    const result = simulateSmogSpike(SAMPLE_SUB_INDICES, "Poor", 90);

    expect(overallSpy).toHaveBeenCalledTimes(1);
    expect(categorySpy).toHaveBeenCalledTimes(1);
    expect(result.ok).toBe(true);

    overallSpy.mockRestore();
    categorySpy.mockRestore();
  });

  it("returns unchanged AQI and categoryChanged=false at offset 0", () => {
    const result = simulateSmogSpike(SAMPLE_SUB_INDICES, "Poor", 0);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.aqi).toBe(220);
    expect(result.category).toBe("Poor");
    expect(result.categoryChanged).toBe(false);
  });

  it("detects category change when spike crosses CPCB boundary (Poor -> Very Poor)", () => {
    const result = simulateSmogSpike(SAMPLE_SUB_INDICES, "Poor", 90);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.aqi).toBe(310);
    expect(result.category).toBe("Very Poor");
    expect(result.categoryChanged).toBe(true);
  });

  it("clamps negative offsets to MIN_SPIKE_OFFSET and excessive offsets to MAX_SPIKE_OFFSET", () => {
    const negResult = simulateSmogSpike(SAMPLE_SUB_INDICES, "Poor", -50);
    expect(negResult.ok).toBe(true);
    if (negResult.ok) {
      expect(negResult.aqi).toBe(220 + MIN_SPIKE_OFFSET);
    }

    const overResult = simulateSmogSpike(SAMPLE_SUB_INDICES, "Poor", 999);
    expect(overResult.ok).toBe(true);
    if (overResult.ok) {
      expect(overResult.aqi).toBe(220 + MAX_SPIKE_OFFSET);
    }
  });

  it("caps simulated sub-indices and overall AQI at 500", () => {
    const extreme: SubIndexMap = { pm25: 420, pm10: 380, no2: 90 };
    const result = simulateSmogSpike(extreme, "Severe", 150);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.aqi).toBe(500);
    expect(result.subIndices.pm25).toBe(500);
    expect(result.category).toBe("Severe");
  });

  it("does not mutate the caller's live SubIndexMap", () => {
    const original: SubIndexMap = { ...SAMPLE_SUB_INDICES };
    simulateSmogSpike(original, "Poor", 100);
    expect(original).toEqual(SAMPLE_SUB_INDICES);
  });

  it("preserves CPCB insufficient_data guard when fewer than 3 pollutants exist", () => {
    const sparse: SubIndexMap = { pm25: 150, no2: 80 };
    const result = simulateSmogSpike(sparse, "Moderately Polluted", 60);
    expect(result).toEqual({ ok: false, reason: "insufficient_data" });
  });
});

describe("compareCommuteScenarios — uses IMPACT_ASSUMPTIONS", () => {
  it("car_daily baseline has zero savings and zero exposure drop", () => {
    const baseline = compareCommuteScenarios("car_daily");
    expect(baseline.carTripsPerWeek).toBe(5);
    expect(baseline.metroTripsPerWeek).toBe(0);
    expect(baseline.monthlyCo2SavedKg).toBe(0);
    expect(baseline.pm25ReductionPct).toBe(0);
    expect(baseline.weeklyCo2Kg).toBeGreaterThan(0);
  });

  it("metro_3x_week matches IMPACT_ASSUMPTIONS constants accurately", () => {
    const metro = compareCommuteScenarios("metro_3x_week");
    const roundTripKm = IMPACT_ASSUMPTIONS.TYPICAL_COMMUTE_KM * 2;
    const expectedWeeklySaved =
      (IMPACT_ASSUMPTIONS.CAR_CO2_KG_PER_KM - IMPACT_ASSUMPTIONS.METRO_CO2_KG_PER_KM) *
      roundTripKm *
      3;
    const expectedMonthlySaved = parseFloat((expectedWeeklySaved * 4).toFixed(2));

    expect(metro.metroTripsPerWeek).toBe(3);
    expect(metro.carTripsPerWeek).toBe(2);
    expect(metro.monthlyCo2SavedKg).toBe(expectedMonthlySaved);
    expect(metro.pm25ReductionPct).toBe(
      Math.round(IMPACT_ASSUMPTIONS.PM25_REDUCTION_METRO * 0.6 * 100),
    );
  });
});
