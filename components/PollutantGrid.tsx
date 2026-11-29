import type { ReactElement } from "react";
import type { PollutantReading, SubIndexMap } from "../types/aqi";
import { PollutantCard } from "./PollutantCard";

interface PollutantGridProps {
  readings: PollutantReading[];
  subIndices: SubIndexMap;
}

/**
 * Responsive grid of PollutantCards, one per pollutant that has both a
 * concentration reading and a computed sub-index.
 *
 * @param readings   - Raw pollutant concentration readings from the API
 * @param subIndices - Computed NAQI sub-indices keyed by pollutant
 * @returns Responsive grid of PollutantCard elements
 */
export function PollutantGrid({ readings, subIndices }: PollutantGridProps): ReactElement {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
      {readings.map((reading) => {
        const subIndex = subIndices[reading.pollutant];
        if (subIndex === undefined) return null;
        return (
          <PollutantCard
            key={reading.pollutant}
            pollutant={reading.pollutant}
            concentration={reading.concentration}
            subIndex={subIndex}
          />
        );
      })}
    </div>
  );
}
