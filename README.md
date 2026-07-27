# propertyscout

A Chrome extension that scores realtor.ca listings against your personal lifestyle profile — commute times, nearby amenities, and an AI-generated breakdown — all in a floating sidebar while you browse.

> **Status:** Actively in development. Core scoring pipeline is complete. Working toward a beta release.

---

## Screenshots

| Waypoint setup | Listing sidebar |
|---|---|
| ![Waypoint map](docs/screenshots/waypoints.png) | ![Scoring sidebar](docs/screenshots/sidebar.png) |

---

## The Problem

Finding housing as a uni student isn't just about price and square footage. It's whether the place is actually close to campus *and* a grocery store *and* transit — all at once. Every data point you need exists somewhere. Nobody's connected them into one place, on the listing page, while you're looking.

---

## How It Works

You sign in on the web app, drop waypoints on a map (campus, work, wherever you need to be), and describe your lifestyle in plain text. PropertyScout processes your preferences into structured factors, then whenever you browse realtor.ca, the extension scores each listing 0–100 against your profile with a full breakdown of why.

```
realtor.ca listing page
        │
        ▼
  Chrome Extension          extracts listing data from DOM
  (WXT + React 18)          relays to Cloudflare via background worker
        │
        ▼
  Cloudflare Worker         validates JWT via Supabase
  (TypeScript)              queries Overpass API for nearby amenities
                            queries OSRM for commute times to waypoints
                            computes deterministic 0–100 score
                            calls Claude API for narrative generation
        │
        ▼
  Next.js Web App           onboarding, waypoints, preferences, dashboard
  (Vercel)                  Supabase auth + profile storage
        │
        ▼
  Supabase                  auth, profiles, waypoints, processed_factors
```

### Scoring

The score is fully deterministic — same listing + same profile = same number every time. Claude writes the explanation, not the score.

```
Score (0–100)
  ├── Commute score (0–50 pts)
  │     Weighted average across waypoints
  │     Priority × place_type multiplier
  │     Piecewise linear curve:
  │       0–15 min  → 100–80%
  │       15–45 min → 80–30%
  │       45–90 min → 30–0%
  │       90+ min   → 0%
  │
  └── Amenity score (0–50 pts)
        Weighted by importance (critical / high / medium / low)
        Distance-weighted counts across 29 OSM categories
```

---

## Stack

**Web app** (root)
- Next.js 16 canary, React 19, TypeScript, Tailwind CSS
- Supabase for auth and database
- Claude API for server-side preference processing
- Mapbox GL for waypoint map

**Extension** (`extension/`)
- WXT (Manifest V3), React 18, TypeScript
- Shadow DOM for isolated sidebar UI
- `chrome.storage` for JWT and score cache

**Cloudflare Worker** (`cloudflare-worker/`)
- TypeScript, Wrangler
- Raw `fetch` for Claude API (Workers runtime has no Node.js builtins)
- Overpass API (OpenStreetMap) for amenity data
- OSRM public server for driving/walking/cycling routes

---

## Architecture Notes

**Three independent packages** — web app, extension, and Worker share no code. No cross-package imports.

**All secrets server-side** — the extension bundle contains only the Worker URL, UI code, and DOM extraction logic. All API keys live in Cloudflare Worker environment variables.

**Deterministic scoring, AI narrative** — the 0–100 score is computed by a formula. Claude is called after scoring to generate the strengths/weaknesses explanation. Claude does not influence the number.

**Preference processing at save-time** — Claude converts the user's plain-text lifestyle description into structured OSM-aligned factors once, when they save their preferences. The Worker uses those pre-processed factors at score-time, not raw text.

**Listing data extraction** — `RealtorListingExtractor` merges data from four sources in priority order: detail page DOM, inline scripts, JSON-LD, and search result card selectors. Falls back to Nominatim/Photon geocoding if coordinates aren't available in the page.

**Score caching** — results are cached for 24h in `chrome.storage.local` keyed by MLS number, so revisiting a listing is instant.

**Overpass transport** — mirrors are tried sequentially with compliant headers. On 406/403 the next mirror is tried immediately. On all-mirrors-failed, the category returns a graceful error rather than failing the whole score.

---

## Current Status

| Phase | Description | Status |
|---|---|---|
| 1 | DOM reconnaissance — extraction selectors for realtor.ca | Complete |
| 2 | Extension scaffold — WXT, content script, background worker, Shadow DOM | Complete |
| 3 | Auth bridge — web app → extension JWT flow | Complete |
| 4 | Cloudflare Worker — auth, Overpass proxy, amenity endpoints | Complete |
| 5 | Scoring UI — unified sidebar component | Complete |
| 6 | Scoring pipeline — deterministic score + Claude narratives | Complete |
| 7 | Polish — error states, rate limiting, production hardening | In progress |
| 8 | Analytics + beta test | Up next |
