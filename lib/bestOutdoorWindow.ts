/**
 * Sliding-window algorithm to find the best contiguous future outdoor activity
 * window from an hourly PM2.5 forecast series in Asia/Kolkata (IST).
 *
 * Explicitly converts "now" to Asia/Kolkata so servers running in UTC (Vercel)
 * never evaluate IST forecast hours against UTC clocks. Only recommends a
 * window strictly in the future; if fewer than 2 hours remain today, selects
 * tomorrow's best window and marks `dayLabel: "tomorrow"`.
 */

import type { HourlyPm25Entry } from "./forecastFetch";
import type { OutdoorWindow } from "../types/advice";
import { HOURS_PER_DAY } from "./constants";

/** Width of the outdoor activity window in hours. */
export const OUTDOOR_WINDOW_HOURS = 2;

/** Minimum number of forecast entries needed to compute a window. */
const MIN_ENTRIES_REQUIRED = OUTDOOR_WINDOW_HOURS;

/** IANA timezone identifier used for all window comparisons. */
const IST_TIMEZONE = "Asia/Kolkata";

/**
 * Fallback outdoor window used when forecast data is unavailable.
 * avgPm25 = -1 signals "not computed from real data" to the UI.
 */
export const DEFAULT_OUTDOOR_WINDOW: OutdoorWindow = {
  startHour: 6,
  endHour: 8,
  avgPm25: -1,
  dayLabel: "tomorrow",
} as const;

/**
 * Resolves the IST calendar date ("YYYY-MM-DD") for any Date object,
 * independent of the host operating system's local timezone.
 *
 * @param date - Date instance to format in Asia/Kolkata
 * @returns Calendar date string "YYYY-MM-DD" in IST
 */
export function getIstDateString(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Formats an OutdoorWindow as a human-readable "HH:00–HH:00 IST" string.
 * Includes "tomorrow" when no window remained today, or "(next day)" when
 * a late-night window crosses midnight.
 *
 * @param outdoorWindow - The outdoor window to format
 * @returns Formatted IST range label (e.g. "18:00–20:00 IST" or "06:00–08:00 IST tomorrow")
 */
export function formatOutdoorWindow(outdoorWindow: OutdoorWindow): string {
  const start = `${String(outdoorWindow.startHour).padStart(2, "0")}:00`;
  const rawEnd =
    outdoorWindow.endHour >= HOURS_PER_DAY
      ? outdoorWindow.endHour - HOURS_PER_DAY
      : outdoorWindow.endHour;
  const end = `${String(rawEnd).padStart(2, "0")}:00`;

  if (outdoorWindow.dayLabel === "tomorrow") {
    return `${start}–${end} IST tomorrow`;
  }
  const nextDay = outdoorWindow.endHour >= HOURS_PER_DAY ? " (next day)" : "";
  return `${start}–${end} IST${nextDay}`;
}

/** Computes the average PM2.5 for a contiguous slice of OUTDOOR_WINDOW_HOURS entries. */
function computeWindowAvg(series: HourlyPm25Entry[], startIdx: number): number {
  let sum = 0;
  for (let i = startIdx; i < startIdx + OUTDOOR_WINDOW_HOURS; i++) {
    sum += series[i]?.pm25 ?? 0;
  }
  return sum / OUTDOOR_WINDOW_HOURS;
}

/** Finds the lowest-PM2.5 contiguous slice within an already-filtered entry list. */
function pickLowestWindow(
  entries: HourlyPm25Entry[],
  dayLabel: "today" | "tomorrow",
): OutdoorWindow | undefined {
  if (entries.length < MIN_ENTRIES_REQUIRED) return undefined;

  let bestAvg = Infinity;
  let bestStartIdx = 0;

  for (let i = 0; i <= entries.length - OUTDOOR_WINDOW_HOURS; i++) {
    const avg = computeWindowAvg(entries, i);
    if (avg < bestAvg) {
      bestAvg = avg;
      bestStartIdx = i;
    }
  }

  const startEntry = entries[bestStartIdx];
  const lastEntry = entries[bestStartIdx + OUTDOOR_WINDOW_HOURS - 1];
  if (!startEntry || !lastEntry) return undefined;

  return {
    startHour: startEntry.hour,
    endHour: startEntry.hour + OUTDOOR_WINDOW_HOURS,
    avgPm25: parseFloat(bestAvg.toFixed(1)),
    dayLabel,
  };
}

/**
 * Finds the best contiguous OUTDOOR_WINDOW_HOURS-wide outdoor activity window
 * strictly in the future relative to `now` in Asia/Kolkata (IST).
 *
 * - Evaluates remaining future hours today first (`entryMs > now.getTime()`).
 * - If fewer than 2 future hours remain today, selects tomorrow's best window
 *   and tags it with `dayLabel: "tomorrow"`.
 *
 * @param series - Ordered hourly PM2.5 entries (from fetchHourlyPm25Forecast)
 * @param now    - Current reference time (injectable for deterministic tests)
 * @returns Lowest-PM2.5 future window, or DEFAULT_OUTDOOR_WINDOW on insufficient data
 */
export function computeBestOutdoorWindow(
  series: HourlyPm25Entry[],
  now: Date = new Date(),
): OutdoorWindow {
  if (series.length < MIN_ENTRIES_REQUIRED) return DEFAULT_OUTDOOR_WINDOW;

  const nowMs = now.getTime();
  const todayIst = getIstDateString(now);

  const todayFuture = series.filter(
    (entry) => entry.dateStr === todayIst && new Date(entry.timestamp).getTime() > nowMs,
  );
  const todayBest = pickLowestWindow(todayFuture, "today");
  if (todayBest) return todayBest;

  const tomorrowFuture = series.filter(
    (entry) => entry.dateStr > todayIst && new Date(entry.timestamp).getTime() > nowMs,
  );
  const tomorrowBest = pickLowestWindow(tomorrowFuture, "tomorrow");
  return tomorrowBest ?? DEFAULT_OUTDOOR_WINDOW;
}
