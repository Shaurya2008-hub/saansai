/**
 * Fetches the next-24-to-48-hour hourly PM2.5 forecast from Open-Meteo.
 *
 * Explicitly fetches in timezone=Asia/Kolkata so date and hour boundaries align
 * with IST regardless of whether the host runs in UTC (Vercel) or locally.
 *
 * API: https://air-quality-api.open-meteo.com (free, no key required)
 */

const OPEN_METEO_AQ_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";

/** Maximum hourly forecast entries parsed (48h covers remainder of today + all of tomorrow). */
const MAX_FORECAST_ENTRIES = 48;

/** Open-Meteo query window constants. */
const FORECAST_DAYS_PARAM = "2";
const FORECAST_PAST_HOURS_PARAM = "0";
const IST_OFFSET = "+05:30";

/** Regex extracting date (YYYY-MM-DD) and hour (HH) from an Open-Meteo local time string. */
const DATE_HOUR_PATTERN = /^(\d{4}-\d{2}-\d{2})T(\d{2}):\d{2}$/;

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
  /** IST calendar date "YYYY-MM-DD". */
  dateStr: string;
  /** IST hour of this entry (0–23). */
  hour: number;
  /** UTC ISO-8601 timestamp for this entry. */
  timestamp: string;
  /** PM2.5 concentration in µg/m³. */
  pm25: number;
}

/** Extracts IST dateStr and hour from "YYYY-MM-DDTHH:MM". */
function parseIstDateTime(timeStr: string): { dateStr: string; hour: number } | undefined {
  const match = DATE_HOUR_PATTERN.exec(timeStr);
  if (!match || !match[1] || !match[2]) return undefined;
  return { dateStr: match[1], hour: parseInt(match[2], 10) };
}

/** Converts an Open-Meteo IST time string ("YYYY-MM-DDTHH:MM") to UTC ms. */
function istTimeStrToMs(timeStr: string): number {
  return new Date(`${timeStr}:00${IST_OFFSET}`).getTime();
}

/** Filters and converts raw Open-Meteo hourly data to typed forecast entries. */
function parseEntries(times: string[], pm25s: (number | null)[]): HourlyPm25Entry[] {
  const entries: HourlyPm25Entry[] = [];

  for (let i = 0; i < times.length; i++) {
    if (entries.length >= MAX_FORECAST_ENTRIES) break;
    const timeStr = times[i];
    if (!timeStr) continue;
    const parsed = parseIstDateTime(timeStr);
    if (!parsed) continue;
    const pm25 = pm25s[i];
    if (pm25 === null || typeof pm25 !== "number" || !Number.isFinite(pm25) || pm25 < 0) {
      continue;
    }
    const entryMs = istTimeStrToMs(timeStr);
    if (!Number.isFinite(entryMs)) continue;

    entries.push({
      dateStr: parsed.dateStr,
      hour: parsed.hour,
      timestamp: new Date(entryMs).toISOString(),
      pm25,
    });
  }

  return entries;
}

/** Wraps the Open-Meteo forecast HTTP call in try/catch with a typed error result. */
async function safeFetchForecast(url: string): Promise<ForecastFetchResult> {
  try {
    const response = await fetch(url, { next: { revalidate: 300 } });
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
 * Fetches the 48-hour hourly PM2.5 forecast from Open-Meteo in IST.
 * Returns chronological entries covering today and tomorrow, or `[]` on error.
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
