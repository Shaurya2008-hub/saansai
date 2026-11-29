import type { ReactElement } from "react";
import type { AQICategory, Pollutant } from "../types/aqi";
import { MAX_AQI_VALUE, POLLUTANT_LABELS, POLLUTANT_UNITS } from "../lib/constants";
import { getAQICategory } from "../lib/aqiMath";

interface PollutantCardProps {
  pollutant: Pollutant;
  concentration: number;
  subIndex: number;
}

/** Categories whose official CPCB background hex (#af2d24) passes WCAG AA with white text. */
const WHITE_TEXT_CATEGORIES: ReadonlySet<AQICategory> = new Set(["Severe"]);

/**
 * Card displaying one pollutant's measured concentration, computed sub-index,
 * CPCB category name (so severity is never conveyed by color alone), and
 * an accessible progress bar.
 *
 * @param pollutant     - Pollutant identifier
 * @param concentration - Measured concentration (formatted to 1 decimal)
 * @param subIndex      - Computed NAQI sub-index (0–500)
 * @returns Accessible pollutant metric card
 */
export function PollutantCard({
  pollutant,
  concentration,
  subIndex,
}: PollutantCardProps): ReactElement {
  const { category, color } = getAQICategory(subIndex);
  const roundedSubIndex = Math.round(subIndex);
  const fillPct = `${(Math.min(subIndex, MAX_AQI_VALUE) / MAX_AQI_VALUE) * 100}%`;
  const pillTextClass = WHITE_TEXT_CATEGORIES.has(category) ? "text-white" : "text-gray-900";

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-col gap-2 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-gray-800">{POLLUTANT_LABELS[pollutant]}</span>
        <span
          className={`text-xs font-bold px-2.5 py-0.5 rounded-full shrink-0 ${pillTextClass}`}
          style={{ backgroundColor: color }}
          aria-label={`Sub-index ${roundedSubIndex}, category ${category}`}
        >
          {roundedSubIndex}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-gray-600">
          {concentration.toFixed(1)}&nbsp;{POLLUTANT_UNITS[pollutant]}
        </span>
        <span className="font-medium text-gray-700">{category}</span>
      </div>
      <div
        className="h-1.5 bg-gray-100 rounded-full overflow-hidden"
        role="progressbar"
        aria-valuenow={roundedSubIndex}
        aria-valuemin={0}
        aria-valuemax={MAX_AQI_VALUE}
        aria-label={`${POLLUTANT_LABELS[pollutant]} sub-index ${roundedSubIndex}, ${category}`}
      >
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: fillPct, backgroundColor: color }}
        />
      </div>
    </div>
  );
}
