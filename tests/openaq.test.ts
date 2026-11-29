/**
 * Unit tests for lib/openaq.ts with mocked fetch responses.
 * Covers sensor catalogue join, CPCB CO "ppb"-mislabeled-mg/m³ quirk,
 * null/negative pollutant exclusion, STALE_READING_HOURS flagging, and error handling.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fetchOpenAQByCoordinates, fetchOpenAQByIds } from "../lib/openaq";

const ORIGINAL_KEY = process.env.OPENAQ_API_KEY;

function ageIso(hoursAgo: number): string {
  return new Date(Date.now() - hoursAgo * 60 * 60 * 1000).toISOString();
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

  it("handles CPCB CO 'ppb' sensor values (<50 as mg/m³) and normalises NO2 ppb", async () => {
    const utc = ageIso(0.5);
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
          // OpenAQ CPCB CO value 1.67 tagged as "ppb" is actually 1.67 mg/m³
          {
            datetime: { utc, local: utc },
            value: 1.67,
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
    expect(data?.isStale).toBe(false);
    const co = data?.readings.find((r) => r.pollutant === "co");
    const no2 = data?.readings.find((r) => r.pollutant === "no2");
    expect(co?.concentration).toBe(1.67);
    expect(co?.unit).toBe("mg/m³");
    expect(no2?.concentration).toBeCloseTo(50 * 1.88, 2);
  });

  it("flags isStale=true when station data is older than STALE_READING_HOURS (e.g. 3h)", async () => {
    const utc = ageIso(3);
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/locations/10")) {
        return mockResponse({
          meta: { found: 1 },
          results: [
            {
              id: 10,
              name: "Stale Station",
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
            value: 90,
            sensorsId: 1,
            locationsId: 10,
            coordinates: { latitude: 28, longitude: 77 },
          },
          {
            datetime: { utc, local: utc },
            value: 130,
            sensorsId: 2,
            locationsId: 10,
            coordinates: { latitude: 28, longitude: 77 },
          },
          {
            datetime: { utc, local: utc },
            value: 22,
            sensorsId: 3,
            locationsId: 10,
            coordinates: { latitude: 28, longitude: 77 },
          },
        ],
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const data = await fetchOpenAQByIds([10], "Stale Station");
    expect(data?.isStale).toBe(true);
  });

  it("excludes null, negative, and >6h expired readings cleanly", async () => {
    const fresh = ageIso(0.5);
    const expired = ageIso(8);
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
                {
                  id: 2,
                  name: "pm10",
                  parameter: { id: 1, name: "pm10", units: "µg/m³", displayName: "PM10" },
                },
                {
                  id: 3,
                  name: "no2",
                  parameter: { id: 15, name: "no2", units: "µg/m³", displayName: "NO2" },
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
            datetime: { utc: fresh, local: fresh },
            value: null,
            sensorsId: 1,
            locationsId: 1,
            coordinates: { latitude: 28, longitude: 77 },
          },
          {
            datetime: { utc: fresh, local: fresh },
            value: -10,
            sensorsId: 2,
            locationsId: 1,
            coordinates: { latitude: 28, longitude: 77 },
          },
          {
            datetime: { utc: expired, local: expired },
            value: 50,
            sensorsId: 3,
            locationsId: 1,
            coordinates: { latitude: 28, longitude: 77 },
          },
        ],
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    expect(await fetchOpenAQByIds([1], "Test Station")).toBeUndefined();
  });

  it("returns undefined cleanly on missing API key or network failure", async () => {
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
});
