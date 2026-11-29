"use client";

/**
 * Custom hook managing debounced /api/advice calls for simulated scenarios.
 * Only triggers a fetch when spikeOffset > 0 and the simulated AQI crosses
 * into a different CPCB category from the live reading.
 */

import { useState, useEffect } from "react";
import type { AQICategory, SubIndexMap } from "../types/aqi";
import type {
  AdviceApiError,
  AdviceFetchState,
  AdviceResponse,
  OutdoorWindow,
  Persona,
} from "../types/advice";
import type { SmogSimulationResult } from "../lib/whatIfMath";

/** Debounce delay (ms) before querying /api/advice for a simulated category shift. */
const SIM_ADVICE_DEBOUNCE_MS = 400;

/** Executes a single POST /api/advice call for simulated inputs inside try/catch. */
async function postSimulatedAdvice(
  aqi: number,
  category: AQICategory,
  subIndices: SubIndexMap,
  outdoorWindow: OutdoorWindow,
  persona: Persona,
  cityName: string,
  signal: AbortSignal,
): Promise<AdviceFetchState> {
  try {
    const response = await fetch("/api/advice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        aqi,
        category,
        subIndices,
        bestOutdoorWindow: outdoorWindow,
        persona,
        cityName,
      }),
    });
    const json = (await response.json()) as AdviceResponse | AdviceApiError;
    if (!response.ok) {
      return { status: "error", message: (json as AdviceApiError).error ?? "Simulation error." };
    }
    return { status: "success", data: json as AdviceResponse };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { status: "idle" };
    }
    return { status: "error", message: "Could not load simulated advice." };
  }
}

/**
 * Debounced hook returning simulated advice state when the simulated smog spike
 * crosses into a new CPCB category. Uses primitive dependencies so unrelated UI
 * toggles (such as commute comparison) never cancel or re-run the fetch.
 *
 * @param simulated     - Result of simulateSmogSpike
 * @param spikeOffset   - Current smog spike offset
 * @param outdoorWindow - Computed best outdoor window
 * @param persona       - Active persona profile
 * @param cityName      - Active city name
 * @returns Current AdviceFetchState for the simulated scenario
 */
export function useSimulatedAdvice(
  simulated: SmogSimulationResult,
  spikeOffset: number,
  outdoorWindow: OutdoorWindow,
  persona: Persona,
  cityName: string,
): AdviceFetchState {
  const [simAdvice, setSimAdvice] = useState<AdviceFetchState>({ status: "idle" });

  const canQuery = spikeOffset > 0 && simulated.ok && simulated.categoryChanged;
  const simAqi = simulated.ok ? simulated.aqi : 0;
  const simCategory = simulated.ok ? simulated.category : "Good";
  const subIndicesJson = JSON.stringify(simulated.ok ? simulated.subIndices : {});
  const { startHour, endHour, avgPm25 } = outdoorWindow;

  useEffect(() => {
    if (!canQuery) {
      setSimAdvice({ status: "idle" });
      return;
    }

    const controller = new AbortController();
    setSimAdvice({ status: "loading" });

    const subIndices = JSON.parse(subIndicesJson) as SubIndexMap;
    const windowPayload: OutdoorWindow = { startHour, endHour, avgPm25 };

    const timer = setTimeout(() => {
      void postSimulatedAdvice(
        simAqi,
        simCategory,
        subIndices,
        windowPayload,
        persona,
        cityName,
        controller.signal,
      ).then((next) => {
        if (!controller.signal.aborted) setSimAdvice(next);
      });
    }, SIM_ADVICE_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    canQuery,
    simAqi,
    simCategory,
    subIndicesJson,
    startHour,
    endHour,
    avgPm25,
    persona,
    cityName,
  ]);

  return simAdvice;
}
