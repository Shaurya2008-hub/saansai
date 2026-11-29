/**
 * Unit tests for lib/impactMath.ts — deterministic impact estimate computation.
 * Verifies that all numbers are derived from IMPACT_ASSUMPTIONS constants,
 * never from AI, and that the logic is correct for all persona × category combos.
 */

import { describe, it, expect } from "vitest";
import { computeImpact, IMPACT_ASSUMPTIONS } from "../lib/impactMath";

describe("computeImpact — suggestion selection", () => {
  it("commuter in Very Poor gets metro suggestion", () => {
    const result = computeImpact("Very Poor", "commuter");
    expect(result.suggestion).toBe("metro");
  });

  it("parent in Severe gets metro suggestion", () => {
    const result = computeImpact("Severe", "parent");
    expect(result.suggestion).toBe("metro");
  });

  it("commuter in Moderately Polluted gets carpool suggestion", () => {
    const result = computeImpact("Moderately Polluted", "commuter");
    expect(result.suggestion).toBe("carpool");
  });

  it("parent in Satisfactory gets carpool suggestion", () => {
    const result = computeImpact("Satisfactory", "parent");
    expect(result.suggestion).toBe("carpool");
  });

  it("senior in Good gets metro suggestion (sensitive persona default)", () => {
    const result = computeImpact("Good", "senior");
    expect(result.suggestion).toBe("metro");
  });

  it("respiratory in Poor gets metro suggestion", () => {
    const result = computeImpact("Poor", "respiratory");
    expect(result.suggestion).toBe("metro");
  });
});

describe("computeImpact — mask selection", () => {
  it("Good AQI → no mask", () => {
    expect(computeImpact("Good", "commuter").maskType).toBeNull();
  });

  it("Satisfactory AQI → no mask", () => {
    expect(computeImpact("Satisfactory", "commuter").maskType).toBeNull();
  });

  it("Moderately Polluted → surgical mask", () => {
    expect(computeImpact("Moderately Polluted", "commuter").maskType).toBe("surgical");
  });

  it("Poor → surgical mask", () => {
    expect(computeImpact("Poor", "commuter").maskType).toBe("surgical");
  });

  it("Very Poor → N95 mask", () => {
    expect(computeImpact("Very Poor", "commuter").maskType).toBe("N95");
  });

  it("Severe → N95 mask", () => {
    expect(computeImpact("Severe", "parent").maskType).toBe("N95");
  });
});

describe("computeImpact — metric correctness from named constants", () => {
  it("metro CO₂ saving matches formula: (car - metro) × km × 2", () => {
    const result = computeImpact("Very Poor", "commuter");
    const expected = parseFloat(
      (
        (IMPACT_ASSUMPTIONS.CAR_CO2_KG_PER_KM - IMPACT_ASSUMPTIONS.METRO_CO2_KG_PER_KM) *
        IMPACT_ASSUMPTIONS.TYPICAL_COMMUTE_KM *
        2
      ).toFixed(2),
    );
    expect(result.co2SavedKg).toBe(expected);
  });

  it("carpool CO₂ saving matches formula: car × km × 2 × 0.5", () => {
    const result = computeImpact("Moderately Polluted", "commuter");
    const expected = parseFloat(
      (
        IMPACT_ASSUMPTIONS.CAR_CO2_KG_PER_KM *
        IMPACT_ASSUMPTIONS.TYPICAL_COMMUTE_KM *
        2 *
        0.5
      ).toFixed(2),
    );
    expect(result.co2SavedKg).toBe(expected);
  });

  it("metro PM2.5 reduction % matches IMPACT_ASSUMPTIONS.PM25_REDUCTION_METRO", () => {
    const result = computeImpact("Poor", "senior");
    expect(result.pm25ReductionPct).toBe(Math.round(IMPACT_ASSUMPTIONS.PM25_REDUCTION_METRO * 100));
  });

  it("carpool PM2.5 reduction % matches IMPACT_ASSUMPTIONS.PM25_REDUCTION_CARPOOL", () => {
    const result = computeImpact("Moderately Polluted", "parent");
    expect(result.pm25ReductionPct).toBe(
      Math.round(IMPACT_ASSUMPTIONS.PM25_REDUCTION_CARPOOL * 100),
    );
  });

  it("CO₂ saving is always a positive finite number", () => {
    for (const category of [
      "Good",
      "Satisfactory",
      "Moderately Polluted",
      "Poor",
      "Very Poor",
      "Severe",
    ] as const) {
      for (const persona of ["senior", "parent", "commuter", "respiratory"] as const) {
        const result = computeImpact(category, persona);
        expect(result.co2SavedKg).toBeGreaterThan(0);
        expect(isFinite(result.co2SavedKg)).toBe(true);
      }
    }
  });

  it("computedFact string includes the computed CO₂ saving", () => {
    const result = computeImpact("Very Poor", "commuter");
    expect(result.computedFact).toContain(String(result.co2SavedKg));
  });

  it("computedFact string includes the PM2.5 reduction percentage", () => {
    const result = computeImpact("Moderately Polluted", "parent");
    expect(result.computedFact).toContain(`${result.pm25ReductionPct}%`);
  });
});
