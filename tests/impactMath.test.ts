/**
 * Unit tests for lib/impactMath.ts — deterministic persona-relevant impact estimates.
 */

import { describe, it, expect } from "vitest";
import { computeImpact, IMPACT_ASSUMPTIONS } from "../lib/impactMath";

describe("computeImpact — persona-relevant suggestion selection", () => {
  it("commuter in Very Poor gets metro suggestion", () => {
    expect(computeImpact("Very Poor", "commuter").suggestion).toBe("metro");
  });

  it("parent in Moderately Polluted gets carpool suggestion", () => {
    expect(computeImpact("Moderately Polluted", "parent").suggestion).toBe("carpool");
  });

  it("senior gets errand consolidation guidance rather than commute switching", () => {
    const res = computeImpact("Very Poor", "senior");
    expect(res.suggestion).toBe("consolidate_errands");
    expect(res.computedFact).toContain("errands");
  });

  it("respiratory gets indoor/filtration protection rather than commute switching", () => {
    const res = computeImpact("Very Poor", "respiratory");
    expect(res.suggestion).toBe("stay_indoors");
    expect(res.computedFact).toContain("Indoor protection");
  });
});

describe("computeImpact — mask selection", () => {
  it("Good & Satisfactory → no mask", () => {
    expect(computeImpact("Good", "commuter").maskType).toBeNull();
    expect(computeImpact("Satisfactory", "commuter").maskType).toBeNull();
  });

  it("respiratory gets N95 at Moderately Polluted and Poor", () => {
    expect(computeImpact("Moderately Polluted", "respiratory").maskType).toBe("N95");
    expect(computeImpact("Poor", "respiratory").maskType).toBe("N95");
    expect(computeImpact("Moderately Polluted", "commuter").maskType).toBe("surgical");
  });

  it("Very Poor & Severe → N95 mask", () => {
    expect(computeImpact("Very Poor", "commuter").maskType).toBe("N95");
    expect(computeImpact("Severe", "parent").maskType).toBe("N95");
  });
});

describe("computeImpact — metric correctness from IMPACT_ASSUMPTIONS", () => {
  it("metro CO₂ saving matches (car - metro) × km × 2", () => {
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

  it("carpool CO₂ saving matches car × km × 2 × 0.5", () => {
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

  it("CO₂ saving is always a positive finite number across all combinations", () => {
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
        expect(result.computedFact).toContain(String(result.co2SavedKg));
        expect(result.computedFact).toContain(`${result.pm25ReductionPct}%`);
      }
    }
  });
});
