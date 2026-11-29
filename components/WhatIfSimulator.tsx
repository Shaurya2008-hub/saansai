"use client";

/**
 * WhatIfSimulator — isolated "What If..." scenario explorer.
 *
 * Strictly isolated from live dashboard state: never alters the live gauge,
 * pollutant readings, source/timestamp badge, or live advice cards.
 */

import { useState } from "react";
import type { ReactElement } from "react";
import type { AQIApiResponse } from "../types/aqi";
import type { AdviceFetchState, OutdoorWindow, Persona } from "../types/advice";
import {
  compareCommuteScenarios,
  MAX_SPIKE_OFFSET,
  MIN_SPIKE_OFFSET,
  simulateSmogSpike,
} from "../lib/whatIfMath";
import type { CommuteComparisonResult, CommuteScenario } from "../lib/whatIfMath";
import { useSimulatedAdvice } from "../hooks/useSimulatedAdvice";
import { PillarCard } from "./PillarCard";

/** Step increment for the smog spike range slider. */
const SLIDER_STEP = 10;

interface WhatIfSimulatorProps {
  liveData: AQIApiResponse;
  outdoorWindow: OutdoorWindow;
  persona: Persona;
  cityName: string;
}

/** Renders the smog spike range slider and live vs simulated AQI readout. */
function SmogSliderBox({
  spikeOffset,
  onChange,
  liveAqi,
  liveCategory,
  simAqi,
  simCategory,
  simColor,
}: {
  spikeOffset: number;
  onChange: (value: number) => void;
  liveAqi: number;
  liveCategory: string;
  simAqi: number;
  simCategory: string;
  simColor: string;
}): ReactElement {
  return (
    <div className="p-4 bg-white rounded-xl border border-indigo-200 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="smog-spike-slider" className="text-sm font-semibold text-gray-800">
          Simulate particulate smog spike (PM2.5 / PM10 offset)
        </label>
        <span className="text-sm font-bold text-indigo-900">+{spikeOffset} AQI</span>
      </div>
      <input
        id="smog-spike-slider"
        type="range"
        min={MIN_SPIKE_OFFSET}
        max={MAX_SPIKE_OFFSET}
        step={SLIDER_STEP}
        value={spikeOffset}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label="Simulated particulate smog spike offset in AQI points"
        aria-valuemin={MIN_SPIKE_OFFSET}
        aria-valuemax={MAX_SPIKE_OFFSET}
        aria-valuenow={spikeOffset}
        aria-valuetext={`+${spikeOffset} AQI, simulated ${simCategory} (${simAqi})`}
        className="w-full accent-indigo-600 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
      />
      <p className="text-xs text-gray-600">Advice re-runs only when the category changes.</p>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-700 pt-1">
        <span>
          Live NAQI: <strong>{liveAqi}</strong> ({liveCategory})
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold text-gray-900">
          <span
            className="inline-block w-2.5 h-2.5 rounded-full border border-black/15"
            style={{ backgroundColor: simColor }}
            aria-hidden="true"
          />
          Simulated NAQI: {simAqi} ({simCategory})
        </span>
      </div>
    </div>
  );
}

/** Renders the commute comparison metrics clearly showing both Car and Metro values. */
function CommuteMetricGrid({
  carMetrics,
  metroMetrics,
  activeMetrics,
}: {
  carMetrics: CommuteComparisonResult;
  metroMetrics: CommuteComparisonResult;
  activeMetrics: CommuteComparisonResult;
}): ReactElement {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
      <div className="p-2.5 bg-gray-50 rounded-lg border border-gray-200">
        <span className="text-gray-600 block">Weekly CO₂ comparison</span>
        <strong className="text-sm text-gray-900">
          Car: {carMetrics.weeklyCo2Kg} kg/wk &rarr; Metro 3x/wk: {metroMetrics.weeklyCo2Kg} kg/wk
        </strong>
      </div>
      <div className="p-2.5 bg-emerald-50 rounded-lg border border-emerald-200">
        <span className="text-emerald-800 block">Monthly CO₂ saved</span>
        <strong className="text-sm text-emerald-950">
          {activeMetrics.monthlyCo2SavedKg} kg CO₂/mo
        </strong>
      </div>
      <div className="p-2.5 bg-blue-50 rounded-lg border border-blue-200">
        <span className="text-blue-800 block">Avg PM2.5 exposure drop</span>
        <strong className="text-sm text-blue-950">{activeMetrics.pm25ReductionPct}%</strong>
      </div>
    </div>
  );
}

/** Renders the commute mode comparison toggle and computed emission metrics. */
function CommuteComparisonBox({
  scenario,
  onSelect,
}: {
  scenario: CommuteScenario;
  onSelect: (next: CommuteScenario) => void;
}): ReactElement {
  const carMetrics = compareCommuteScenarios("car_daily");
  const metroMetrics = compareCommuteScenarios("metro_3x_week");
  const activeMetrics = scenario === "metro_3x_week" ? metroMetrics : carMetrics;

  return (
    <div className="p-4 bg-white rounded-xl border border-indigo-200 flex flex-col gap-3">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <p
          id="commute-scenario-label"
          className="text-xs font-semibold text-gray-700 uppercase tracking-wide"
        >
          Commute Comparison (Hypothetical)
        </p>
        <div role="radiogroup" aria-labelledby="commute-scenario-label" className="flex gap-2">
          <button
            type="button"
            role="radio"
            aria-checked={scenario === "car_daily"}
            onClick={() => onSelect("car_daily")}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-1 ${
              scenario === "car_daily"
                ? "bg-indigo-600 text-white"
                : "bg-gray-100 text-gray-800 hover:bg-gray-200"
            }`}
          >
            Current: Car (5d/wk)
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={scenario === "metro_3x_week"}
            onClick={() => onSelect("metro_3x_week")}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-1 ${
              scenario === "metro_3x_week"
                ? "bg-indigo-600 text-white"
                : "bg-gray-100 text-gray-800 hover:bg-gray-200"
            }`}
          >
            What if: Metro 3x/wk
          </button>
        </div>
      </div>
      <CommuteMetricGrid
        carMetrics={carMetrics}
        metroMetrics={metroMetrics}
        activeMetrics={activeMetrics}
      />
    </div>
  );
}

/** Renders simulated advice status and hypothetical PillarCards when category changes. */
function SimulatedAdviceBody({
  spikeOffset,
  categoryChanged,
  simAqi,
  simCategory,
  simAdvice,
}: {
  spikeOffset: number;
  categoryChanged: boolean;
  simAqi: number;
  simCategory: string;
  simAdvice: AdviceFetchState;
}): ReactElement | null {
  if (spikeOffset > 0 && !categoryChanged) {
    return (
      <p className="text-xs text-indigo-900 bg-white/80 rounded-lg px-3 py-2 border border-indigo-200">
        Simulated AQI ({simAqi}) stays within <strong>{simCategory}</strong> — live advice above
        still applies. Slide further to cross into the next CPCB category and trigger updated
        guidance.
      </p>
    );
  }
  if (simAdvice.status === "loading") {
    return (
      <div className="flex items-center gap-2 text-xs text-indigo-800 py-2" role="status">
        <div className="w-4 h-4 rounded-full border-2 border-indigo-200 border-t-indigo-600 animate-spin" />
        Updating advice for simulated {simCategory} conditions…
      </div>
    );
  }
  if (simAdvice.status === "error") {
    return (
      <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
        {simAdvice.message}
      </p>
    );
  }
  if (simAdvice.status === "success") {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-xs font-semibold text-indigo-900 uppercase tracking-wide">
          Simulated Advice ({simCategory} — Hypothetical)
        </p>
        {simAdvice.data.pillars.map((pillar) => (
          <PillarCard key={`sim-${pillar.pillar}`} advice={pillar} />
        ))}
      </div>
    );
  }
  return null;
}

/**
 * Interactive What-If Simulator panel.
 *
 * @param liveData      - Read-only live AQI payload (never mutated)
 * @param outdoorWindow - Computed best outdoor window
 * @param persona       - Active persona profile
 * @param cityName      - Active city name
 * @returns Isolated hypothetical scenario panel
 */
export function WhatIfSimulator({
  liveData,
  outdoorWindow,
  persona,
  cityName,
}: WhatIfSimulatorProps): ReactElement {
  const [spikeOffset, setSpikeOffset] = useState<number>(MIN_SPIKE_OFFSET);
  const [commuteScenario, setCommuteScenario] = useState<CommuteScenario>("metro_3x_week");

  const simulated = simulateSmogSpike(liveData.subIndices, liveData.category, spikeOffset);
  const simAqi = simulated.ok ? simulated.aqi : liveData.aqi;
  const simCategory = simulated.ok ? simulated.category : liveData.category;
  const simColor = simulated.ok ? simulated.color : liveData.color;
  const categoryChanged = simulated.ok && simulated.categoryChanged;
  const simAdvice = useSimulatedAdvice(simulated, spikeOffset, outdoorWindow, persona, cityName);

  return (
    <div className="bg-indigo-50/70 rounded-2xl border-2 border-dashed border-indigo-300 p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="inline-block text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-900 mb-1">
            🧪 Hypothetical What-If Simulator (Not Live Data)
          </span>
          <h3 className="text-base font-bold text-gray-900">
            Test a smog spike or commute switch for {cityName}
          </h3>
        </div>
        {spikeOffset > 0 && (
          <button
            type="button"
            onClick={() => setSpikeOffset(MIN_SPIKE_OFFSET)}
            className="text-xs font-medium px-3 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-800 hover:bg-indigo-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
          >
            Reset Spike (+0)
          </button>
        )}
      </div>

      <SmogSliderBox
        spikeOffset={spikeOffset}
        onChange={setSpikeOffset}
        liveAqi={liveData.aqi}
        liveCategory={liveData.category}
        simAqi={simAqi}
        simCategory={simCategory}
        simColor={simColor}
      />
      <CommuteComparisonBox scenario={commuteScenario} onSelect={setCommuteScenario} />
      <SimulatedAdviceBody
        spikeOffset={spikeOffset}
        categoryChanged={categoryChanged}
        simAqi={simAqi}
        simCategory={simCategory}
        simAdvice={simAdvice}
      />
    </div>
  );
}
