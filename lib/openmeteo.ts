/**
 * Open-Meteo air quality API fallback fetcher.
 *
 * Used only when OpenAQ has no fresh ground-station data for a location.
 * Every reading from this source is labelled "Open-Meteo (modeled)" so the
 * UI can clearly distinguish modeled data from CPCB ground measurements.
 *
 * APIs used (both free, no API key required):
 *   - Geocoding: https://geocoding-api.open-meteo.com/v1/search
 *   - Air quality: https://air-quality-api.open-meteo.com/v1/air-quality
 */

import type { DataSource, Pollutant, PollutantReading, RawAQIData } from "../types/aqi";

const OPEN_METEO_AQ_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";
const OPEN_METEO_GEO_URL = "https://geocoding-api.open-meteo.com/v1/search";

/** Station label applied to every Open-Meteo reading. */
const OPEN_METEO_STATION_NAME = "Open-Meteo (modeled)";

/** IST offset string used when converting Open-Meteo local times to UTC. */
const IST_OFFSET = "+05:30";

/** Conversion divisor from µg/m³ (Open-Meteo CO) to mg/m³ (CPCB CO unit). */
const UG_PER_MG = 1000;

/** Open-Meteo query configuration constants. */
const GEOCODE_RESULT_COUNT = "1";
const OPEN_METEO_FORECAST_DAYS = "1";
const OPEN_METEO_PAST_HOURS = "4";

/** Mapping from Open-Meteo variable names to internal Pollutant identifiers. */
const OPEN_METEO_PARAM_MAP: Record<string, Pollutant> = {
  pm2_5: "pm25",
  pm10: "pm10",
  nitrogen_dioxide: "no2",
  ozone: "o3",
  sulphur_dioxide: "so2",
  carbon_monoxide: "co",
  ammonia: "nh3",
};

/** Comma-separated hourly variable string sent to the air quality endpoint. */
const HOURLY_VARS = Object.keys(OPEN_METEO_PARAM_MAP).join(",");

/** Typed result for internal Open-Meteo HTTP fetches. */
type OpenMeteoFetchResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** Strongly typed hourly payload from the Open-Meteo air quality response. */
interface OpenMeteoHourly {
  time: string[];
  pm2_5: (number | null)[];
  pm10: (number | null)[];
  nitrogen_dioxide: (number | null)[];
  ozone: (number | null)[];
  sulphur_dioxide: (number | null)[];
  carbon_monoxide: (number | null)[];
  ammonia: (number | null)[];
}

/** Open-Meteo air quality API response shape. */
interface OpenMeteoAQResponse {
  latitude: number;
  longitude: number;
  timezone: string;
  hourly_units: Record<string, string>;
  hourly: OpenMeteoHourly;
}

/** One result entry from the Open-Meteo Geocoding API. */
interface GeocodingResult {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  country_code: string;
}

/** Open-Meteo Geocoding API response shape. */
interface GeocodingResponse {
  results?: GeocodingResult[];
}

/** Executes an Open-Meteo GET request inside try/catch with a typed error result. */
async function safeOpenMeteoGet<T>(url: string): Promise<OpenMeteoFetchResult<T>> {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      return { ok: false, error: `Open-Meteo HTTP ${response.status}` };
    }
    const data = (await response.json()) as T;
    return { ok: true, data };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Open-Meteo request failed";
    return { ok: false, error: message };
  }
}

/** Maps Open-Meteo variable names to their parallel value arrays. */
function buildHourlyArrays(hourly: OpenMeteoHourly): Record<string, (number | null)[]> {
  return {
    pm2_5: hourly.pm2_5,
    pm10: hourly.pm10,
    nitrogen_dioxide: hourly.nitrogen_dioxide,
    ozone: hourly.ozone,
    sulphur_dioxide: hourly.sulphur_dioxide,
    carbon_monoxide: hourly.carbon_monoxide,
    ammonia: hourly.ammonia,
  };
}

/** Finds the most recent non-null, non-negative hourly value by scanning backwards. */
function findLatestValue(
  times: string[],
  values: (number | null)[],
): { value: number; timestamp: string } | undefined {
  for (let i = times.length - 1; i >= 0; i--) {
    const v = values[i];
    if (v !== null && typeof v === "number" && Number.isFinite(v) && v >= 0) {
      const utcTimestamp = new Date(`${times[i]}:00${IST_OFFSET}`).toISOString();
      return { value: v, timestamp: utcTimestamp };
    }
  }
  return undefined;
}

/** Extracts typed RawAQIData from a parsed OpenMeteoAQResponse. */
function extractOpenMeteoReadings(data: OpenMeteoAQResponse): RawAQIData | undefined {
  const hourlyArrays = buildHourlyArrays(data.hourly);
  const { time } = data.hourly;
  const readings: PollutantReading[] = [];
  let latestTimestamp = new Date(0).toISOString();

  for (const [varName, pollutant] of Object.entries(OPEN_METEO_PARAM_MAP)) {
    const rawValues = hourlyArrays[varName];
    if (!rawValues) continue;
    const latest = findLatestValue(time, rawValues);
    if (!latest) continue;

    const concentration = pollutant === "co" ? latest.value / UG_PER_MG : latest.value;
    if (concentration < 0) continue;

    readings.push({
      pollutant,
      concentration,
      unit: data.hourly_units[varName] ?? "\u00b5g/m\u00b3",
    });
    if (new Date(latest.timestamp) > new Date(latestTimestamp)) {
      latestTimestamp = latest.timestamp;
    }
  }

  if (!readings.length) return undefined;
  return {
    readings,
    source: "openmeteo" as DataSource,
    stationName: OPEN_METEO_STATION_NAME,
    timestamp: latestTimestamp,
  };
}

/**
 * Looks up latitude and longitude for a city name via Open-Meteo Geocoding.
 * Restricts results to India (IN) and returns only the top result.
 *
 * @param cityName - City name to geocode
 * @returns `{ lat, lon }` on success, or `undefined` if not found or on network error
 */
export async function geocodeCity(
  cityName: string,
): Promise<{ lat: number; lon: number } | undefined> {
  const params = new URLSearchParams({
    name: cityName,
    count: GEOCODE_RESULT_COUNT,
    country_code: "IN",
    language: "en",
  });

  const result = await safeOpenMeteoGet<GeocodingResponse>(
    `${OPEN_METEO_GEO_URL}?${params.toString()}`,
  );
  if (!result.ok) return undefined;

  const first = result.data.results?.[0];
  return first ? { lat: first.latitude, lon: first.longitude } : undefined;
}

/**
 * Fetches modeled air quality data from Open-Meteo for a coordinate pair.
 *
 * @param lat - Latitude of the city
 * @param lon - Longitude of the city
 * @returns RawAQIData with `source: "openmeteo"` and `stationName: "Open-Meteo (modeled)"`, or `undefined`
 */
export async function fetchOpenMeteo(lat: number, lon: number): Promise<RawAQIData | undefined> {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    hourly: HOURLY_VARS,
    timezone: "Asia/Kolkata",
    forecast_days: OPEN_METEO_FORECAST_DAYS,
    past_hours: OPEN_METEO_PAST_HOURS,
  });

  const result = await safeOpenMeteoGet<OpenMeteoAQResponse>(
    `${OPEN_METEO_AQ_URL}?${params.toString()}`,
  );
  if (!result.ok) return undefined;

  return extractOpenMeteoReadings(result.data);
}
