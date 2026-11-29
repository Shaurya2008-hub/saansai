/**
 * OutdoorWindowBadge — displays the computed best future outdoor activity window.
 * Clearly labels tomorrow's window when no future 2-hour window remains today.
 */

import type { ReactElement } from "react";
import type { OutdoorWindow } from "../types/advice";
import { formatOutdoorWindow } from "../lib/bestOutdoorWindow";

interface OutdoorWindowBadgeProps {
  /** The computed best outdoor window (from the forecast API). */
  outdoorWindow: OutdoorWindow;
}

/**
 * Best outdoor window badge.
 *
 * @param outdoorWindow - Outdoor window computed deterministically from the PM2.5 forecast
 * @returns Styled badge element displaying the IST time range and avg PM2.5
 */
export function OutdoorWindowBadge({ outdoorWindow }: OutdoorWindowBadgeProps): ReactElement {
  const rangeLabel = formatOutdoorWindow(outdoorWindow);
  const pm25Label =
    outdoorWindow.avgPm25 < 0
      ? "forecast unavailable"
      : `avg PM2.5: ${outdoorWindow.avgPm25} µg/m³`;
  const heading =
    outdoorWindow.dayLabel === "tomorrow"
      ? "No window left today — best window tomorrow"
      : "Best remaining outdoor window today";

  return (
    <div className="flex items-center gap-3 p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
      <span className="text-2xl" role="img" aria-label="Best outdoor window">
        🌿
      </span>
      <div>
        <p className="text-xs font-semibold text-emerald-800 uppercase tracking-wide">{heading}</p>
        <p className="text-sm font-bold text-emerald-950">
          {rangeLabel}
          <span className="font-normal text-emerald-800 ml-2">({pm25Label})</span>
        </p>
      </div>
    </div>
  );
}
