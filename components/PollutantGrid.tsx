import type { ReactElement } from "react";
import type { PollutantReading, SubIndexMap } from "../types/aqi";
import { ALL_POLLUTANTS } from "../lib/constants";
import { PollutantCard } from "./PollutantCard";

interface PollutantGridProps {
  readings: PollutantReading[];
  subIndices: SubIndexMap;
}

/**
 * Responsive grid rendering all seven CPCB criteria pollutants.
 * Available pollutants display measured concentrations and sub-indices;
 * missing pollutants explicitly display "No data" rather than 0.
 *
 * @param readings   - Raw pollutant concentration readings from the API
 * @param subIndices - Computed NAQI sub-indices keyed by pollutant
 * @returns Responsive grid of PollutantCard elements
 */
export function PollutantGrid({ readings, subIndices }: PollutantGridProps): ReactElement {
  const readingByPollutant = new Map(readings.map((r) => [r.pollutant, r]));

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
      {ALL_POLLUTANTS.map((pollutant) => {
        const reading = readingByPollutant.get(pollutant);
        const subIndex = subIndices[pollutant];
        return (
          <PollutantCard
            key={pollutant}
            pollutant={pollutant}
            concentration={reading ? reading.concentration : null}
            subIndex={subIndex}
          />
        );
      })}
    </div>
  );
}
