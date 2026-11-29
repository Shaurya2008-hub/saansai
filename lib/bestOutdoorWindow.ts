/**
 * Sliding-window algorithm to find the best contiguous outdoor activity window
 * from an hourly PM2.5 forecast series.
 *
 * "Best" is defined as the OUTDOOR_WINDOW_HOURS-wide window with the lowest
 * average PM2.5 concentration. The algorithm is deterministic — Gemini is never
 * involved in choosing the window.
 */

import type { HourlyPm25Entry } from "./forecastFetch";
import type { OutdoorWindow } from "../types/advice";
import { HOURS_PER_DAY } from "./constants";

/** Width of the outdoor activity window in hours. */
export const OUTDOOR_WINDOW_HOURS = 2;

/** Minimum number of forecast entries needed to compute a window. */
const MIN_ENTRIES_REQUIRED = OUTDOOR_WINDOW_HOURS;

/**
 * Fallback outdoor window used when forecast data is unavailable.
 * avgPm25 = -1 signals "not computed from real data" to the UI.
 */
export const DEFAULT_OUTDOOR_WINDOW: OutdoorWindow = {
  startHour: 6,
  endHour: 8,
  avgPm25: -1,
} as const;

/**
 * Formats an OutdoorWindow as a human-readable "HH:00–HH:00 IST" string.
 * Appends "(next day)" when the window crosses midnight.
 *
 * @param outdoorWindow - The outdoor window to format
 * @returns Formatted IST range label (e.g. "14:00–16:00 IST")
 */
export function formatOutdoorWindow(outdoorWindow: OutdoorWindow): string {
  const start = `${String(outdoorWindow.startHour).padStart(2, "0")}:00`;
  const rawEnd =
    outdoorWindow.endHour >= HOURS_PER_DAY
      ? outdoorWindow.endHour - HOURS_PER_DAY
      : outdoorWindow.endHour;
  const end = `${String(rawEnd).padStart(2, "0")}:00`;
  const nextDay = outdoorWindow.endHour >= HOURS_PER_DAY ? " (next day)" : "";
  return `${start}–${end} IST${nextDay}`;
}

/**
 * Computes the average PM2.5 for a contiguous slice of OUTDOOR_WINDOW_HOURS entries.
 *
 * @param series   - Ordered hourly PM2.5 entries
 * @param startIdx - Index of the first entry in the window
 */
function computeWindowAvg(series: HourlyPm25Entry[], startIdx: number): number {
  let sum = 0;
  for (let i = startIdx; i < startIdx + OUTDOOR_WINDOW_HOURS; i++) {
    sum += series[i]?.pm25 ?? 0;
  }
  return sum / OUTDOOR_WINDOW_HOURS;
}

/**
 * Finds the best contiguous OUTDOOR_WINDOW_HOURS-wide outdoor activity window
 * from an ordered hourly PM2.5 forecast series.
 *
 * @param series - Ordered hourly PM2.5 entries (from fetchHourlyPm25Forecast)
 * @returns Lowest-PM2.5 window, or DEFAULT_OUTDOOR_WINDOW when insufficient entries exist
 */
export function computeBestOutdoorWindow(series: HourlyPm25Entry[]): OutdoorWindow {
  if (series.length < MIN_ENTRIES_REQUIRED) return DEFAULT_OUTDOOR_WINDOW;

  let bestAvg = Infinity;
  let bestStartIdx = 0;

  for (let i = 0; i <= series.length - OUTDOOR_WINDOW_HOURS; i++) {
    const avg = computeWindowAvg(series, i);
    if (avg < bestAvg) {
      bestAvg = avg;
      bestStartIdx = i;
    }
  }

  const startEntry = series[bestStartIdx];
  const lastEntry = series[bestStartIdx + OUTDOOR_WINDOW_HOURS - 1];

  if (!startEntry || !lastEntry) return DEFAULT_OUTDOOR_WINDOW;

  return {
    startHour: startEntry.hour,
    // Keep monotonic endHour relative to startHour so midnight-crossing windows
    // produce endHour >= 24 (e.g. 23 -> 25) as expected by formatOutdoorWindow.
    endHour: startEntry.hour + OUTDOOR_WINDOW_HOURS,
    avgPm25: parseFloat(bestAvg.toFixed(1)),
  };
}
