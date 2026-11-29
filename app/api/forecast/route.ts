/**
 * GET /api/forecast?city=CITY_NAME
 *
 * Returns the best contiguous 2-hour outdoor activity window computed from
 * the next-24-hour hourly PM2.5 forecast for the given city.
 *
 * Data source: Open-Meteo air quality API (free, no key required).
 * Always returns a valid OutdoorWindow — falls back to DEFAULT_OUTDOOR_WINDOW
 * (06:00–08:00 IST, avgPm25: -1) when forecast data is unavailable.
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { CITIES } from "../../../lib/constants";
import { geocodeCity } from "../../../lib/openmeteo";
import { fetchHourlyPm25Forecast } from "../../../lib/forecastFetch";
import { computeBestOutdoorWindow, DEFAULT_OUTDOOR_WINDOW } from "../../../lib/bestOutdoorWindow";
import type { OutdoorWindow } from "../../../types/advice";

/** Response shape for GET /api/forecast. */
interface ForecastApiResponse {
  bestOutdoorWindow: OutdoorWindow;
}

/** Error response shape. */
interface ForecastApiError {
  error: string;
}

/**
 * Resolves latitude and longitude for a city name.
 * Checks the preset CITIES map first; falls back to Open-Meteo geocoding.
 *
 * @param cityName - City name from the query parameter
 */
async function resolveCityCoords(
  cityName: string,
): Promise<{ lat: number; lon: number } | undefined> {
  const preset = CITIES[cityName];
  if (preset) return { lat: preset.lat, lon: preset.lon };
  return geocodeCity(cityName);
}

const HTTP_BAD_REQUEST = 400;

/**
 * GET /api/forecast?city=CITY_NAME
 *
 * Returns the best outdoor activity window for the city.
 * HTTP 400 on missing city param; 200 with DEFAULT_OUTDOOR_WINDOW on lookup failure.
 *
 * @param request - Incoming Next.js request
 * @returns JSON ForecastApiResponse (200) or ForecastApiError (400)
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const cityName = searchParams.get("city")?.trim();

  if (!cityName) {
    return NextResponse.json<ForecastApiError>(
      { error: "Query parameter 'city' is required." },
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
