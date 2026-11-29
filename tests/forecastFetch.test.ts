/**
 * Unit tests for lib/forecastFetch.ts with mocked fetch responses.
 * Covers hourly PM2.5 entry parsing, null/negative filtering, and error handling.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchHourlyPm25Forecast } from "../lib/forecastFetch";

function toIstHourString(offsetHours: number): { str: string; hour: number } {
  const target = new Date(Date.now() + offsetHours * 60 * 60 * 1000);
  const istMs = target.getTime() + 5.5 * 60 * 60 * 1000;
  const ist = new Date(istMs);
  const yyyy = ist.getUTCFullYear();
  const mm = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(ist.getUTCDate()).padStart(2, "0");
  const hh = String(ist.getUTCHours()).padStart(2, "0");
  return { str: `${yyyy}-${mm}-${dd}T${hh}:00`, hour: ist.getUTCHours() };
}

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

  it("parses valid future hourly PM2.5 entries and ignores null or negative values", async () => {
    const h1 = toIstHourString(1);
    const h2 = toIstHourString(2);
    const h3 = toIstHourString(3);
    const h4 = toIstHourString(4);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        mockResponse({
          hourly: {
            time: [h1.str, h2.str, h3.str, h4.str],
            pm2_5: [55.2, null, -5, 42.1],
          },
        }),
      ),
    );

    const entries = await fetchHourlyPm25Forecast(28.61, 77.2);
    expect(entries).toHaveLength(2);
    expect(entries[0]?.hour).toBe(h1.hour);
    expect(entries[0]?.pm25).toBe(55.2);
    expect(entries[1]?.hour).toBe(h4.hour);
    expect(entries[1]?.pm25).toBe(42.1);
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
