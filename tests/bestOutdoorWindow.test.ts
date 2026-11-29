/**
 * Unit tests for lib/bestOutdoorWindow.ts — deterministic PM2.5 sliding window
 * and IST formatting helper.
 */

import { describe, it, expect } from "vitest";
import {
  computeBestOutdoorWindow,
  DEFAULT_OUTDOOR_WINDOW,
  formatOutdoorWindow,
} from "../lib/bestOutdoorWindow";
import type { HourlyPm25Entry } from "../lib/forecastFetch";

function makeSeries(pairs: Array<[number, number]>): HourlyPm25Entry[] {
  return pairs.map(([hour, pm25]) => ({
    hour,
    timestamp: `2026-11-28T${String(hour).padStart(2, "0")}:00:00.000Z`,
    pm25,
  }));
}

describe("computeBestOutdoorWindow", () => {
  it("picks the contiguous 2-hour window with lowest average PM2.5", () => {
    const series = makeSeries([
      [10, 120],
      [11, 110],
      [12, 60],
      [13, 50],
      [14, 90],
    ]);
    const win = computeBestOutdoorWindow(series);
    expect(win).toEqual({ startHour: 12, endHour: 14, avgPm25: 55 });
  });

  it("returns DEFAULT_OUTDOOR_WINDOW when series has fewer than 2 entries", () => {
    expect(computeBestOutdoorWindow([])).toEqual(DEFAULT_OUTDOOR_WINDOW);
    expect(computeBestOutdoorWindow(makeSeries([[8, 40]]))).toEqual(DEFAULT_OUTDOOR_WINDOW);
  });

  it("handles midnight-crossing windows monotonically (endHour >= 24)", () => {
    const series = makeSeries([
      [22, 100],
      [23, 30],
      [0, 20],
      [1, 80],
    ]);
    const win = computeBestOutdoorWindow(series);
    expect(win).toEqual({ startHour: 23, endHour: 25, avgPm25: 25 });
  });
});

describe("formatOutdoorWindow", () => {
  it("formats same-day window in IST", () => {
    expect(formatOutdoorWindow({ startHour: 14, endHour: 16, avgPm25: 78.3 })).toBe(
      "14:00–16:00 IST",
    );
  });

  it("formats midnight-crossing window with (next day)", () => {
    expect(formatOutdoorWindow({ startHour: 23, endHour: 25, avgPm25: 25 })).toBe(
      "23:00–01:00 IST (next day)",
    );
  });
});
