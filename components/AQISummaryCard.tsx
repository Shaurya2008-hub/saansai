"use client";

/**
 * AQISummaryCard — renders the live AQI gauge, category banner, source badge,
 * and per-pollutant breakdown grid for the selected city.
 */

import type { ReactElement } from "react";
import type { AQIApiResponse } from "../types/aqi";
import { AQIGauge } from "./AQIGauge";
import { AQICategoryBanner } from "./AQICategoryBanner";
import { SourceBadge } from "./SourceBadge";
import { PollutantGrid } from "./PollutantGrid";

interface AQISummaryCardProps {
  /** Display name of the selected city. */
  cityName: string;
  /** Resolved NAQI API response payload. */
  data: AQIApiResponse;
}

/**
 * Renders the primary AQI overview card and pollutant sub-index grid.
 *
 * @param cityName - Selected city display name
 * @param data     - Live AQI data from GET /api/aqi
 * @returns Summary card and pollutant grid element
 */
export function AQISummaryCard({ cityName, data }: AQISummaryCardProps): ReactElement {
  return (
    <div className="flex flex-col gap-5">
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 flex flex-col sm:flex-row items-center gap-6">
        <AQIGauge aqi={data.aqi} color={data.color} category={data.category} />
        <div className="flex flex-col gap-3 flex-1 w-full min-w-0">
          <h2 className="text-lg font-bold text-gray-900">{cityName}</h2>
          <AQICategoryBanner category={data.category} color={data.color} />
          <SourceBadge
            source={data.source}
            stationName={data.stationName}
            timestamp={data.timestamp}
            isStale={data.isStale}
          />
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <h3 className="text-xs font-semibold text-gray-600 uppercase tracking-widest">
          Pollutant Breakdown
        </h3>
        <PollutantGrid readings={data.readings} subIndices={data.subIndices} />
      </div>
    </div>
  );
}
