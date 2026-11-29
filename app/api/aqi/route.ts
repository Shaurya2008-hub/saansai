/**
 * GET /api/aqi?city=CITY_NAME
 *
 * Server route: resolves live NAQI data for an Indian city.
 * Data source priority:
 *   1. OpenAQ v3 ground stations (by preset location IDs)
 *   2. OpenAQ v3 ground stations (coordinate-based search)
 *   3. Open-Meteo modeled data (fallback, labeled accordingly)
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type {
  AQIApiError,
  AQIApiResponse,
  PollutantReading,
  RawAQIData,
  SubIndexMap,
} from "../../../types/aqi";
import { CITIES } from "../../../lib/constants";
import { computeOverallAQI, computeSubIndex, getAQICategory } from "../../../lib/aqiMath";
import { fetchOpenAQByCoordinates, fetchOpenAQByIds } from "../../../lib/openaq";
import { fetchOpenMeteo, geocodeCity } from "../../../lib/openmeteo";

const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_UNPROCESSABLE = 422;
const HTTP_BAD_GATEWAY = 502;

/** Builds a SubIndexMap by running each raw reading through computeSubIndex. */
function buildSubIndexMap(readings: PollutantReading[]): SubIndexMap {
  const subIndices: SubIndexMap = {};
  for (const { pollutant, concentration } of readings) {
    const subIndex = computeSubIndex(pollutant, concentration);
    if (subIndex !== undefined) {
      subIndices[pollutant] = subIndex;
    }
  }
  return subIndices;
}

/** Returns preset city coordinates and location IDs, or `undefined` if not preset. */
function lookupPresetCity(
  cityName: string,
): { lat: number; lon: number; locationIds: number[]; stationName: string } | undefined {
  const config = CITIES[cityName];
  if (!config) return undefined;
  return {
    lat: config.lat,
    lon: config.lon,
    locationIds: config.openaqLocationIds,
    stationName: config.primaryStationName,
  };
}

/** Resolves fresh readings: preset OpenAQ IDs -> OpenAQ coords -> Open-Meteo fallback. */
async function resolveAQIData(cityName: string): Promise<RawAQIData | undefined> {
  const preset = lookupPresetCity(cityName);

  if (preset) {
    const byIds = await fetchOpenAQByIds(preset.locationIds, preset.stationName);
    if (byIds) return byIds;

    const byCoords = await fetchOpenAQByCoordinates(preset.lat, preset.lon);
    if (byCoords) return byCoords;

    return fetchOpenMeteo(preset.lat, preset.lon);
  }

  const coords = await geocodeCity(cityName);
  if (!coords) return undefined;

  const byCoords = await fetchOpenAQByCoordinates(coords.lat, coords.lon);
  if (byCoords) return byCoords;

  return fetchOpenMeteo(coords.lat, coords.lon);
}

/** Computes NAQI and returns either a 200 payload or 422 insufficient-data error. */
function buildAqiResponse(rawData: RawAQIData): NextResponse {
  const subIndices = buildSubIndexMap(rawData.readings);
  const result = computeOverallAQI(subIndices);

  if (!result.ok) {
    return NextResponse.json<AQIApiError>(
      {
        error:
          "Insufficient pollutant data to compute NAQI. " +
          "At least 3 readings including PM2.5 or PM10 are required.",
      },
      { status: HTTP_UNPROCESSABLE },
    );
  }

  const { category, color } = getAQICategory(result.aqi);
  return NextResponse.json<AQIApiResponse>({
    aqi: Math.round(result.aqi),
    category,
    color,
    subIndices,
    readings: rawData.readings,
    source: rawData.source,
    stationName: rawData.stationName,
    timestamp: rawData.timestamp,
  });
}

/**
 * GET /api/aqi?city=CITY_NAME
 *
 * Returns live NAQI data for the given Indian city name.
 *
 * @param request - Incoming Next.js request
 * @returns JSON response with computed NAQI (200) or typed AQIApiError (400/404/422/502)
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const cityName = new URL(request.url).searchParams.get("city")?.trim();
  if (!cityName) {
    return NextResponse.json<AQIApiError>(
      { error: "Query parameter 'city' is required." },
      { status: HTTP_BAD_REQUEST },
    );
  }

  let rawData: RawAQIData | undefined;
  try {
    rawData = await resolveAQIData(cityName);
  } catch {
    return NextResponse.json<AQIApiError>(
      { error: "Failed to fetch air quality data. Please try again." },
      { status: HTTP_BAD_GATEWAY },
    );
  }

  if (!rawData) {
    return NextResponse.json<AQIApiError>(
      { error: `No air quality data is available for "${cityName}".` },
      { status: HTTP_NOT_FOUND },
    );
  }

  return buildAqiResponse(rawData);
}
