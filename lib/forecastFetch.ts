/**
 * Fetches the next-24-hour hourly PM2.5 forecast from Open-Meteo.
 *
 * This module is intentionally separate from openmeteo.ts (which fetches current
 * readings) so that point-in-time AQI and forward-looking forecast remain
 * independently testable and replaceable.
 *
 * API: https://air-quality-api.open-meteo.com (free, no key required)
 */

const OPEN_METEO_AQ_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";

/** Number of hours of forward forecast to fetch. */
const FORECAST_HOURS = 24;

/** Open-Meteo query window constants. */
const FORECAST_DAYS_PARAM = "2";
const FORECAST_PAST_HOURS_PARAM = "1";
const IST_OFFSET = "+05:30";

/** Buffer in ms to include the current partial hour (CPCB 1-hour average lag). */
const PAST_BUFFER_MS = 60 * 60 * 1000;

/** Regex extracting the two-digit hour from an ISO local time string. */
const HOUR_PATTERN = /T(\d{2}):\d{2}$/;

/** Typed result for internal forecast fetch wrapper. */
type ForecastFetchResult =
  { ok: true; data: OpenMeteoForecastResponse } | { ok: false; error: string };

/** Open-Meteo hourly response shape (PM2.5 only). */
interface OpenMeteoForecastResponse {
  hourly: {
    time: string[];
    pm2_5: (number | null)[];
  };
}

/** One entry in the hourly PM2.5 forecast series. */
export interface HourlyPm25Entry {
  /** IST hour of this entry (0–23). */
  hour: number;
  /** UTC ISO-8601 timestamp for this entry. */
  timestamp: string;
  /** PM2.5 concentration in µg/m³. */
  pm25: number;
}

/** Extracts the IST hour (0–23) from an Open-Meteo local time string. */
function extractIstHour(timeStr: string): number {
  const match = HOUR_PATTERN.exec(timeStr);
  return match && match[1] !== undefined ? parseInt(match[1], 10) : 0;
}

/** Converts an Open-Meteo IST time string ("YYYY-MM-DDTHH:MM") to UTC ms. */
function istTimeStrToMs(timeStr: string): number {
  return new Date(`${timeStr}:00${IST_OFFSET}`).getTime();
}

/** Filters and converts raw Open-Meteo hourly data to typed forecast entries. */
function parseEntries(times: string[], pm25s: (number | null)[]): HourlyPm25Entry[] {
  const cutoffMs = Date.now() - PAST_BUFFER_MS;
  const entries: HourlyPm25Entry[] = [];

  for (let i = 0; i < times.length; i++) {
    if (entries.length >= FORECAST_HOURS) break;
    const timeStr = times[i];
    if (!timeStr) continue;
    const entryMs = istTimeStrToMs(timeStr);
    if (entryMs < cutoffMs) continue;
    const pm25 = pm25s[i];
    if (pm25 === null || pm25 === undefined || pm25 < 0) continue;
    entries.push({
      hour: extractIstHour(timeStr),
      timestamp: new Date(entryMs).toISOString(),
      pm25,
    });
  }

  return entries;
}

/** Wraps the Open-Meteo forecast HTTP call in try/catch with a typed error result. */
async function safeFetchForecast(url: string): Promise<ForecastFetchResult> {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      return { ok: false, error: `Open-Meteo forecast HTTP ${response.status}` };
    }
    const data = (await response.json()) as OpenMeteoForecastResponse;
    return { ok: true, data };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Forecast fetch failed";
    return { ok: false, error: message };
  }
}

/**
 * Fetches the next-24-hour hourly PM2.5 forecast from Open-Meteo.
 * Returns entries ordered chronologically starting near the current hour,
 * or an empty array on network error or parse failure.
 *
 * @param lat - Latitude of the city
 * @param lon - Longitude of the city
 * @returns Chronological HourlyPm25Entry list (empty array on error)
 */
export async function fetchHourlyPm25Forecast(
  lat: number,
  lon: number,
): Promise<HourlyPm25Entry[]> {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    hourly: "pm2_5",
    timezone: "Asia/Kolkata",
    forecast_days: FORECAST_DAYS_PARAM,
    past_hours: FORECAST_PAST_HOURS_PARAM,
  });

  const result = await safeFetchForecast(`${OPEN_METEO_AQ_URL}?${params.toString()}`);
  if (!result.ok) return [];

  return parseEntries(result.data.hourly.time, result.data.hourly.pm2_5);
}
