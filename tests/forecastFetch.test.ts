/**
 * Unit tests for lib/forecastFetch.ts with mocked fetch responses.
 * Covers IST dateStr + hour parsing, null/negative exclusion, and error handling.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchHourlyPm25Forecast } from "../lib/forecastFetch";

function mockResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body,
  } as Response;
}

describe("lib/forecastFetch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("parses IST dateStr/hour entries and ignores null or negative values", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        mockResponse({
          hourly: {
            time: ["2026-11-29T18:00", "2026-11-29T19:00", "2026-11-29T20:00", "2026-11-30T06:00"],
            pm2_5: [55.2, null, -5, 42.1],
          },
        }),
      ),
    );

    const entries = await fetchHourlyPm25Forecast(28.61, 77.2);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ dateStr: "2026-11-29", hour: 18, pm25: 55.2 });
    expect(entries[1]).toMatchObject({ dateStr: "2026-11-30", hour: 6, pm25: 42.1 });
  });

  it("returns empty array on HTTP failure or network exception", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => mockResponse({}, false, 503)),
    );
    expect(await fetchHourlyPm25Forecast(28.61, 77.2)).toEqual([]);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );
    expect(await fetchHourlyPm25Forecast(28.61, 77.2)).toEqual([]);
  });
});
