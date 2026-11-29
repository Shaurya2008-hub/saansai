/**
 * Shared TypeScript interfaces and types for the SaansAI NAQI system.
 * All types mirror official CPCB nomenclature and API data shapes.
 */

/** Pollutant identifiers matching OpenAQ v3 parameter names. */
export type Pollutant = "pm25" | "pm10" | "no2" | "o3" | "so2" | "co" | "nh3";

/** CPCB air quality category names per the 2014 notification. */
export type AQICategory =
  "Good" | "Satisfactory" | "Moderately Polluted" | "Poor" | "Very Poor" | "Severe";

/** Official CPCB color and category for a given AQI value. */
export interface AQICategoryInfo {
  category: AQICategory;
  /** Official CPCB hex color string, e.g. "#55a84f". */
  color: string;
}

/**
 * A single pollutant concentration reading from any data provider.
 * CO is in mg/m³; all other pollutants are in µg/m³.
 */
export interface PollutantReading {
  pollutant: Pollutant;
  concentration: number;
  unit: string;
}

/** Map of computed NAQI sub-index values keyed by pollutant. */
export type SubIndexMap = Partial<Record<Pollutant, number>>;

/** Discriminated union for overall AQI computation result. */
export type AQIComputeResult =
  { ok: true; aqi: number } | { ok: false; reason: "insufficient_data" };

/** Data source identifier. */
export type DataSource = "openaq" | "openmeteo";

/** Successful AQI API response payload. */
export interface AQIApiResponse {
  aqi: number;
  category: AQICategory;
  color: string;
  subIndices: SubIndexMap;
  /** Raw pollutant readings used to compute the NAQI. */
  readings: PollutantReading[];
  source: DataSource;
  stationName: string;
  /** ISO-8601 UTC timestamp of the most recent reading. */
  timestamp: string;
  /** True when ground-station data is older than STALE_READING_HOURS. */
  isStale?: boolean;
}

/** Error response payload from the AQI API. */
export interface AQIApiError {
  error: string;
}

/** Raw readings returned from either provider before NAQI computation. */
export interface RawAQIData {
  readings: PollutantReading[];
  source: DataSource;
  stationName: string;
  /** ISO-8601 UTC timestamp of the most recent reading. */
  timestamp: string;
  /** True when ground-station data is older than STALE_READING_HOURS. */
  isStale?: boolean;
}
