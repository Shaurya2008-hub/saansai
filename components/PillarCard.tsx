/**
 * PillarCard — renders one advice pillar with a clear visual distinction between
 * the computed fact (always deterministic) and the AI/rule-based guidance text.
 *
 * Layout:
 *   ┌─────────────────────────────────┐
 *   │  Pillar title                   │
 *   │  ┌─ 📊 Computed Fact ──────┐   │
 *   │  │  deterministic text     │   │
 *   │  └─────────────────────────┘   │
 *   │  ┌─ ✨ AI Guidance ────────┐   │
 *   │  │  Gemini-phrased text    │   │  ← blue tint
 *   │  └─────────────────────────┘   │
 *   └─────────────────────────────────┘
 *
 * When isAiGenerated is false, the bottom band is amber ("📋 Rule-based Guidance")
 * so evaluators can immediately see which path was taken.
 */

import type { ReactElement } from "react";
import type { PillarAdvice } from "../types/advice";

/** Display metadata for each pillar. */
const PILLAR_META: Record<PillarAdvice["pillar"], { title: string; icon: string }> = {
  routine: { title: "Low-Emission Routine", icon: "🚶" },
  indoor: { title: "Indoor Air Quality", icon: "🏠" },
  impact: { title: "Sustainable Impact", icon: "🌱" },
};

interface PillarCardProps {
  /** The advice pillar to render. */
  advice: PillarAdvice;
}

/**
 * Single advice pillar card.
 * Visually separates the deterministic computedFact from the AI/rule-based guidance.
 *
 * @param advice - PillarAdvice containing computed facts and guidance text
 * @returns Pillar recommendation card with separated fact and guidance panels
 */
export function PillarCard({ advice }: PillarCardProps): ReactElement {
  const { pillar, computedFact, aiGuidance, isAiGenerated } = advice;
  const { title, icon } = PILLAR_META[pillar];

  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
      {/* Card header */}
      <div className="px-4 pt-4 pb-2">
        <h4 className="font-semibold text-gray-800 text-sm">
          <span role="img" aria-hidden="true" className="mr-1.5">
            {icon}
          </span>
          {title}
        </h4>
      </div>

      {/* Computed fact — deterministic, never AI-generated */}
      <div className="mx-4 mb-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
          📊 Computed Fact
        </p>
        <p className="text-sm text-gray-800 leading-relaxed">{computedFact}</p>
      </div>

      {/* AI guidance or rule-based guidance — visually differentiated */}
      <div
        className={`mx-4 mb-4 p-3 rounded-lg border ${
          isAiGenerated ? "bg-blue-50 border-blue-200" : "bg-amber-50 border-amber-200"
        }`}
      >
        <p
          className={`text-xs font-semibold uppercase tracking-wide mb-1 ${
            isAiGenerated ? "text-blue-600" : "text-amber-600"
          }`}
        >
          {isAiGenerated ? "✨ AI Guidance (Gemini)" : "📋 Rule-based Guidance"}
        </p>
        <p className="text-sm text-gray-800 leading-relaxed">{aiGuidance}</p>
      </div>
    </div>
  );
}
