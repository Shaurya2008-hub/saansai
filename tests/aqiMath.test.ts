/**
 * Unit tests for lib/aqiMath.ts
 *
 * Tests cover:
 *   - Sub-index computation at every category boundary (Good, Satisfactory,
 *     Moderately Polluted upper bounds) for PM2.5, PM10, CO, and NO2
 *   - Sentinel saturation (concentration exceeding all defined bands → 500)
 *   - Negative concentration guard (returns undefined)
 *   - Mid-range linear interpolation accuracy
 *   - Overall NAQI picking the worst (highest) sub-index
 *   - Insufficient-data guard: fewer than 3 pollutants
 *   - Insufficient-data guard: 3+ pollutants but no PM2.5 or PM10
 *   - Category lookup at exact boundary values and above-500 clamping
 */

import { describe, expect, it } from "vitest";
import { computeOverallAQI, computeSubIndex, getAQICategory } from "../lib/aqiMath";
import type { SubIndexMap } from "../types/aqi";

// ---------------------------------------------------------------------------
// computeSubIndex
// ---------------------------------------------------------------------------
describe("computeSubIndex", () => {
  it("returns 0 for PM2.5 at 0 µg/m³ (Good lower boundary)", () => {
    expect(computeSubIndex("pm25", 0)).toBe(0);
  });

  it("returns 50 for PM2.5 at 30 µg/m³ (Good upper boundary)", () => {
    expect(computeSubIndex("pm25", 30)).toBe(50);
  });

  it("returns 100 for PM2.5 at 60 µg/m³ (Satisfactory upper boundary)", () => {
    expect(computeSubIndex("pm25", 60)).toBe(100);
  });

  it("returns 200 for PM10 at 250 µg/m³ (Moderately Polluted upper boundary)", () => {
    expect(computeSubIndex("pm10", 250)).toBe(200);
  });

  it("returns 200 for CO at 10 mg/m³ (Moderately Polluted upper boundary)", () => {
    expect(computeSubIndex("co", 10)).toBe(200);
  });

  it("returns 500 for PM2.5 above the Severe sentinel (600 µg/m³)", () => {
    expect(computeSubIndex("pm25", 600)).toBe(500);
  });

  it("returns undefined for a negative concentration", () => {
    expect(computeSubIndex("pm25", -1)).toBeUndefined();
  });

  it("interpolates correctly mid-range: NO2 = 130 µg/m³ → 150", () => {
    // Band: concLow=80, concHigh=180, aqiLow=100, aqiHigh=200
    // Expected: 100 + (130 - 80) * (200 - 100) / (180 - 80) = 100 + 50 = 150
    expect(computeSubIndex("no2", 130)).toBeCloseTo(150, 5);
  });

  it("returns 0 for PM10 at 0 µg/m³ (Good lower boundary)", () => {
    expect(computeSubIndex("pm10", 0)).toBe(0);
  });

  it("returns 400 for PM2.5 at 250 µg/m³ (Very Poor upper boundary)", () => {
    // Band: concLow=120, concHigh=250, aqiLow=300, aqiHigh=400
    // 300 + (250 - 120) * (400 - 300) / (250 - 120) = 300 + 100 = 400
    expect(computeSubIndex("pm25", 250)).toBeCloseTo(400, 5);
  });
});

// ---------------------------------------------------------------------------
// computeOverallAQI
// ---------------------------------------------------------------------------
describe("computeOverallAQI", () => {
  it("returns the highest sub-index as the overall NAQI", () => {
    const subIndices: SubIndexMap = { pm25: 150, pm10: 100, no2: 80, so2: 40 };
    const result = computeOverallAQI(subIndices);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.aqi).toBe(150);
  });

  it("returns insufficient_data when fewer than 3 pollutants are present", () => {
    const subIndices: SubIndexMap = { pm25: 100, pm10: 80 };
    const result = computeOverallAQI(subIndices);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("insufficient_data");
  });

  it("returns insufficient_data when 3+ pollutants exist but neither PM2.5 nor PM10 is included", () => {
    const subIndices: SubIndexMap = { no2: 100, so2: 80, co: 60 };
    const result = computeOverallAQI(subIndices);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("insufficient_data");
  });

  it("succeeds with exactly 3 pollutants when PM10 is present", () => {
    const subIndices: SubIndexMap = { pm10: 120, no2: 90, so2: 45 };
    const result = computeOverallAQI(subIndices);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.aqi).toBe(120);
  });

  it("picks PM2.5 as worst when it has the highest sub-index", () => {
    const subIndices: SubIndexMap = { pm25: 320, pm10: 200, no2: 150, so2: 60, co: 110 };
    const result = computeOverallAQI(subIndices);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.aqi).toBe(320);
  });
});

// ---------------------------------------------------------------------------
// getAQICategory
// ---------------------------------------------------------------------------
describe("getAQICategory", () => {
  it("returns Good with the correct CPCB hex for AQI 0", () => {
    const { category, color } = getAQICategory(0);
    expect(category).toBe("Good");
    expect(color).toBe("#55a84f");
  });

  it("returns Satisfactory for AQI 75", () => {
    expect(getAQICategory(75).category).toBe("Satisfactory");
  });

  it("returns Moderately Polluted for AQI 150", () => {
    expect(getAQICategory(150).category).toBe("Moderately Polluted");
  });

  it("returns Poor for AQI 250", () => {
    expect(getAQICategory(250).category).toBe("Poor");
  });

  it("returns Very Poor for AQI 350", () => {
    expect(getAQICategory(350).category).toBe("Very Poor");
  });

  it("returns Severe with the correct CPCB hex for AQI 401", () => {
    const { category, color } = getAQICategory(401);
    expect(category).toBe("Severe");
    expect(color).toBe("#af2d24");
  });

  it("clamps to Severe for AQI values above 500", () => {
    const { category } = getAQICategory(999);
    expect(category).toBe("Severe");
  });
});
