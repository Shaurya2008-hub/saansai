/**
 * Unit tests for lib/indoorAir.ts — deterministic ventilation rule engine.
 */

import { describe, it, expect } from "vitest";
import { computeIndoorAir } from "../lib/indoorAir";
import type { OutdoorWindow } from "../types/advice";

const WINDOW: OutdoorWindow = { startHour: 18, endHour: 20, avgPm25: 45.0, dayLabel: "today" };
const TOMORROW_WINDOW: OutdoorWindow = {
  startHour: 6,
  endHour: 8,
  avgPm25: 40.0,
  dayLabel: "tomorrow",
};

describe("computeIndoorAir — AQI category → action", () => {
  it("Good returns ventilate_freely and Satisfactory returns ventilate_morning_evening", () => {
    expect(computeIndoorAir("Good", "commuter", WINDOW).action).toBe("ventilate_freely");
    expect(computeIndoorAir("Satisfactory", "parent", WINDOW).action).toBe(
      "ventilate_morning_evening",
    );
  });

  it("Moderately Polluted returns ventilate_window_only for commuter/parent and labels tomorrow windows", () => {
    const todayRes = computeIndoorAir("Moderately Polluted", "commuter", WINDOW);
    expect(todayRes.action).toBe("ventilate_window_only");
    expect(todayRes.computedFact).toContain("18:00–20:00 IST");

    const tomorrowRes = computeIndoorAir("Moderately Polluted", "parent", TOMORROW_WINDOW);
    expect(tomorrowRes.computedFact).toContain("tomorrow");
  });

  it("Poor returns no_natural_ventilation and Very Poor/Severe return seal_completely", () => {
    for (const persona of ["senior", "parent", "commuter", "respiratory"] as const) {
      expect(computeIndoorAir("Poor", persona, WINDOW).action).toBe("no_natural_ventilation");
      expect(computeIndoorAir("Very Poor", persona, WINDOW).action).toBe("seal_completely");
      expect(computeIndoorAir("Severe", persona, WINDOW).action).toBe("seal_completely");
    }
  });
});

describe("computeIndoorAir — persona differentiation", () => {
  it("elevates senior and respiratory at Moderately Polluted", () => {
    expect(computeIndoorAir("Moderately Polluted", "senior", WINDOW).action).toBe(
      "no_natural_ventilation",
    );
    expect(computeIndoorAir("Moderately Polluted", "respiratory", WINDOW).action).toBe(
      "no_natural_ventilation",
    );
  });

  it("produces distinct indoor notes for senior vs respiratory vs parent vs commuter at Severe", () => {
    const outputs = new Set(
      (["senior", "parent", "commuter", "respiratory"] as const).map(
        (p) => computeIndoorAir("Severe", p, WINDOW).computedFact,
      ),
    );
    expect(outputs.size).toBe(4);
    expect(computeIndoorAir("Severe", "respiratory", WINDOW).computedFact).toContain("HEPA");
    expect(computeIndoorAir("Severe", "senior", WINDOW).computedFact).toContain("check-in");
    expect(computeIndoorAir("Severe", "parent", WINDOW).computedFact).toContain("children");
  });
});
