import type { ReactElement } from "react";
import type { AQICategory } from "../types/aqi";

interface AQICategoryBannerProps {
  category: AQICategory;
  color: string;
}

/**
 * Short health advisory text for each CPCB AQI category.
 * Phrasing follows CPCB's published health impact statements.
 */
const CATEGORY_ADVICE: Record<AQICategory, string> = {
  Good: "Air quality is satisfactory. Outdoor activities are safe for everyone.",
  Satisfactory:
    "Minor discomfort for unusually sensitive people. Most individuals can be active outdoors.",
  "Moderately Polluted":
    "Sensitive groups (children, elderly, those with respiratory conditions) may experience health effects. Reduce prolonged outdoor exertion.",
  Poor: "Everyone may begin to experience health effects. Sensitive groups should avoid outdoor activity.",
  "Very Poor":
    "Health alert — everyone should limit outdoor activity. Sensitive groups should remain indoors.",
  Severe: "Emergency conditions. Everyone should avoid all outdoor physical activity.",
};

/**
 * Full-width banner showing the AQI category name and health advisory,
 * with a high-contrast dark heading paired with the official CPCB color accent.
 *
 * @param category - CPCB AQI category name
 * @param color    - Official CPCB hex color for the category
 * @returns Status banner element showing category name, color dot, and health advisory
 */
export function AQICategoryBanner({ category, color }: AQICategoryBannerProps): ReactElement {
  return (
    <div
      className="rounded-xl px-5 py-4 flex flex-col gap-1"
      style={{ backgroundColor: `${color}22`, borderLeft: `4px solid ${color}` }}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <p className="text-sm font-bold text-gray-900 flex items-center gap-2">
        <span
          className="inline-block w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
          style={{ backgroundColor: color }}
          aria-hidden="true"
        />
        <span>{category}</span>
      </p>
      <p className="text-sm text-gray-800 leading-relaxed">{CATEGORY_ADVICE[category]}</p>
    </div>
  );
}
