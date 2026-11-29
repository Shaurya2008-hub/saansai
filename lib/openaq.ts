/**
 * OpenAQ v3 data fetcher for Indian CPCB ground stations.
 *
 * Strategy:
 *  1. GET /v3/locations/{id} — retrieves the sensor catalogue for a station,
 *     building a sensorId → { pollutant, units } lookup map.
 *  2. GET /v3/locations/{id}/latest — retrieves bare { sensorsId, value,
 *     datetime } readings (no parameter field in this endpoint).
 *  3. Joins the two by sensorsId, normalises concentrations to CPCB units,
 *     and discards readings older than MAX_READING_AGE_MS.
 *
 * API key is sent as an X-API-Key request header (not a query param).
 */

import type { DataSource, Pollutant, PollutantReading, RawAQIData } from "../types/aqi";
import {
  CO_PPB_AS_MG_THRESHOLD,
  MAX_READING_AGE_MS,
  MIN_POLLUTANTS_REQUIRED,
  OPENAQ_MAX_LOCATION_ATTEMPTS,
  OPENAQ_SEARCH_RADIUS_M,
  STALE_READING_AGE_MS,
} from "./constants";

const OPENAQ_BASE_URL = "https://api.openaq.org";

/** Next.js fetch cache TTL (5 minutes) for mostly-static sensor catalogues. */
const SENSOR_CATALOGUE_REVALIDATE_SEC = 300;

/** Epoch ISO fallback when reducing latest sensor timestamps. */
const EPOCH_ISO_TIMESTAMP = "1970-01-01T00:00:00Z";

/** Typed result for internal OpenAQ HTTP fetches. */
type OpenAQFetchResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** OpenAQ v3 parameter name → internal Pollutant mapping. */
const OPENAQ_POLLUTANT_MAP: Record<string, Pollutant> = {
  pm25: "pm25",
  pm10: "pm10",
  no2: "no2",
  o3: "o3",
  so2: "so2",
  co: "co",
  nh3: "nh3",
};

/** OpenAQ v3 datetime pair returned on every measurement. */
interface OpenAQDatetime {
  utc: string;
  local: string;
}

/** OpenAQ v3 parameter descriptor embedded in the location's sensor list. */
interface OpenAQParameter {
  id: number;
  name: string;
  units: string;
  displayName: string;
}

/** Sensor descriptor from GET /v3/locations/{id}. */
interface OpenAQSensorInfo {
  id: number;
  name: string;
  parameter: OpenAQParameter;
}

/** Location object from GET /v3/locations/{id}. */
interface OpenAQLocationDetail {
  id: number;
  name: string;
  sensors: OpenAQSensorInfo[];
}

/** Envelope from GET /v3/locations/{id}. */
interface OpenAQLocationDetailResponse {
  meta: { found: number };
  results: OpenAQLocationDetail[];
}

/**
 * One bare sensor reading from GET /v3/locations/{id}/latest.
 * NOTE: This endpoint does NOT include a `parameter` field — only sensorsId.
 */
interface OpenAQLatestItem {
  datetime: OpenAQDatetime;
  value: number;
  sensorsId: number;
  locationsId: number;
  coordinates: { latitude: number; longitude: number };
}

/** Envelope from GET /v3/locations/{id}/latest. */
interface OpenAQLatestResponse {
  meta: { name: string; page: number; limit: number; found: number };
  results: OpenAQLatestItem[];
}

/** Minimal location object from GET /v3/locations (coordinate search). */
interface OpenAQLocation {
  id: number;
  name: string;
}

/** Envelope from GET /v3/locations. */
interface OpenAQLocationsResponse {
  meta: { found: number };
  results: OpenAQLocation[];
}

/** Internal lookup entry produced from sensor catalogue. */
interface SensorMeta {
  pollutant: Pollutant;
  units: string;
}

/**
 * Canonical CPCB display units per pollutant, used in PollutantReading.unit
 * after raw values are converted. CO is mg/m³; all others µg/m³.
 */
const CPCB_DISPLAY_UNITS: Record<Pollutant, string> = {
  pm25: "µg/m³",
  pm10: "µg/m³",
  no2: "µg/m³",
  o3: "µg/m³",
  so2: "µg/m³",
  co: "mg/m³",
  nh3: "µg/m³",
};

/**
 * Returns the Authorization headers for OpenAQ v3.
 * Throws a descriptive Error if OPENAQ_API_KEY is absent from the environment.
 */
function buildOpenAQHeaders(): HeadersInit {
  const apiKey = process.env.OPENAQ_API_KEY;
  if (!apiKey) throw new Error("OPENAQ_API_KEY environment variable is not set.");
  return { "X-API-Key": apiKey };
}

/**
 * Returns `true` when a UTC timestamp falls within the freshness window
 * (not older than MAX_READING_AGE_MS and not in the future).
 *
 * @param utcTimestamp - ISO-8601 UTC string
 */
function isFreshReading(utcTimestamp: string): boolean {
  const ageMs = Date.now() - new Date(utcTimestamp).getTime();
  return ageMs >= 0 && ageMs <= MAX_READING_AGE_MS;
}

/**
 * Maps an OpenAQ parameter name to the internal Pollutant type.
 * Returns `undefined` for unrecognised names.
 *
 * @param paramName - Raw parameter name from the OpenAQ response
 */
function toPollutant(paramName: string): Pollutant | undefined {
  const key = paramName.toLowerCase();
  return key in OPENAQ_POLLUTANT_MAP ? OPENAQ_POLLUTANT_MAP[key] : undefined;
}

/**
 * Conversion factors: raw OpenAQ unit → CPCB unit used in CPCB_BREAKPOINTS.
 *
 * CPCB units: CO → mg/m³; all others → µg/m³.
 * Conversion at ~25 °C, 1 atm (standard CPCB reference conditions).
 */
const UNIT_CONVERSION_FACTORS: Record<string, Record<string, number>> = {
  co: {
    ppb: 1.145e-3, // 1 ppb CO ≈ 1.145 µg/m³ → ÷1000 = 0.001145 mg/m³
    "µg/m³": 1e-3, // µg/m³ → mg/m³
    "ug/m³": 1e-3,
    "mg/m³": 1,
    ppm: 1.145, // 1 ppm CO = 1000 ppb → 1.145 mg/m³
  },
  no2: {
    ppb: 1.88, // 1 ppb NO₂ ≈ 1.88 µg/m³
    "µg/m³": 1,
    "ug/m³": 1,
  },
  so2: {
    ppb: 2.62, // 1 ppb SO₂ ≈ 2.62 µg/m³
    "µg/m³": 1,
    "ug/m³": 1,
  },
  o3: {
    ppb: 1.96, // 1 ppb O₃ ≈ 1.96 µg/m³ at 25 °C
    "µg/m³": 1,
    "ug/m³": 1,
  },
  nh3: {
    ppb: 0.696, // 1 ppb NH₃ ≈ 0.696 µg/m³ at 25 °C
    "µg/m³": 1,
    "ug/m³": 1,
  },
  pm25: { "µg/m³": 1, "ug/m³": 1 },
  pm10: { "µg/m³": 1, "ug/m³": 1 },
};

/**
 * Converts a raw concentration value to the CPCB unit for the given pollutant.
 * Returns `undefined` when the unit is unrecognised.
 *
 * @param pollutant - Internal pollutant identifier
 * @param value     - Raw concentration value from the sensor
 * @param rawUnit   - Unit string from the OpenAQ sensor catalogue
 */
/**
 * Converts a raw concentration value to the CPCB unit for the given pollutant.
 * Handles OpenAQ's CPCB CO metadata quirk where mg/m³ readings (0.2–15) are
 * tagged as "ppb" on sensor id=102: values < CO_PPB_AS_MG_THRESHOLD are mg/m³.
 *
 * @param pollutant - Internal pollutant identifier
 * @param value     - Raw concentration value from the sensor
 * @param rawUnit   - Unit string from the OpenAQ sensor catalogue
 */
function toCpcbUnit(pollutant: Pollutant, value: number, rawUnit: string): number | undefined {
  const normUnit = rawUnit.trim().toLowerCase();
  if (pollutant === "co" && normUnit === "ppb" && value < CO_PPB_AS_MG_THRESHOLD) {
    return value;
  }

  const factors = UNIT_CONVERSION_FACTORS[pollutant];
  if (!factors) return undefined;
  const factor = factors[normUnit] ?? factors[rawUnit.trim()];
  if (factor === undefined) return undefined;
  return value * factor;
}

/**
 * Executes an authenticated OpenAQ GET request wrapped in try/catch with a typed result.
 *
 * @param url           - Full OpenAQ v3 request URL
 * @param revalidateSec - Next.js fetch revalidation interval in seconds
 */
async function safeOpenAQGet<T>(url: string, revalidateSec: number): Promise<OpenAQFetchResult<T>> {
  try {
    const response = await fetch(url, {
      headers: buildOpenAQHeaders(),
      next: { revalidate: revalidateSec },
    });
    if (!response.ok) {
      return { ok: false, error: `OpenAQ HTTP ${response.status}` };
    }
    const data = (await response.json()) as T;
    return { ok: true, data };
  } catch (err) {
    const message = err instanceof Error ? err.message : "OpenAQ request failed";
    return { ok: false, error: message };
  }
}

/**
 * Fetches the sensor catalogue for a location, returning a map of
 * sensorId → { pollutant, units }.
 *
 * @param locationId - OpenAQ v3 numeric location ID
 */
async function fetchSensorCatalogue(locationId: number): Promise<Map<number, SensorMeta>> {
  const url = `${OPENAQ_BASE_URL}/v3/locations/${locationId}`;
  const result = await safeOpenAQGet<OpenAQLocationDetailResponse>(
    url,
    SENSOR_CATALOGUE_REVALIDATE_SEC,
  );
  if (!result.ok) return new Map();

  const location = result.data.results[0];
  if (!location) return new Map();

  const map = new Map<number, SensorMeta>();
  for (const sensor of location.sensors) {
    const pollutant = toPollutant(sensor.parameter.name);
    if (!pollutant) continue;
    map.set(sensor.id, { pollutant, units: sensor.parameter.units });
  }
  return map;
}

/**
 * Deduplicates readings by pollutant, keeping the entry with the highest
 * concentration (sensors at the same station can report the same pollutant).
 *
 * @param readings - Possibly-duplicate pollutant readings
 */
function deduplicateReadings(readings: PollutantReading[]): PollutantReading[] {
  const best = new Map<Pollutant, PollutantReading>();
  for (const reading of readings) {
    const existing = best.get(reading.pollutant);
    if (!existing || reading.concentration > existing.concentration) {
      best.set(reading.pollutant, reading);
    }
  }
  return Array.from(best.values());
}

/**
 * Picks the most recent UTC timestamp from a fresh set of readings.
 *
 * @param items       - Latest items from the OpenAQ endpoint
 * @param sensorMap   - sensorId → SensorMeta lookup
 */
function pickLatestTimestamp(
  items: OpenAQLatestItem[],
  sensorMap: Map<number, SensorMeta>,
): string {
  return items
    .filter((r) => sensorMap.has(r.sensorsId) && isFreshReading(r.datetime.utc))
    .reduce(
      (latest, r) => (new Date(r.datetime.utc) > new Date(latest) ? r.datetime.utc : latest),
      EPOCH_ISO_TIMESTAMP,
    );
}

/**
 * Converts fresh, non-negative OpenAQ items into normalised CPCB readings.
 *
 * @param items     - Raw items from /latest
 * @param sensorMap - sensorId → SensorMeta lookup
 */
function parseLatestReadings(
  items: OpenAQLatestItem[],
  sensorMap: Map<number, SensorMeta>,
): PollutantReading[] {
  const readings: PollutantReading[] = [];
  for (const item of items) {
    const meta = sensorMap.get(item.sensorsId);
    if (
      !meta ||
      !isFreshReading(item.datetime.utc) ||
      typeof item.value !== "number" ||
      !Number.isFinite(item.value) ||
      item.value < 0
    ) {
      continue;
    }

    const concentration = toCpcbUnit(meta.pollutant, item.value, meta.units);
    if (concentration === undefined) continue;

    readings.push({
      pollutant: meta.pollutant,
      concentration,
      unit: CPCB_DISPLAY_UNITS[meta.pollutant],
    });
  }
  return readings;
}

/**
 * Fetches the latest readings from one OpenAQ v3 location.
 * Returns `undefined` on HTTP error or when no fresh readings exist.
 *
 * @param locationId  - OpenAQ v3 numeric location ID
 * @param stationName - Human-readable label used in the RawAQIData response
 */
async function fetchLocationLatest(
  locationId: number,
  stationName: string,
): Promise<RawAQIData | undefined> {
  const sensorMap = await fetchSensorCatalogue(locationId);
  if (!sensorMap.size) return undefined;

  const url = `${OPENAQ_BASE_URL}/v3/locations/${locationId}/latest`;
  const result = await safeOpenAQGet<OpenAQLatestResponse>(url, 0);
  if (!result.ok || !result.data.results.length) return undefined;

  const readings = parseLatestReadings(result.data.results, sensorMap);
  if (!readings.length) return undefined;

  const timestamp = pickLatestTimestamp(result.data.results, sensorMap);
  const ageMs = Date.now() - new Date(timestamp).getTime();

  return {
    readings: deduplicateReadings(readings),
    source: "openaq" as DataSource,
    stationName,
    timestamp,
    isStale: ageMs > STALE_READING_AGE_MS,
  };
}

/**
 * Searches OpenAQ v3 for CPCB locations near a geographic coordinate.
 *
 * @param lat - Latitude
 * @param lon - Longitude
 */
async function searchNearbyLocations(lat: number, lon: number): Promise<OpenAQLocation[]> {
  const params = new URLSearchParams({
    coordinates: `${lat},${lon}`,
    radius: String(OPENAQ_SEARCH_RADIUS_M),
    limit: String(OPENAQ_MAX_LOCATION_ATTEMPTS),
    iso: "IN",
  });

  const url = `${OPENAQ_BASE_URL}/v3/locations?${params.toString()}`;
  const result = await safeOpenAQGet<OpenAQLocationsResponse>(url, 0);
  return result.ok ? result.data.results : [];
}

/**
 * Tries each location ID in order until one returns ≥ MIN_POLLUTANTS_REQUIRED
 * fresh pollutant readings.
 *
 * @param locationIds - OpenAQ v3 location IDs to attempt, in preference order
 * @param stationName - Fallback station label for the city
 * @returns First qualifying RawAQIData payload, or `undefined` if none qualify
 */
export async function fetchOpenAQByIds(
  locationIds: number[],
  stationName: string,
): Promise<RawAQIData | undefined> {
  for (const id of locationIds) {
    const result = await fetchLocationLatest(id, stationName);
    if (result && result.readings.length >= MIN_POLLUTANTS_REQUIRED) return result;
  }
  return undefined;
}

/**
 * Finds fresh AQI readings from OpenAQ by searching near a coordinate pair.
 * Used for cities that are not in the preset list (search input flow).
 *
 * @param lat - Latitude of the city centre
 * @param lon - Longitude of the city centre
 * @returns First qualifying RawAQIData payload, or `undefined` if none qualify
 */
export async function fetchOpenAQByCoordinates(
  lat: number,
  lon: number,
): Promise<RawAQIData | undefined> {
  const locations = await searchNearbyLocations(lat, lon);
  for (const location of locations) {
    const result = await fetchLocationLatest(location.id, location.name);
    if (result && result.readings.length >= MIN_POLLUTANTS_REQUIRED) return result;
  }
  return undefined;
}
