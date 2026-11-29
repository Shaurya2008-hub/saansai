/**
 * Unit tests for lib/bestOutdoorWindow.ts — future-only sliding window in
 * Asia/Kolkata (IST), mocked IST clock checks, and tomorrow fallback labelling.
 */

import { describe, it, expect } from "vitest";
import {
  computeBestOutdoorWindow,
  DEFAULT_OUTDOOR_WINDOW,
  formatOutdoorWindow,
  getIstDateString,
} from "../lib/bestOutdoorWindow";
import type { HourlyPm25Entry } from "../lib/forecastFetch";

function makeIstSeries(dateStr: string, pairs: Array<[number, number]>): HourlyPm25Entry[] {
  return pairs.map(([hour, pm25]) => {
    const hh = String(hour).padStart(2, "0");
    return {
      dateStr,
      hour,
      timestamp: new Date(`${dateStr}T${hh}:00:00+05:30`).toISOString(),
      pm25,
    };
  });
}

describe("computeBestOutdoorWindow — future-only IST clock", () => {
  it("picks the lowest-PM2.5 future window today and excludes earlier past hours", () => {
    const series = [
      ...makeIstSeries("2026-11-29", [
        [14, 15], // cleaner, but in the past relative to 16:30 IST!
        [15, 20],
        [16, 40],
        [17, 110],
        [18, 60],
        [19, 50],
        [20, 90],
      ]),
      ...makeIstSeries("2026-11-30", [
        [6, 30],
        [7, 25],
      ]),
    ];

    // Mock current clock = 16:30 IST (11:00 UTC)
    const now = new Date("2026-11-29T16:30:00+05:30");
    const win = computeBestOutdoorWindow(series, now);

    expect(win).toEqual({
      startHour: 18,
      endHour: 20,
      avgPm25: 55,
      dayLabel: "today",
    });
    expect(formatOutdoorWindow(win)).toBe("18:00–20:00 IST");
  });

  it("switches to tomorrow's best window when fewer than 2 future hours remain today", () => {
    const series = [
      ...makeIstSeries("2026-11-29", [
        [21, 90],
        [22, 85],
        [23, 80], // only 1 future hour left at 22:30 IST
      ]),
      ...makeIstSeries("2026-11-30", [
        [4, 110],
        [5, 45],
        [6, 35],
        [7, 70],
      ]),
    ];

    const now = new Date("2026-11-29T22:30:00+05:30");
    const win = computeBestOutdoorWindow(series, now);

    expect(win).toEqual({
      startHour: 5,
      endHour: 7,
      avgPm25: 40,
      dayLabel: "tomorrow",
    });
    expect(formatOutdoorWindow(win)).toBe("05:00–07:00 IST tomorrow");
  });

  it("formats IST calendar date accurately even when runtime clock is UTC", () => {
    // 20:00 UTC on Nov 29 is already 01:30 IST on Nov 30
    const utcEvening = new Date("2026-11-29T20:00:00Z");
    expect(getIstDateString(utcEvening)).toBe("2026-11-30");
  });

  it("returns DEFAULT_OUTDOOR_WINDOW when series has fewer than 2 entries", () => {
    expect(computeBestOutdoorWindow([])).toEqual(DEFAULT_OUTDOOR_WINDOW);
    expect(computeBestOutdoorWindow(makeIstSeries("2026-11-29", [[8, 40]]))).toEqual(
      DEFAULT_OUTDOOR_WINDOW,
    );
  });
});

describe("formatOutdoorWindow", () => {
  it("formats same-day window in IST", () => {
    expect(
      formatOutdoorWindow({ startHour: 18, endHour: 20, avgPm25: 55, dayLabel: "today" }),
    ).toBe("18:00–20:00 IST");
  });

  it("formats tomorrow window with 'tomorrow'", () => {
    expect(
      formatOutdoorWindow({ startHour: 6, endHour: 8, avgPm25: 42, dayLabel: "tomorrow" }),
    ).toBe("06:00–08:00 IST tomorrow");
  });
});
