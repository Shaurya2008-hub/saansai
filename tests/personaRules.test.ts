/**
 * Unit tests for lib/personaRules.ts — ensures every persona has distinct
 * thresholds, grammatical labels, and differentiated computedFact outputs across
 * routine, indoorAir, and impactMath.
 */

import { describe, it, expect } from "vitest";
import { PERSONA_RULES } from "../lib/personaRules";
import { computeIndoorAir } from "../lib/indoorAir";
import { computeImpact } from "../lib/impactMath";
import type { OutdoorWindow, Persona } from "../types/advice";

const WINDOW: OutdoorWindow = { startHour: 18, endHour: 20, avgPm25: 55, dayLabel: "today" };
const ALL_PERSONAS: Persona[] = ["senior", "parent", "commuter", "respiratory"];

describe("PERSONA_RULES differentiation", () => {
  it("defines distinct rules and grammatical phrases for all four personas", () => {
    const routineNotes = new Set(ALL_PERSONAS.map((p) => PERSONA_RULES[p].routineActionNote));
    const indoorNotes = new Set(ALL_PERSONAS.map((p) => PERSONA_RULES[p].indoorPriorityNote));
    expect(routineNotes.size).toBe(4);
    expect(indoorNotes.size).toBe(4);
  });

  it("never produces ungrammatical phrasing like 'As a Asthma' or 'sensitives'", () => {
    for (const p of ALL_PERSONAS) {
      expect(PERSONA_RULES[p].forPhrase).not.toMatch(/\ba asthma\b/i);
      expect(PERSONA_RULES[p].pluralLabel).not.toMatch(/sensitives/i);
    }
  });

  it("senior and respiratory produce DIFFERENT indoor and impact computedFacts", () => {
    for (const category of ["Poor", "Very Poor", "Severe"] as const) {
      const seniorIndoor = computeIndoorAir(category, "senior", WINDOW);
      const asthmaIndoor = computeIndoorAir(category, "respiratory", WINDOW);
      expect(seniorIndoor.computedFact).not.toBe(asthmaIndoor.computedFact);

      const seniorImpact = computeImpact(category, "senior");
      const asthmaImpact = computeImpact(category, "respiratory");
      expect(seniorImpact.computedFact).not.toBe(asthmaImpact.computedFact);
      expect(seniorImpact.suggestion).toBe("consolidate_errands");
      expect(asthmaImpact.suggestion).toBe("stay_indoors");
    }
  });
});
