# SaansAI — Urban Air Quality Assistant for Indian Cities

**SaansAI** is a Next.js (App Router) + TypeScript + Tailwind application built for PromptWars Challenge 6. It computes India's National Air Quality Index (**NAQI**) strictly from live raw pollutant concentrations using CPCB 2014 breakpoints, pairs those facts with deterministic persona/indoor/impact engines, and uses Gemini (`gemini-2.5-flash`) strictly to rephrase pre-computed numbers into persona-tailored guidance.

---

## Three Challenge 6 Pillars

1. **Low-Emission Routine**: Computes the lowest-PM2.5 contiguous 2-hour **future** outdoor window explicitly in `Asia/Kolkata` (IST). If fewer than 2 future hours remain today, it states so and selects tomorrow's best window labelled `"tomorrow"`.
2. **Indoor Air Quality**: Rule-based ventilation timing (`lib/indoorAir.ts`) driven by CPCB AQI category and `PERSONA_RULES` — never delegated to AI guesswork.
3. **Sustainable Alternatives + Impact**: Persona-relevant CO₂ and PM2.5 exposure estimates (`lib/impactMath.ts`, using `IMPACT_ASSUMPTIONS` constants) plus an isolated **What-If Simulator** (`lib/whatIfMath.ts`).

---

## Architecture & Data Flow

```mermaid
flowchart TD
    UI[Dashboard UI: City + Persona + What-If Simulator] --> AQI_API[GET /api/aqi\nRate-limited]
    UI --> FC_API[GET /api/forecast]
    UI --> ADV_API[POST /api/advice\nRate-limited]

    AQI_API --> OpenAQ[OpenAQ v3 Ground Stations\nX-API-Key Header]
    OpenAQ -- Fresh <=6h, >=3 pollutants\nincl. PM2.5/PM10 --> Math[lib/aqiMath.ts\nCPCB 2014 NAQI Engine]
    OpenAQ -- Stale >6h / Missing --> OpenMeteo[Open-Meteo Fallback\nLabeled: Open-Meteo modeled]
    OpenMeteo --> Math

    FC_API --> Forecast[Open-Meteo 48h IST Hourly PM2.5] --> Window[lib/bestOutdoorWindow.ts\nFuture-only Asia/Kolkata]

    ADV_API --> Cache[(30-min In-Memory Cache\ncity :: category :: persona :: window)]
    ADV_API --> Rules[lib/personaRules.ts + indoorAir.ts + impactMath.ts]
    Rules --> Gemini[lib/gemini.ts\n1 JSON Call: gemini-2.5-flash]
    Window --> Gemini
    Gemini -- Validated numbers --> Response[PillarCard:\nComputed Fact + AI Guidance]
    Gemini -- Error / Timeout / Number Mismatch --> Fallback[Rule-Based Fallback\nisAiGenerated: false + fallbackReason]
    Fallback --> Response
```

### Strict Fact vs AI Separation & Gemini Safeguards

- **Single-call structured Gemini output**: `POST /api/advice` makes **one** REST call per cache miss to **`gemini-2.5-flash`** (`responseMimeType: "application/json"`, `temperature: 0.2`, `10 s` timeout).
- **Post-response numeric grounding**: Every number returned by Gemini is checked against pre-computed numbers (`hasOnlyGroundedNumbers`); mismatches trigger fallback with `fallbackReason: "validation"`.
- **Transparent fallback & reasons**: On error, `/api/advice` returns deterministic rule-based text (`isAiGenerated: false`) and sets `fallbackReason` to `"quota" | "auth" | "model" | "timeout" | "validation" | "network"`, logged server-side with upstream HTTP status (never API keys).
- **Caching & rate limits**: `/api/advice` caches AI responses for **30 minutes** keyed by `city + category + persona + window` (note: Vercel serverless in-memory caches and per-IP sliding-window rate limits in `lib/rateLimit.ts` apply per warm server instance).
- **What-If isolation & threshold**: Simulated smog spikes (`+0` to `+150`) run through `computeOverallAQI` and `getAQICategory` in `lib/aqiMath.ts`, never alter live readings/source badges, and only call `/api/advice` when the simulated AQI crosses into a different CPCB category.

---

## Data Provenance, Timezone & CPCB Notes

- **Primary Source — OpenAQ v3 (Ground Stations)**: Uses `GET /v3/locations/{id}` + `GET /v3/locations/{id}/latest` with `X-API-Key`. Handles OpenAQ's CPCB CO sensor metadata quirk (`co ppb` readings `< 50` represent `mg/m³`), excludes `null`/negative readings, flags station data older than `STALE_READING_HOURS` (`2h`) on the badge, and falls back to Open-Meteo past `6h`. Missing pollutants render `"No data"` (excluded from NAQI, never `0`).
- **Fallback Source — Open-Meteo (Modeled)**: Labeled **`Source: Open-Meteo (modeled) — Updated HH:MM IST`**.
- **Explicit `Asia/Kolkata` Timezone**: Vercel serverless functions execute in UTC. `lib/bestOutdoorWindow.ts` computes current calendar date and timestamps explicitly in `Asia/Kolkata` (`Intl.DateTimeFormat`) so past windows are never recommended.
- **CPCB Severe Upper-Bound Sentinels**: CPCB's 2014 notification leaves Severe (`401–500`) open-ended; `CPCB_BREAKPOINTS` in `lib/aqiMath.ts` documents finite upper sentinel bounds so linear interpolation remains bounded (`500` saturation).

---

## Setup & Commands

### 1. Environment Variables (`.env.local`)

```env
OPENAQ_API_KEY=your_openaq_v3_api_key
GEMINI_API_KEY=your_google_ai_studio_api_key
```

### 2. Local Development & Verification

```bash
npm install
npm run dev          # http://localhost:3000
npm run type-check   # npx tsc --noEmit
npm run lint         # eslint . --max-warnings=0 (includes jsx-a11y/recommended)
npm test             # vitest run
npm run build        # next build
```

---

## Evaluator Quick-Test Scenarios

1. **Delhi + Working Commuter** — Click `Delhi` + `🚌 Working Commuter`. Confirm future IST window, CO concentration is non-zero when reported by CPCB, commute comparison shows `Car: X kg/wk -> Metro 3x/wk: Y kg/wk`, and What-If slider only re-runs advice upon crossing into `Severe`.
2. **Mumbai + Senior Citizen vs Asthma / Respiratory** — Switch between `🧓 Senior Citizen` and `🫁 Asthma / Respiratory-Sensitive`. Confirm distinct thresholds, distinct indoor priority notes, and persona-relevant Sustainable Impact cards (no commute-switch lectures for seniors/asthma users).
3. **Kolkata + Parent with Young Kids** — Click `Kolkata` + `👨‍👧 Parent with Young Kids`. Confirm missing pollutants display `"No data"` (never `0`), accessible keyboard navigation (`Tab`, `ArrowLeft`/`ArrowRight`), and high-contrast gauge/badges.
