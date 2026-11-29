"use client";

/**
 * Custom hook encapsulating SaansAI dashboard state and data fetching:
 * parallel AQI + forecast fetches on city change (with AbortController), and
 * advice fetches when AQI data, outdoor window, or persona changes.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import type { AQIApiError, AQIApiResponse } from "../types/aqi";
import type {
  AdviceApiError,
  AdviceFetchState,
  AdviceResponse,
  OutdoorWindow,
  Persona,
} from "../types/advice";
import { DEFAULT_OUTDOOR_WINDOW } from "../lib/bestOutdoorWindow";

/** Discriminated union for the AQI fetch lifecycle. */
export type AQIFetchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; data: AQIApiResponse }
  | { status: "error"; message: string };

/** State and callbacks returned by useSaansDashboard. */
export interface SaansDashboardState {
  fetchState: AQIFetchState;
  outdoorWindow: OutdoorWindow | null;
  adviceState: AdviceFetchState;
  retryAQI: () => void;
  retryAdvice: () => void;
}

/** Fetches live AQI JSON for one city inside try/catch with URL encoding. */
async function requestAQI(city: string, signal: AbortSignal): Promise<AQIFetchState | undefined> {
  try {
    const response = await fetch(`/api/aqi?city=${encodeURIComponent(city)}`, { signal });
    const json = (await response.json()) as AQIApiResponse | AQIApiError;
    if (!response.ok) {
      return { status: "error", message: (json as AQIApiError).error ?? "Unknown error." };
    }
    return { status: "success", data: json as AQIApiResponse };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") return undefined;
    return { status: "error", message: "Network error. Check your connection." };
  }
}

/** Fetches the deterministic outdoor window forecast for one city inside try/catch. */
async function requestForecast(city: string, signal: AbortSignal): Promise<OutdoorWindow> {
  try {
    const response = await fetch(`/api/forecast?city=${encodeURIComponent(city)}`, { signal });
    if (!response.ok) return DEFAULT_OUTDOOR_WINDOW;
    const json = (await response.json()) as { bestOutdoorWindow: OutdoorWindow };
    return json.bestOutdoorWindow;
  } catch {
    return DEFAULT_OUTDOOR_WINDOW;
  }
}

/** POSTs to /api/advice and converts the response to AdviceFetchState. */
async function requestAdvice(
  aqiData: AQIApiResponse,
  persona: Persona,
  bestWindow: OutdoorWindow,
  cityName: string,
  signal: AbortSignal,
): Promise<AdviceFetchState | undefined> {
  try {
    const response = await fetch("/api/advice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        aqi: aqiData.aqi,
        category: aqiData.category,
        subIndices: aqiData.subIndices,
        bestOutdoorWindow: bestWindow,
        persona,
        cityName,
      }),
    });
    const json = (await response.json()) as AdviceResponse | AdviceApiError;
    if (!response.ok) {
      return { status: "error", message: (json as AdviceApiError).error ?? "Advice unavailable." };
    }
    return { status: "success", data: json as AdviceResponse };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") return undefined;
    return { status: "error", message: "Network error. Could not load advice." };
  }
}

/**
 * Manages live AQI, forecast window, and personalised advice fetches.
 *
 * @param selectedCity    - Currently selected Indian city
 * @param selectedPersona - Currently selected user persona
 * @returns Live AQI state, outdoor window, advice state, and retry callbacks
 */
export function useSaansDashboard(
  selectedCity: string,
  selectedPersona: Persona,
): SaansDashboardState {
  const [fetchState, setFetchState] = useState<AQIFetchState>({ status: "idle" });
  const [outdoorWindow, setOutdoorWindow] = useState<OutdoorWindow | null>(null);
  const [adviceState, setAdviceState] = useState<AdviceFetchState>({ status: "idle" });
  const cityAbortRef = useRef<AbortController | null>(null);
  const adviceAbortRef = useRef<AbortController | null>(null);

  const loadCityData = useCallback(async (city: string): Promise<void> => {
    cityAbortRef.current?.abort();
    const controller = new AbortController();
    cityAbortRef.current = controller;

    setFetchState({ status: "loading" });
    setOutdoorWindow(null);
    setAdviceState({ status: "idle" });

    const [aqiResult, windowResult] = await Promise.all([
      requestAQI(city, controller.signal),
      requestForecast(city, controller.signal),
    ]);
    if (controller.signal.aborted || !aqiResult) return;
    setFetchState(aqiResult);
    setOutdoorWindow(windowResult);
  }, []);

  const loadAdvice = useCallback(
    async (data: AQIApiResponse, persona: Persona, win: OutdoorWindow, city: string) => {
      adviceAbortRef.current?.abort();
      const controller = new AbortController();
      adviceAbortRef.current = controller;

      setAdviceState({ status: "loading" });
      const next = await requestAdvice(data, persona, win, city, controller.signal);
      if (!controller.signal.aborted && next) setAdviceState(next);
    },
    [],
  );

  useEffect(() => {
    void loadCityData(selectedCity);
    return () => cityAbortRef.current?.abort();
  }, [selectedCity, loadCityData]);

  useEffect(() => {
    if (fetchState.status !== "success" || outdoorWindow === null) return;
    void loadAdvice(fetchState.data, selectedPersona, outdoorWindow, selectedCity);
    return () => adviceAbortRef.current?.abort();
  }, [fetchState, outdoorWindow, selectedPersona, loadAdvice, selectedCity]);

  const retryAQI = useCallback(() => void loadCityData(selectedCity), [selectedCity, loadCityData]);
  const retryAdvice = useCallback(() => {
    if (fetchState.status === "success" && outdoorWindow !== null) {
      void loadAdvice(fetchState.data, selectedPersona, outdoorWindow, selectedCity);
    }
  }, [fetchState, outdoorWindow, selectedPersona, selectedCity, loadAdvice]);

  return { fetchState, outdoorWindow, adviceState, retryAQI, retryAdvice };
}
