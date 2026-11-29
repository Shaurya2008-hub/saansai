/**
 * Unit tests for lib/openaq.ts with mocked fetch responses.
 * Covers sensor catalogue join, ppb unit conversions, freshness filtering,
 * minimum-pollutant threshold, and typed error/missing-key fallback paths.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fetchOpenAQByCoordinates, fetchOpenAQByIds } from "../lib/openaq";

const ORIGINAL_KEY = process.env.OPENAQ_API_KEY;

function freshIso(): string {
  return new Date(Date.now() - 30 * 60 * 1000).toISOString();
}

function staleIso(): string {
  return new Date(Date.now() - 10 * 60 * 60 * 1000).toISOString();
}

function mockResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body,
  } as Response;
}

describe("lib/openaq", () => {
  beforeEach(() => {
    process.env.OPENAQ_API_KEY = "test-openaq-key";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (ORIGINAL_KEY === undefined) delete process.env.OPENAQ_API_KEY;
    else process.env.OPENAQ_API_KEY = ORIGINAL_KEY;
  });

  it("joins sensor catalogue with /latest readings and normalises ppb to CPCB units", async () => {
    const utc = freshIso();
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/locations/5586")) {
        return mockResponse({
          meta: { found: 1 },
          results: [
            {
              id: 5586,
              name: "Sirifort, Delhi - CPCB",
              sensors: [
                {
                  id: 1,
                  name: "pm25",
                  parameter: { id: 2, name: "pm25", units: "µg/m³", displayName: "PM2.5" },
                },
                {
                  id: 2,
                  name: "pm10",
                  parameter: { id: 1, name: "pm10", units: "µg/m³", displayName: "PM10" },
                },
                {
                  id: 3,
                  name: "no2",
                  parameter: { id: 15, name: "no2", units: "ppb", displayName: "NO2" },
                },
                {
                  id: 4,
                  name: "co",
                  parameter: { id: 102, name: "co", units: "ppb", displayName: "CO" },
                },
              ],
            },
          ],
        });
      }
      return mockResponse({
        meta: { name: "openaq", page: 1, limit: 100, found: 4 },
        results: [
          {
            datetime: { utc, local: utc },
            value: 120,
            sensorsId: 1,
            locationsId: 5586,
            coordinates: { latitude: 28, longitude: 77 },
          },
          {
            datetime: { utc, local: utc },
            value: 210,
            sensorsId: 2,
            locationsId: 5586,
            coordinates: { latitude: 28, longitude: 77 },
          },
          {
            datetime: { utc, local: utc },
            value: 50,
            sensorsId: 3,
            locationsId: 5586,
            coordinates: { latitude: 28, longitude: 77 },
          },
          {
            datetime: { utc, local: utc },
            value: 1000,
            sensorsId: 4,
            locationsId: 5586,
            coordinates: { latitude: 28, longitude: 77 },
          },
        ],
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const data = await fetchOpenAQByIds([5586], "Sirifort, Delhi - CPCB");
    expect(data).toBeDefined();
    expect(data?.source).toBe("openaq");
    expect(data?.readings).toHaveLength(4);
    const no2 = data?.readings.find((r) => r.pollutant === "no2");
    const co = data?.readings.find((r) => r.pollutant === "co");
    expect(no2?.concentration).toBeCloseTo(50 * 1.88, 2);
    expect(no2?.unit).toBe("µg/m³");
    expect(co?.concentration).toBeCloseTo(1.145, 3);
    expect(co?.unit).toBe("mg/m³");
  });

  it("rejects stale readings and returns undefined when fewer than 3 fresh readings exist", async () => {
    const stale = staleIso();
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/locations/1")) {
        return mockResponse({
          meta: { found: 1 },
          results: [
            {
              id: 1,
              name: "Test",
              sensors: [
                {
                  id: 1,
                  name: "pm25",
                  parameter: { id: 2, name: "pm25", units: "µg/m³", displayName: "PM2.5" },
                },
              ],
            },
          ],
        });
      }
      return mockResponse({
        meta: { name: "openaq", page: 1, limit: 100, found: 1 },
        results: [
          {
            datetime: { utc: stale, local: stale },
            value: 90,
            sensorsId: 1,
            locationsId: 1,
            coordinates: { latitude: 28, longitude: 77 },
          },
        ],
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const data = await fetchOpenAQByIds([1], "Test Station");
    expect(data).toBeUndefined();
  });

  it("falls back cleanly to undefined when OPENAQ_API_KEY is absent or fetch throws", async () => {
    delete process.env.OPENAQ_API_KEY;
    expect(await fetchOpenAQByIds([5586], "Sirifort")).toBeUndefined();

    process.env.OPENAQ_API_KEY = "test-openaq-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );
    expect(await fetchOpenAQByCoordinates(28.61, 77.2)).toBeUndefined();
  });

  it("supports coordinate-based search when location returns ≥ 3 fresh readings", async () => {
    const utc = freshIso();
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/v3/locations?")) {
        return mockResponse({ meta: { found: 1 }, results: [{ id: 99, name: "Coord Station" }] });
      }
      if (url.endsWith("/locations/99")) {
        return mockResponse({
          meta: { found: 1 },
          results: [
            {
              id: 99,
              name: "Coord Station",
              sensors: [
                {
                  id: 10,
                  name: "pm25",
                  parameter: { id: 2, name: "pm25", units: "µg/m³", displayName: "PM2.5" },
                },
                {
                  id: 11,
                  name: "pm10",
                  parameter: { id: 1, name: "pm10", units: "µg/m³", displayName: "PM10" },
                },
                {
                  id: 12,
                  name: "o3",
                  parameter: { id: 3, name: "o3", units: "µg/m³", displayName: "O3" },
                },
              ],
            },
          ],
        });
      }
      return mockResponse({
        meta: { name: "openaq", page: 1, limit: 100, found: 3 },
        results: [
          {
            datetime: { utc, local: utc },
            value: 40,
            sensorsId: 10,
            locationsId: 99,
            coordinates: { latitude: 19, longitude: 72 },
          },
          {
            datetime: { utc, local: utc },
            value: 80,
            sensorsId: 11,
            locationsId: 99,
            coordinates: { latitude: 19, longitude: 72 },
          },
          {
            datetime: { utc, local: utc },
            value: 25,
            sensorsId: 12,
            locationsId: 99,
            coordinates: { latitude: 19, longitude: 72 },
          },
        ],
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const data = await fetchOpenAQByCoordinates(19.07, 72.87);
    expect(data?.stationName).toBe("Coord Station");
    expect(data?.readings).toHaveLength(3);
  });
});
