/**
 * Shared application constants: city configurations, pollutant labels/units,
 * and API fetch parameters.
 */

import type { Pollutant } from "../types/aqi";

/** Configuration for a preset city. */
export interface CityConfig {
  label: string;
  lat: number;
  lon: number;
  /**
   * Human-readable name of the primary CPCB ground station for this city.
   * Shown in the SourceBadge when OpenAQ data is available.
   */
  primaryStationName: string;
  /**
   * OpenAQ v3 numeric location IDs for CPCB stations in this city,
   * ordered by preference (best station first).
   *
   * To verify or update IDs, run:
   *   GET https://api.openaq.org/v3/locations?coordinates=LAT,LON&radius=25000&iso=IN&limit=20
   */
  openaqLocationIds: number[];
}

/**
 * Preset cities available for one-click selection.
 *
 * Location IDs were verified on 2026-11-28 against the OpenAQ v3 API using
 *   GET /v3/locations?coordinates=LAT,LON&radius=25000&iso=IN&limit=20
 * and filtered to stations whose datetimeLast was within 6 hours AND that
 * expose both pm25 and pm10 sensors. Listed freshest-first within each city.
 */
export const CITIES: Record<string, CityConfig> = {
  Delhi: {
    label: "Delhi",
    lat: 28.6139,
    lon: 77.209,
    primaryStationName: "Sirifort, Delhi - CPCB",
    // id=5586 Sirifort CPCB (3.7 h), id=17 R K Puram DPCC (4.0 h),
    // id=50 Punjabi Bagh DPCC (4.0 h), id=235 Anand Vihar DPCC (4.2 h)
    openaqLocationIds: [5586, 17, 50, 235],
  },
  Mumbai: {
    label: "Mumbai",
    lat: 19.076,
    lon: 72.8777,
    primaryStationName: "Powai, Mumbai - MPCB",
    // id=6956 Powai MPCB (4.0 h), id=6945 Kurla MPCB (4.2 h),
    // id=6927 Colaba MPCB (4.5 h), id=6965 Borivali East MPCB (4.5 h)
    openaqLocationIds: [6956, 6945, 6927, 6965],
  },
  Kolkata: {
    label: "Kolkata",
    lat: 22.5726,
    lon: 88.3639,
    primaryStationName: "Rabindra Sarobar, Kolkata - WBPCB",
    // id=5614 Padmapukur WBPCB (4.2 h), id=10633 Victoria WBPCB (4.2 h),
    // id=10904 Rabindra Sarobar WBPCB (4.2 h), id=6950 Jadavpur WBPCB (4.5 h)
    openaqLocationIds: [5614, 10633, 10904, 6950],
  },
  Bengaluru: {
    label: "Bengaluru",
    lat: 12.9716,
    lon: 77.5946,
    primaryStationName: "Silk Board, Bengaluru - KSPCB",
    // id=6975 Silk Board KSPCB (4.0 h), id=5548 BTM Layout CPCB (4.2 h),
    // id=5607 Peenya CPCB (4.2 h), id=6984 Hebbal KSPCB (4.2 h)
    openaqLocationIds: [6975, 5548, 5607, 6984],
  },
  Lucknow: {
    label: "Lucknow",
    lat: 26.8467,
    lon: 80.9462,
    primaryStationName: "Talkatora DC, Lucknow - CPCB",
    // id=2456 Talkatora DIC CPCB (4.0 h), id=7140 Gomti Nagar UPPCB (4.2 h),
    // id=5659 Lalbagh CPCB (4.2 h), id=229404 Kukrail UPPCB (4.0 h)
    openaqLocationIds: [2456, 7140, 5659, 229404],
  },
  Noida: {
    label: "Noida",
    lat: 28.5355,
    lon: 77.391,
    primaryStationName: "Sector 125, Noida - UPPCB",
    // id=5598 Sector 125 UPPCB (4.0 h), id=5616 Sector 62 IMD (4.2 h),
    // id=5665 Vasundhara Ghaziabad UPPCB (3.7 h), id=5613 ITO CPCB (4.2 h)
    openaqLocationIds: [5598, 5616, 5665, 5613],
  },
};

/** Ordered list of preset city names for the quick-select row. */
export const QUICK_CITIES = [
  "Delhi",
  "Mumbai",
  "Kolkata",
  "Bengaluru",
  "Lucknow",
  "Noida",
] as const;

/**
 * Maximum age in milliseconds for a reading to be considered fresh.
 *
 * Set to 6 hours: CPCB ground stations publish hourly averages and OpenAQ's
 * ingestion pipeline typically adds a 1–4 hour lag, so a 2-hour window would
 * incorrectly discard valid recent readings.
 */
export const MAX_READING_AGE_MS = 6 * 60 * 60 * 1000;

/** Human-readable display labels for each pollutant. */
export const POLLUTANT_LABELS: Record<Pollutant, string> = {
  pm25: "PM2.5",
  pm10: "PM10",
  no2: "NO\u2082",
  o3: "O\u2083",
  so2: "SO\u2082",
  co: "CO",
  nh3: "NH\u2083",
};

/** Standard display units for each pollutant. */
export const POLLUTANT_UNITS: Record<Pollutant, string> = {
  pm25: "\u00b5g/m\u00b3",
  pm10: "\u00b5g/m\u00b3",
  no2: "\u00b5g/m\u00b3",
  o3: "\u00b5g/m\u00b3",
  so2: "\u00b5g/m\u00b3",
  co: "mg/m\u00b3",
  nh3: "\u00b5g/m\u00b3",
};

/** Radius in metres for OpenAQ coordinate-based location search. */
export const OPENAQ_SEARCH_RADIUS_M = 25_000;

/** Maximum number of nearby OpenAQ locations to attempt per geocoded city. */
export const OPENAQ_MAX_LOCATION_ATTEMPTS = 5;

/** Minimum fresh-pollutant count required to call computeOverallAQI. */
export const MIN_POLLUTANTS_REQUIRED = 3;

/** Maximum NAQI / sub-index value on the CPCB scale. */
export const MAX_AQI_VALUE = 500;

/** Number of hours in a standard 24-hour day (IST window calculations). */
export const HOURS_PER_DAY = 24;

/** NAQI threshold above which an outdoor mask is recommended (Moderately Polluted+). */
export const MASK_REQUIRED_AQI_THRESHOLD = 100;

/**
 * Stable Gemini model ID verified live against
 * GET /v1beta/models on 2026-11-29 (gemini-1.5-flash-002 returned 404).
 */
export const GEMINI_MODEL_ID = "gemini-2.5-flash";
