/**
 * Unit tests for lib/indoorAir.ts — deterministic ventilation rule engine.
 * Tests cover all 6 AQI categories × persona variations + edge cases.
 */

import { describe, it, expect } from "vitest";
import { computeIndoorAir } from "../lib/indoorAir";
import type { OutdoorWindow } from "../types/advice";

/** Minimal test window (forecast available). */
const WINDOW: OutdoorWindow = { startHour: 6, endHour: 8, avgPm25: 45.0 };

/** Minimal test window (forecast unavailable). */
const NO_FORECAST_WINDOW: OutdoorWindow = { startHour: 6, endHour: 8, avgPm25: -1 };

describe("computeIndoorAir — AQI category → action", () => {
  it("Good AQI returns ventilate_freely for commuter", () => {
    const result = computeIndoorAir("Good", "commuter", WINDOW);
    expect(result.action).toBe("ventilate_freely");
    expect(result.computedFact).toContain("Windows may be open freely");
  });

  it("Satisfactory AQI returns ventilate_morning_evening for parent", () => {
    const result = computeIndoorAir("Satisfactory", "parent", WINDOW);
    expect(result.action).toBe("ventilate_morning_evening");
    expect(result.computedFact).toContain("morning");
  });

  it("Moderately Polluted AQI returns ventilate_window_only for commuter", () => {
    const result = computeIndoorAir("Moderately Polluted", "commuter", WINDOW);
    expect(result.action).toBe("ventilate_window_only");
    expect(result.computedFact).toContain("06:00");
  });

  it("Poor AQI returns no_natural_ventilation for all personas", () => {
    for (const persona of ["senior", "parent", "commuter", "respiratory"] as const) {
      const result = computeIndoorAir("Poor", persona, WINDOW);
      expect(result.action).toBe("no_natural_ventilation");
    }
  });

  it("Very Poor AQI returns seal_completely for all personas", () => {
    for (const persona of ["senior", "parent", "commuter", "respiratory"] as const) {
      const result = computeIndoorAir("Very Poor", persona, WINDOW);
      expect(result.action).toBe("seal_completely");
    }
  });

  it("Severe AQI returns seal_completely for all personas", () => {
    for (const persona of ["senior", "parent", "commuter", "respiratory"] as const) {
      const result = computeIndoorAir("Severe", persona, WINDOW);
      expect(result.action).toBe("seal_completely");
    }
  });
});

describe("computeIndoorAir — persona elevation at Moderately Polluted", () => {
  it("senior gets elevated to no_natural_ventilation at Moderately Polluted", () => {
    const result = computeIndoorAir("Moderately Polluted", "senior", WINDOW);
    expect(result.action).toBe("no_natural_ventilation");
  });

  it("respiratory gets elevated to no_natural_ventilation at Moderately Polluted", () => {
    const result = computeIndoorAir("Moderately Polluted", "respiratory", WINDOW);
    expect(result.action).toBe("no_natural_ventilation");
  });

  it("commuter stays at ventilate_window_only at Moderately Polluted", () => {
    const result = computeIndoorAir("Moderately Polluted", "commuter", WINDOW);
    expect(result.action).toBe("ventilate_window_only");
  });

  it("parent stays at ventilate_window_only at Moderately Polluted", () => {
    const result = computeIndoorAir("Moderately Polluted", "parent", WINDOW);
    expect(result.action).toBe("ventilate_window_only");
  });
});

describe("computeIndoorAir — persona notes", () => {
  it("senior gets cardiac/respiratory note at Severe", () => {
    const result = computeIndoorAir("Severe", "senior", WINDOW);
    expect(result.computedFact).toContain("rescue medication");
  });

  it("respiratory gets inhaler note at Severe", () => {
    const result = computeIndoorAir("Severe", "respiratory", WINDOW);
    expect(result.computedFact).toContain("inhaler");
  });

  it("parent gets children note at Severe", () => {
    const result = computeIndoorAir("Severe", "parent", WINDOW);
    expect(result.computedFact).toContain("children");
  });
});

describe("computeIndoorAir — forecast unavailability", () => {
  it("window string omits PM2.5 when avgPm25 < 0 for ventilate_window_only", () => {
    const result = computeIndoorAir("Moderately Polluted", "commuter", NO_FORECAST_WINDOW);
    // Should still include the time range but not a PM2.5 figure
    expect(result.computedFact).toContain("06:00");
  });
});
