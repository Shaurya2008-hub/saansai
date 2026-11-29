# SaansAI — Urban Air Quality Assistant for Indian Cities

**SaansAI** is a Next.js (App Router) + TypeScript + Tailwind application built for PromptWars Challenge 6. It computes India's National Air Quality Index (**NAQI**) strictly from live raw pollutant concentrations using CPCB 2014 breakpoints, pairs those facts with deterministic health/indoor/impact engines, and uses Gemini (`gemini-2.5-flash`) strictly to phrase pre-computed numbers into persona-tailored guidance.

---

## Three Challenge 6 Pillars

1. **Low-Emission Routine**: Computes the lowest-PM2.5 contiguous 2-hour outdoor window deterministically from Open-Meteo's next-24h hourly PM2.5 forecast, paired with mask guidance (`NAQI > 100`).
2. **Indoor Air Quality**: Rule-based ventilation timing (`lib/indoorAir.ts`) driven by CPCB AQI category and user persona — never delegated to AI guesswork.
3. **Sustainable Alternatives + Impact**: Transparent CO₂ savings and personal PM2.5 exposure reductions (`lib/impactMath.ts`) computed from fixed `IMPACT_ASSUMPTIONS` constants, plus a **What-If Simulator** (`lib/whatIfMath.ts`) to test smog spikes (`+0` to `+150` AQI) or commute switches (`Metro 3x/week`).

---

## Architecture & Data Flow

```mermaid
flowchart TD
    UI[Dashboard UI: City + Persona + What-If Simulator] --> AQI_API[GET /api/aqi]
    UI --> FC_API[GET /api/forecast]
    UI --> ADV_API[POST /api/advice]

    AQI_API --> OpenAQ[OpenAQ v3 Ground Stations\nX-API-Key Header]
    OpenAQ -- Fresh >=3 pollutants\nincl. PM2.5/PM10 --> Math[lib/aqiMath.ts\nCPCB 2014 NAQI Engine]
    OpenAQ -- Missing / Stale --> OpenMeteo[Open-Meteo Fallback\nLabeled: Open-Meteo modeled]
    OpenMeteo --> Math

    FC_API --> Forecast[Open-Meteo 24h Hourly PM2.5] --> Window[lib/bestOutdoorWindow.ts]

    ADV_API --> Cache[(10-min In-Memory Cache\ncity :: persona :: category)]
    ADV_API --> Indoor[lib/indoorAir.ts\nDeterministic Rules]
    ADV_API --> Impact[lib/impactMath.ts\nIMPACT_ASSUMPTIONS]
    Indoor --> Gemini[lib/gemini.ts\ngemini-2.5-flash]
    Impact --> Gemini
    Window --> Gemini
    Gemini -- Failure / No Key --> Fallback[Rule-Based Fallback\nisAiGenerated: false]
    Gemini -- Success --> Response[PillarCard:\nComputed Fact + AI Guidance]
    Fallback --> Response
```

### Strict Fact vs AI Separation

- **Computed Facts** (`aqi`, `category`, `subIndices`, `bestOutdoorWindow`, `indoorAir`, `impactMath`, `What-If` metrics) are computed deterministically in TypeScript.
- **Gemini (`gemini-2.5-flash`)** receives only pre-computed values and rephrases them into clear guidance; each card visually distinguishes **`📊 Computed Fact`** from **`✨ AI Guidance (Gemini)`** (`isAiGenerated: true`) or **`📋 Rule-based Guidance`** (`isAiGenerated: false`).
- **What-If Isolation**: Simulated smog spikes run through `computeOverallAQI` and `getAQICategory` in `lib/aqiMath.ts` and never mutate the live reading or its `Source: ... — Updated HH:MM IST` badge.

---

## Data Provenance & CPCB Notes

- **Primary Source — OpenAQ v3 (Ground Stations)**: Uses `GET /v3/locations/{id}` (sensor metadata) + `GET /v3/locations/{id}/latest` with `X-API-Key`, unit-normalized to CPCB units (`µg/m³`, and `mg/m³` for CO) with a 6-hour freshness window to reflect CPCB hourly averaging + ingestion lag.
- **Fallback Source — Open-Meteo (Modeled)**: Used only when OpenAQ lacks ≥3 fresh pollutant readings (including PM2.5 or PM10). Always labeled **`Source: Open-Meteo (modeled) — Updated HH:MM IST`** in amber.
- **CPCB Severe Category Upper-Bound Sentinels**: CPCB's 2014 NAQI notification leaves the **Severe (401–500)** category open-ended with no published upper concentration bound. As documented in `lib/aqiMath.ts`, `CPCB_BREAKPOINTS` defines finite upper sentinel bounds (`380 µg/m³` PM2.5, `510 µg/m³` PM10, `800 µg/m³` NO₂, `1000 µg/m³` O₃, `2100 µg/m³` SO₂, `50 mg/m³` CO, `2400 µg/m³` NH₃) solely so the linear interpolation formula remains bounded; readings above those sentinels saturate to **AQI 500**.

---

## Setup & Commands

### 1. Environment Variables (`.env.local`)

```env
OPENAQ_API_KEY=your_openaq_v3_api_key
GEMINI_API_KEY=your_google_ai_studio_api_key
```

> If `GEMINI_API_KEY` is omitted or rate-limited, `/api/advice` automatically falls back to deterministic rule-based text (`isAiGenerated: false`) without crashing.

### 2. Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### 3. Quality, Type-Check, Tests, and Production Build

```bash
npm run type-check   # tsc --noEmit
npm run lint         # eslint . --max-warnings=0 (includes jsx-a11y/recommended)
npm test             # vitest run (aqiMath, indoorAir, impactMath, bestOutdoorWindow, whatIfMath)
npm run build        # next build
```

---

## Evaluator Quick-Test Scenarios

Try these three combinations in the live UI (`http://localhost:3000`) to verify all pillars, personas, and What-If behavior:

1. **Delhi + Working Commuter**
   - **City:** Click `Delhi` (verifies OpenAQ CPCB station resolution, e.g., _Sirifort, Delhi - CPCB_).
   - **Persona:** Select `🚌 Working Commuter`.
   - **What-If Check:** Toggle `What if: Metro 3x/wk` to inspect monthly CO₂ saved and PM2.5 exposure drop; drag the smog spike slider until the simulated category crosses into `Severe` to trigger updated hypothetical `/api/advice` guidance without changing the live gauge.
2. **Mumbai + Senior Citizen**
   - **City:** Click `Mumbai`.
   - **Persona:** Select `🧓 Senior Citizen`.
   - **Check:** Verify the `Indoor Air Quality` card elevates precautions (`rescue medication` / tighter ventilation rules) and every pollutant card shows both numeric sub-index and CPCB category text.
3. **Kolkata + Parent with Young Kids**
   - **City:** Click `Kolkata`.
   - **Persona:** Select `👨‍👧 Parent with Young Kids`.
   - **Check:** Verify the best 2-hour outdoor window badge (`🌿 Best outdoor window today`) anchors the routine and indoor guidance, and confirm keyboard-only navigation (`Tab`, `ArrowLeft`/`ArrowRight` on persona radio buttons, `ArrowRight` on the What-If slider).
