# propertyscout

A Chrome extension that scores realtor.ca and Zillow listings against your personal lifestyle profile — commute times and nearby amenities, with an optional AI summary — all in a floating sidebar while you browse.

> **Status:** Actively in development. Core scoring pipeline is complete. Working toward a beta release.

---

## Screenshots

| Waypoint setup | Listing sidebar |
|---|---|
| ![Waypoint map](docs/screenshots/waypoints.png) | ![Scoring sidebar](docs/screenshots/sidebar.png) |

---

## Results

| What | Result | Compared with | Tested on |
|---|---|---|---|
| Turning free-text preferences into 29 structured categories with Claude | **99% F1** | 84% for keyword rules | 30 written test descriptions |
| Reading a listing's address and location by merging page sources | **12 of 12 pages** | 6 of 12 for the best single source | Saved realtor.ca and Zillow pages, not used during development |
| Predicting which of two homes a buyer prefers, after 40 picks | **77%** | 71% for the fixed formula | 200 simulated buyers with unusual tastes |
| Map queries for a 7-category search | **1** | 7, one per category | Counted in the code |

These are offline tests, not usage data. The descriptions were AI-written, and the F1 score is from just before the output format was made stricter. The ranking gain depends on the buyer: it averages about 2 points across all four simulated types, and buyers who already match the formula do very slightly worse (0.3 points).

---

## The Problem

Finding housing as a uni student isn't just about price and square footage. It's whether the place is actually close to campus *and* a grocery store *and* transit — all at once. Every data point you need exists somewhere. Nobody's connected them into one place, on the listing page, while you're looking.

---

## How It Works

You sign in on the web app, drop waypoints on a map (campus, work, wherever you need to be), and describe your lifestyle in plain text. PropertyScout processes your preferences into structured factors, then whenever you open a listing, the extension scores each listing 0–100 against your profile with a full breakdown of why.

```
listing page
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
                            calls Claude API for a summary, on request
        │
        ▼
  Next.js Web App           onboarding, waypoints, preferences, dashboard
  (Vercel)                  Supabase auth + profile storage
        │
        ▼
  Supabase                  auth, profiles, waypoints, processed_factors
```

### Scoring

The score is fully deterministic — same listing + same profile = same number every time. Claude can write a summary, but never the score.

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

### Learning your taste

The formula uses the same weights for everyone. In the extension popup you can compare homes two at a time, and a small Bayesian model learns which factors matter most to you.

- It starts from the formula's weights and only moves away as your picks give it reason to.
- Two of every three questions are the pair it expects to learn the most from. The third is random, so the model can be graded fairly.
- After 20 picks, it shows a personal score. Everything runs and stays in your browser.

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

**Deterministic scoring, AI narrative** — the 0–100 score is computed by a formula. Claude writes a strengths/weaknesses summary only when you press the button. Claude does not influence the number.

**Preference processing at save-time** — Claude converts the user's plain-text lifestyle description into structured OSM-aligned factors once, when they save their preferences. The Worker uses those pre-processed factors at score-time, not raw text.

**Listing data extraction** — the extractors look in up to four places: detail page DOM, inline scripts, JSON-LD, and search result cards. On realtor.ca the address is on the visible page and the coordinates are in a script, so neither is enough alone. Zillow keeps old data when you move between listings, so only data whose URL matches the open page is trusted. If coordinates are missing, the address is looked up with Nominatim/Photon.

**Score caching** — results are cached for 24h in `chrome.storage.local` keyed by MLS number, so revisiting a listing is instant.

**Overpass transport** — all categories go in one query, with failover across four public servers and a cache for outages.

**No silent failures** — if commute or amenity data can't be loaded, the extension says what failed instead of showing a score built on missing data.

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
