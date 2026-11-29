"use client";

import { useState } from "react";
import type { ReactElement } from "react";
import type { Persona } from "../types/advice";
import type { OutdoorWindow } from "../types/advice";
import { GEMINI_MODEL_ID } from "../lib/constants";
import { CityPicker } from "../components/CityPicker";
import { ErrorState } from "../components/ErrorState";
import { PersonaSelector } from "../components/PersonaSelector";
import { AdviceSection } from "../components/AdviceSection";
import { AQISummaryCard } from "../components/AQISummaryCard";
import { WhatIfSimulator } from "../components/WhatIfSimulator";
import { useSaansDashboard } from "../hooks/useSaansDashboard";
import type { AQIFetchState } from "../hooks/useSaansDashboard";
import type { AdviceFetchState } from "../types/advice";

/** City shown on initial load. */
const DEFAULT_CITY = "Delhi";

/** Default persona on initial load. */
const DEFAULT_PERSONA: Persona = "commuter";

/** Renders the main live data, advice, and What-If sections inside `<main>`. */
function MainDashboardContent({
  selectedCity,
  selectedPersona,
  fetchState,
  outdoorWindow,
  adviceState,
  retryAQI,
  retryAdvice,
}: {
  selectedCity: string;
  selectedPersona: Persona;
  fetchState: AQIFetchState;
  outdoorWindow: OutdoorWindow | null;
  adviceState: AdviceFetchState;
  retryAQI: () => void;
  retryAdvice: () => void;
}): ReactElement {
  return (
    <main id="main-content" className="flex flex-col gap-6">
      <section aria-label="Air quality data" aria-live="polite" aria-atomic="false">
        {fetchState.status === "loading" && (
          <div
            className="flex justify-center py-20"
            aria-busy="true"
            aria-label="Loading air quality data"
          >
            <div
              className="w-9 h-9 rounded-full border-4 border-blue-100 border-t-blue-600 animate-spin"
              role="status"
            />
          </div>
        )}
        {fetchState.status === "error" && (
          <ErrorState message={fetchState.message} onRetry={retryAQI} />
        )}
        {fetchState.status === "success" && (
          <AQISummaryCard cityName={selectedCity} data={fetchState.data} />
        )}
      </section>

      {fetchState.status === "success" && outdoorWindow !== null && (
        <>
          <section aria-label="Personalised advice">
            <AdviceSection
              outdoorWindow={outdoorWindow}
              adviceState={adviceState}
              onRetry={retryAdvice}
            />
          </section>
          <section aria-label="What-If scenario simulator">
            <WhatIfSimulator
              liveData={fetchState.data}
              outdoorWindow={outdoorWindow}
              persona={selectedPersona}
              cityName={selectedCity}
            />
          </section>
        </>
      )}
    </main>
  );
}

/**
 * SaansAI dashboard page.
 *
 * Uses semantic HTML landmarks (header, nav, main, footer) and delegates live
 * AQI, forecast window, and advice orchestration to useSaansDashboard.
 *
 * @returns Root dashboard page element
 */
export default function HomePage(): ReactElement {
  const [selectedCity, setSelectedCity] = useState<string>(DEFAULT_CITY);
  const [selectedPersona, setSelectedPersona] = useState<Persona>(DEFAULT_PERSONA);
  const { fetchState, outdoorWindow, adviceState, retryAQI, retryAdvice } = useSaansDashboard(
    selectedCity,
    selectedPersona,
  );

  return (
    <div className="min-h-screen bg-gray-50">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:bg-blue-600 focus:text-white focus:rounded-md focus:text-sm"
      >
        Skip to main content
      </a>

      <div className="max-w-4xl mx-auto px-4 py-8 flex flex-col gap-6">
        <header>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">🌬️&nbsp;SaansAI</h1>
          <p className="mt-1 text-sm text-gray-600">
            Real-time urban air quality for Indian cities — NAQI computed per CPCB&nbsp;2014
          </p>
        </header>

        <nav aria-label="City and profile controls" className="flex flex-col gap-5">
          <section aria-label="City selection">
            <CityPicker selectedCity={selectedCity} onCitySelect={setSelectedCity} />
          </section>
          <section aria-label="Persona selection">
            <PersonaSelector
              selectedPersona={selectedPersona}
              onPersonaSelect={setSelectedPersona}
            />
          </section>
        </nav>

        <MainDashboardContent
          selectedCity={selectedCity}
          selectedPersona={selectedPersona}
          fetchState={fetchState}
          outdoorWindow={outdoorWindow}
          adviceState={adviceState}
          retryAQI={retryAQI}
          retryAdvice={retryAdvice}
        />

        <footer className="text-xs text-center text-gray-500 border-t border-gray-200 pt-4">
          NAQI computed per CPCB 2014 breakpoints &middot; Data: OpenAQ v3 (ground stations) /
          Open-Meteo (modeled fallback) &middot; AI: Gemini{" "}
          <span className="font-mono">{GEMINI_MODEL_ID}</span> &middot; PromptWars Challenge 6
        </footer>
      </div>
    </div>
  );
}
