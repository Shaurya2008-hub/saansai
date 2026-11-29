import type { ReactElement } from "react";
import { MAX_AQI_VALUE } from "../lib/constants";

interface AQIGaugeProps {
  aqi: number;
  color: string;
  category: string;
}

/** SVG arc gauge layout constants. */
const GAUGE_CX = 100;
const GAUGE_CY = 100;
const GAUGE_RADIUS = 75;
const GAUGE_STROKE_WIDTH = 14;
const GAUGE_CIRCUMFERENCE = 2 * Math.PI * GAUGE_RADIUS;
const GAUGE_ARC_FRACTION = 0.75;
const GAUGE_TRACK_LENGTH = GAUGE_CIRCUMFERENCE * GAUGE_ARC_FRACTION;
const GAUGE_ROTATION_DEG = 135;

/** High-contrast stroke overrides so light CPCB hues (yellow/lime) achieve ≥3:1 non-text contrast. */
const ARC_CONTRAST_STROKES: Record<string, string> = {
  "Moderately Polluted": "#ca8a04",
  Satisfactory: "#65a30d",
};

/** Renders the background track and high-contrast value arc inside the SVG gauge. */
function GaugeArcs({
  strokeColor,
  filledLength,
}: {
  strokeColor: string;
  filledLength: number;
}): ReactElement {
  const transform = `rotate(${GAUGE_ROTATION_DEG}, ${GAUGE_CX}, ${GAUGE_CY})`;
  return (
    <>
      <circle
        cx={GAUGE_CX}
        cy={GAUGE_CY}
        r={GAUGE_RADIUS}
        fill="none"
        stroke="#d1d5db"
        strokeWidth={GAUGE_STROKE_WIDTH}
        strokeDasharray={`${GAUGE_TRACK_LENGTH} ${GAUGE_CIRCUMFERENCE - GAUGE_TRACK_LENGTH}`}
        strokeLinecap="round"
        transform={transform}
      />
      <circle
        cx={GAUGE_CX}
        cy={GAUGE_CY}
        r={GAUGE_RADIUS}
        fill="none"
        stroke={strokeColor}
        strokeWidth={GAUGE_STROKE_WIDTH}
        strokeDasharray={`${filledLength} ${GAUGE_CIRCUMFERENCE - filledLength}`}
        strokeLinecap="round"
        transform={transform}
      />
    </>
  );
}

/** Renders centered numeric AQI and unit labels inside the SVG gauge. */
function GaugeCenterText({ roundedAqi }: { roundedAqi: number }): ReactElement {
  return (
    <>
      <text
        x={GAUGE_CX}
        y={GAUGE_CY - 6}
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize="38"
        fontWeight="700"
        fill="#111827"
      >
        {roundedAqi}
      </text>
      <text
        x={GAUGE_CX}
        y={GAUGE_CY + 22}
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize="13"
        fill="#4b5563"
        letterSpacing="2"
      >
        AQI
      </text>
    </>
  );
}

/**
 * SVG arc gauge displaying the overall NAQI value and CPCB category label.
 *
 * @param aqi      - Overall NAQI value (0–500)
 * @param color    - Official CPCB hex color for the current category
 * @param category - Human-readable category name shown below the number
 * @returns Accessible SVG gauge figure with category caption
 */
export function AQIGauge({ aqi, color, category }: AQIGaugeProps): ReactElement {
  const clampedAQI = Math.max(0, Math.min(MAX_AQI_VALUE, aqi));
  const roundedAqi = Math.round(clampedAQI);
  const filledLength = (clampedAQI / MAX_AQI_VALUE) * GAUGE_TRACK_LENGTH;
  const strokeColor = ARC_CONTRAST_STROKES[category] ?? color;

  return (
    <div className="flex flex-col items-center gap-1 select-none">
      <svg
        viewBox="0 0 200 200"
        className="w-44 h-44"
        role="img"
        aria-label={`AQI gauge: ${roundedAqi}, ${category}`}
      >
        <GaugeArcs strokeColor={strokeColor} filledLength={filledLength} />
        <GaugeCenterText roundedAqi={roundedAqi} />
      </svg>
      <p className="text-sm font-semibold text-gray-700">{category}</p>
    </div>
  );
}
