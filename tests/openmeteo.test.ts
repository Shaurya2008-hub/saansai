/**
 * Unit tests for lib/openmeteo.ts with mocked fetch responses.
 * Covers geocoding, modeled station labeling, CO unit conversion, and errors.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchOpenMeteo, geocodeCity } from "../lib/openmeteo";

function mockResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body,
  } as Response;
}

describe("lib/openmeteo", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("geocodes an Indian city and returns coordinates", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        mockResponse({
          results: [{ id: 1, name: "Pune", latitude: 18.52, longitude: 73.85, country_code: "IN" }],
        }),
      ),
    );

    const coords = await geocodeCity("Pune");
    expect(coords).toEqual({ lat: 18.52, lon: 73.85 });
  });

  it("returns undefined on geocoding miss or network error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => mockResponse({ results: [] })),
    );
    expect(await geocodeCity("UnknownCity")).toBeUndefined();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("timeout");
      }),
    );
    expect(await geocodeCity("Pune")).toBeUndefined();
  });

  it("parses modeled pollutant values, converts CO to mg/m³, and sets modeled label", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        mockResponse({
          latitude: 28.61,
          longitude: 77.2,
          timezone: "Asia/Kolkata",
          hourly_units: {
            pm2_5: "µg/m³",
            pm10: "µg/m³",
            nitrogen_dioxide: "µg/m³",
            ozone: "µg/m³",
            sulphur_dioxide: "µg/m³",
            carbon_monoxide: "µg/m³",
            ammonia: "µg/m³",
          },
          hourly: {
            time: ["2026-11-29T14:00", "2026-11-29T15:00"],
            pm2_5: [150, 180],
            pm10: [200, null],
            nitrogen_dioxide: [45, 50],
            ozone: [20, 22],
            sulphur_dioxide: [10, 12],
            carbon_monoxide: [1500, 2000],
            ammonia: [null, null],
          },
        }),
      ),
    );

    const data = await fetchOpenMeteo(28.61, 77.2);
    expect(data).toBeDefined();
    expect(data?.source).toBe("openmeteo");
    expect(data?.stationName).toBe("Open-Meteo (modeled)");
    const pm10 = data?.readings.find((r) => r.pollutant === "pm10");
    const co = data?.readings.find((r) => r.pollutant === "co");
    expect(pm10?.concentration).toBe(200);
    expect(co?.concentration).toBe(2); // 2000 µg/m³ -> 2 mg/m³
  });

  it("returns undefined cleanly when Open-Meteo returns HTTP 500 or throws", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => mockResponse({}, false, 500)),
    );
    expect(await fetchOpenMeteo(28.61, 77.2)).toBeUndefined();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network error");
      }),
    );
    expect(await fetchOpenMeteo(28.61, 77.2)).toBeUndefined();
  });
});
