/**
 * GET /api/forecast?city=CITY_NAME
 *
 * Returns the best contiguous 2-hour future outdoor activity window computed
 * from the next-48-hour IST hourly PM2.5 forecast for the given city.
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { CITIES, CITY_NAME_PATTERN, MAX_CITY_NAME_LENGTH } from "../../../lib/constants";
import { geocodeCity } from "../../../lib/openmeteo";
import { fetchHourlyPm25Forecast } from "../../../lib/forecastFetch";
import { computeBestOutdoorWindow, DEFAULT_OUTDOOR_WINDOW } from "../../../lib/bestOutdoorWindow";
import type { OutdoorWindow } from "../../../types/advice";

interface ForecastApiResponse {
  bestOutdoorWindow: OutdoorWindow;
}

interface ForecastApiError {
  error: string;
}

const HTTP_BAD_REQUEST = 400;

/** Resolves latitude and longitude for a city name. */
async function resolveCityCoords(
  cityName: string,
): Promise<{ lat: number; lon: number } | undefined> {
  const preset = CITIES[cityName];
  if (preset) return { lat: preset.lat, lon: preset.lon };
  return geocodeCity(cityName);
}

/**
 * GET /api/forecast?city=CITY_NAME
 *
 * Returns the best future outdoor activity window for the city in Asia/Kolkata.
 *
 * @param request - Incoming Next.js request
 * @returns JSON ForecastApiResponse (200) or ForecastApiError (400)
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const cityName = new URL(request.url).searchParams.get("city")?.trim();

  if (!cityName || cityName.length > MAX_CITY_NAME_LENGTH || !CITY_NAME_PATTERN.test(cityName)) {
    return NextResponse.json<ForecastApiError>(
      { error: "Valid 'city' query parameter is required." },
      { status: HTTP_BAD_REQUEST },
    );
  }

  let coords: { lat: number; lon: number } | undefined;
  try {
    coords = await resolveCityCoords(cityName);
  } catch {
    coords = undefined;
  }

  if (!coords) {
    return NextResponse.json<ForecastApiResponse>({
      bestOutdoorWindow: DEFAULT_OUTDOOR_WINDOW,
    });
  }

  let bestOutdoorWindow: OutdoorWindow;
  try {
    const series = await fetchHourlyPm25Forecast(coords.lat, coords.lon);
    bestOutdoorWindow = computeBestOutdoorWindow(series);
  } catch {
    bestOutdoorWindow = DEFAULT_OUTDOOR_WINDOW;
  }

  return NextResponse.json<ForecastApiResponse>({ bestOutdoorWindow });
}
