"use client";

import { useState, useEffect, useRef } from "react";
import type { ChangeEvent, ReactElement } from "react";
import { QUICK_CITIES } from "../lib/constants";

interface CityPickerProps {
  selectedCity: string;
  onCitySelect: (city: string) => void;
}

/** Debounce delay in milliseconds before triggering a search-input query. */
const DEBOUNCE_MS = 500;

/** Minimum characters required before firing a debounced city search. */
const MIN_SEARCH_CHARS = 2;

/** Renders one-click quick city selection buttons. */
function QuickCityButtons({
  selectedCity,
  onSelect,
}: {
  selectedCity: string;
  onSelect: (city: string) => void;
}): ReactElement {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Quick city selection">
      {QUICK_CITIES.map((city) => (
        <button
          key={city}
          type="button"
          onClick={() => onSelect(city)}
          aria-pressed={selectedCity === city}
          aria-label={`Select city: ${city}`}
          className={`px-4 py-2 rounded-full text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${
            selectedCity === city
              ? "bg-blue-600 text-white shadow-sm"
              : "bg-gray-100 text-gray-800 hover:bg-gray-200"
          }`}
        >
          {city}
        </button>
      ))}
    </div>
  );
}

/**
 * City selector with one-click preset buttons and a debounced search input.
 *
 * @param selectedCity - Currently active city name (highlights the matching button)
 * @param onCitySelect - Callback invoked with the new city name on selection
 * @returns City selection control group and accessible search input
 */
export function CityPicker({ selectedCity, onCitySelect }: CityPickerProps): ReactElement {
  const [inputValue, setInputValue] = useState("");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  function handleInputChange(e: ChangeEvent<HTMLInputElement>): void {
    const value = e.target.value;
    setInputValue(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (value.trim().length < MIN_SEARCH_CHARS) return;
    debounceRef.current = setTimeout(() => onCitySelect(value.trim()), DEBOUNCE_MS);
  }

  function handlePresetClick(city: string): void {
    setInputValue("");
    onCitySelect(city);
  }

  return (
    <div className="flex flex-col gap-3">
      <QuickCityButtons selectedCity={selectedCity} onSelect={handlePresetClick} />
      <div>
        <label htmlFor="city-search-input" className="sr-only">
          Search for any Indian city
        </label>
        <input
          id="city-search-input"
          type="text"
          placeholder="Search any Indian city…"
          value={inputValue}
          onChange={handleInputChange}
          aria-label="Search for any Indian city"
          className="w-full px-4 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 placeholder-gray-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus:border-transparent"
        />
      </div>
    </div>
  );
}
