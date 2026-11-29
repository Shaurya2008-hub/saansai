import type { ReactElement } from "react";
import type { DataSource } from "../types/aqi";

interface SourceBadgeProps {
  source: DataSource;
  stationName: string;
  /** ISO-8601 UTC timestamp of the most recent reading. */
  timestamp: string;
}

/** BCP 47 locale tag used for IST time formatting. */
const IST_LOCALE = "en-IN";

/** IANA timezone identifier for Indian Standard Time. */
const IST_TIMEZONE = "Asia/Kolkata";

/**
 * Formats an ISO-8601 UTC timestamp to HH:MM in Indian Standard Time.
 *
 * @param isoTimestamp - ISO-8601 UTC string from the API response
 */
function formatToIST(isoTimestamp: string): string {
  return new Date(isoTimestamp).toLocaleTimeString(IST_LOCALE, {
    timeZone: IST_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/**
 * Badge displaying the data source and formatted timestamp.
 * Renders as green (ground station) or amber (modeled data) to make
 * the distinction immediately visible.
 *
 * Display format: "Source: STATION_NAME — Updated HH:MM IST"
 *
 * @param source      - Data provider ("openaq" or "openmeteo")
 * @param stationName - Human-readable station or provider name
 * @param timestamp   - ISO-8601 UTC timestamp of the reading
 * @returns Status badge displaying data source and IST timestamp
 */
export function SourceBadge({ source, stationName, timestamp }: SourceBadgeProps): ReactElement {
  const time = formatToIST(timestamp);
  const isModeled = source === "openmeteo";

  return (
    <div
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium w-fit ${
        isModeled
          ? "bg-amber-50 text-amber-800 border border-amber-200"
          : "bg-green-50 text-green-800 border border-green-200"
      }`}
      title={
        isModeled
          ? "Modeled forecast data — no CPCB ground station was available"
          : "Live CPCB ground-station reading"
      }
      role="status"
      aria-label={`Data source: ${stationName}. Updated at ${time} IST`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
          isModeled ? "bg-amber-400" : "bg-green-400"
        }`}
        aria-hidden="true"
      />
      <span>
        Source:&nbsp;{stationName}&nbsp;&mdash;&nbsp;Updated&nbsp;{time}&nbsp;IST
      </span>
    </div>
  );
}
