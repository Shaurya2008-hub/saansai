import type { ReactElement } from "react";
import type { DataSource } from "../types/aqi";
import { STALE_READING_HOURS } from "../lib/constants";

interface SourceBadgeProps {
  source: DataSource;
  stationName: string;
  /** ISO-8601 UTC timestamp of the most recent reading. */
  timestamp: string;
  /** True when ground-station reading age exceeds STALE_READING_HOURS. */
  isStale?: boolean;
}

const IST_LOCALE = "en-IN";
const IST_TIMEZONE = "Asia/Kolkata";

/** Formats an ISO-8601 UTC timestamp to HH:MM in Indian Standard Time. */
function formatToIST(isoTimestamp: string): string {
  return new Date(isoTimestamp).toLocaleTimeString(IST_LOCALE, {
    timeZone: IST_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/**
 * Badge displaying the data source, staleness status, and formatted timestamp.
 * Display format: "Source: STATION_NAME — Updated HH:MM IST".
 *
 * @param source      - Data provider ("openaq" or "openmeteo")
 * @param stationName - Human-readable station or provider name
 * @param timestamp   - ISO-8601 UTC timestamp of the reading
 * @param isStale     - True when ground-station reading exceeds STALE_READING_HOURS
 * @returns Status badge displaying data source and IST timestamp
 */
export function SourceBadge({
  source,
  stationName,
  timestamp,
  isStale = false,
}: SourceBadgeProps): ReactElement {
  const time = formatToIST(timestamp);
  const isModeled = source === "openmeteo";
  const useAmber = isModeled || isStale;
  const staleNote = !isModeled && isStale ? ` (stale reading >${STALE_READING_HOURS}h)` : "";

  return (
    <div
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium w-fit ${
        useAmber
          ? "bg-amber-50 text-amber-900 border border-amber-300"
          : "bg-green-50 text-green-900 border border-green-200"
      }`}
      title={
        isModeled
          ? "Modeled forecast data — no CPCB ground station was available"
          : isStale
            ? `Ground-station reading is older than ${STALE_READING_HOURS} hours`
            : "Live CPCB ground-station reading"
      }
      role="status"
      aria-label={`Data source: ${stationName}. Updated at ${time} IST${staleNote}`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
          useAmber ? "bg-amber-500" : "bg-green-500"
        }`}
        aria-hidden="true"
      />
      <span>
        Source:&nbsp;{stationName}&nbsp;&mdash;&nbsp;Updated&nbsp;{time}&nbsp;IST{staleNote}
      </span>
    </div>
  );
}
