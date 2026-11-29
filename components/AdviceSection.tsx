"use client";

/**
 * AdviceSection — renders the outdoor window badge and three pillar cards.
 * Uses aria-live="polite" so updated recommendations are announced cleanly.
 */

import type { ReactElement } from "react";
import type { AdviceFetchState, OutdoorWindow } from "../types/advice";
import { OutdoorWindowBadge } from "./OutdoorWindowBadge";
import { PillarCard } from "./PillarCard";

interface AdviceSectionProps {
  /** Best outdoor window computed from the PM2.5 forecast. */
  outdoorWindow: OutdoorWindow;
  /** Current state of the advice fetch. */
  adviceState: AdviceFetchState;
  /** Called when the user clicks "Try again" after an error. */
  onRetry: () => void;
}

/** Renders the advice loading spinner, error banner, or three pillar cards. */
function AdviceStatusBody({
  adviceState,
  onRetry,
}: {
  adviceState: AdviceFetchState;
  onRetry: () => void;
}): ReactElement {
  if (adviceState.status === "idle") {
    return (
      <p className="text-sm text-gray-500 text-center py-4">
        Select a profile above to load personalised advice.
      </p>
    );
  }
  if (adviceState.status === "loading") {
    return (
      <div className="flex justify-center py-8" aria-busy="true" aria-label="Loading advice">
        <div
          className="w-7 h-7 rounded-full border-4 border-blue-100 border-t-blue-600 animate-spin"
          role="status"
        />
      </div>
    );
  }
  if (adviceState.status === "error") {
    return (
      <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3">
        <span className="text-red-500 text-lg" role="img" aria-label="Error">
          ⚠️
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-sm text-red-800">{adviceState.message}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-2 text-xs text-red-700 underline hover:text-red-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {adviceState.data.pillars.map((pillar) => (
        <PillarCard key={pillar.pillar} advice={pillar} />
      ))}
    </div>
  );
}

/**
 * Advice section: outdoor window badge + three pillar cards.
 *
 * @param outdoorWindow - Computed best outdoor window for the city
 * @param adviceState   - Current advice fetch state (idle/loading/success/error)
 * @param onRetry       - Retry callback shown on error
 * @returns Personalised advice section element with aria-live="polite"
 */
export function AdviceSection({
  outdoorWindow,
  adviceState,
  onRetry,
}: AdviceSectionProps): ReactElement {
  return (
    <div className="flex flex-col gap-4" aria-live="polite" aria-atomic="false">
      <h3 className="text-xs font-semibold text-gray-600 uppercase tracking-widest">
        Personalised Recommendations
      </h3>
      <OutdoorWindowBadge outdoorWindow={outdoorWindow} />
      <AdviceStatusBody adviceState={adviceState} onRetry={onRetry} />
    </div>
  );
}
