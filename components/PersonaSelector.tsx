"use client";

/**
 * PersonaSelector — accessible radiogroup for switching user health profiles.
 * Supports mouse click, Tab focus, and Left/Right/Up/Down arrow-key cycling.
 */

import type { KeyboardEvent, ReactElement } from "react";
import type { Persona } from "../types/advice";
import { PERSONA_LABELS } from "../types/advice";

/** Ordered list of all supported personas. */
const PERSONAS: Persona[] = ["senior", "parent", "commuter", "respiratory"];

/** Emoji icon for each persona. */
const PERSONA_ICONS: Record<Persona, string> = {
  senior: "🧓",
  parent: "👨‍👧",
  commuter: "🚌",
  respiratory: "🫁",
};

interface PersonaSelectorProps {
  selectedPersona: Persona;
  onPersonaSelect: (persona: Persona) => void;
}

/**
 * Handles Left/Right/Up/Down arrow navigation across the persona options.
 *
 * @param event         - Keyboard event from a persona radio button
 * @param index         - Index of the focused persona in PERSONAS
 * @param onPersonaSelect - Selection callback
 */
function handleRadioKeyDown(
  event: KeyboardEvent<HTMLButtonElement>,
  index: number,
  onPersonaSelect: (persona: Persona) => void,
): void {
  const isNext = event.key === "ArrowRight" || event.key === "ArrowDown";
  const isPrev = event.key === "ArrowLeft" || event.key === "ArrowUp";
  if (!isNext && !isPrev) return;

  event.preventDefault();
  const delta = isNext ? 1 : -1;
  const nextIndex = (index + delta + PERSONAS.length) % PERSONAS.length;
  const nextPersona = PERSONAS[nextIndex];
  if (nextPersona) onPersonaSelect(nextPersona);
}

/**
 * Accessible persona selector row using WAI-ARIA radiogroup semantics.
 *
 * @param selectedPersona - Currently active persona
 * @param onPersonaSelect - Callback fired when a persona is chosen
 * @returns Accessible radiogroup element for selecting a health profile
 */
export function PersonaSelector({
  selectedPersona,
  onPersonaSelect,
}: PersonaSelectorProps): ReactElement {
  return (
    <div className="flex flex-col gap-2">
      <p
        id="persona-group-label"
        className="text-xs font-semibold text-gray-600 uppercase tracking-widest"
      >
        Your Profile
      </p>
      <div role="radiogroup" aria-labelledby="persona-group-label" className="flex flex-wrap gap-2">
        {PERSONAS.map((persona, index) => (
          <button
            key={persona}
            type="button"
            role="radio"
            aria-checked={selectedPersona === persona}
            aria-label={`Select profile: ${PERSONA_LABELS[persona]}`}
            onClick={() => onPersonaSelect(persona)}
            onKeyDown={(e) => handleRadioKeyDown(e, index, onPersonaSelect)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${
              selectedPersona === persona
                ? "bg-blue-600 text-white shadow-sm"
                : "bg-gray-100 text-gray-800 hover:bg-gray-200"
            }`}
          >
            <span role="img" aria-hidden="true">
              {PERSONA_ICONS[persona]}
            </span>
            {PERSONA_LABELS[persona]}
          </button>
        ))}
      </div>
    </div>
  );
}
