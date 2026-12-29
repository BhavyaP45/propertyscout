# PropertyScout — Project Reference

Last updated: May 21, 2026

---

## What PropertyScout Is

PropertyScout scores realtor.ca listings against a user's personalised lifestyle profile. A Chrome extension overlays a floating sidebar on listing pages showing a 0–100 compatibility score, AI-generated strengths/weaknesses, commute times to saved waypoints, and nearby amenity counts. All computation happens server-side through a Cloudflare Worker.

A Next.js web app handles authentication, onboarding (waypoints + lifestyle preferences), Claude-based preference processing, and a user dashboard. The Cloudflare Worker validates auth, queries Overpass for amenities, queries OSRM for commute times, computes a deterministic score, and calls Claude for a written summary when the user asks for one.

---

## Architecture

Three independent packages in one repo. No cross-package imports.

```
realtor.ca (browser)
    │
    ▼
extension/              Chrome extension (WXT, React 18, Shadow DOM)
    │  content script extracts listing data from DOM
    │  background worker relays messages
    ▼
cloudflare-worker/      Cloudflare Worker (TypeScript)
    │  authenticates via Supabase JWT
    │  queries Overpass API for amenities
    │  queries OSRM for driving routes
    │  calls Claude API for narrative generation
    │  computes deterministic 0-100 score
    ▼
./                      Next.js 16 web app (Vercel)
    │  user onboarding, dashboard, waypoint management
    │  Supabase auth + profile storage
    ▼
Supabase                Auth, profiles, waypoints, processed_factors
```

---

## Stack

Web app (root):

- Next.js `16.3.0-canary.21` with App Router (no `pages/` router)
- React `19.2.6`, TypeScript
- Tailwind CSS
- Supabase via `@supabase/ssr` and `@supabase/supabase-js`
- Anthropic Claude API (`@anthropic-ai/sdk`) for server-side preference processing
- TanStack React Query
- React Hook Form, Zod
- Mapbox GL

Extension (`extension/`):

- WXT (Manifest V3)
- React 18
- Tailwind CSS
- Chrome extension APIs (`chrome.storage`, `chrome.runtime`)

Cloudflare Worker (`cloudflare-worker/`):

- Wrangler
- TypeScript
- Raw `fetch` for Claude API (no SDK — avoids Node.js builtins incompatible with Workers)
- `@supabase/supabase-js` for auth validation and profile reads

Commands:

```bash
# Web app
npm run dev
npm run build
npm run typecheck
npm audit

# Extension
cd extension
npm run dev        # WXT dev mode with HMR
npm run build      # production build
npm run typecheck

# Cloudflare Worker
cd cloudflare-worker
npm run dev        # local dev via scripts/dev.mjs
npm run typecheck
```

Build output: extension produces a 352–354 kB bundle (chrome-mv3). All three packages typecheck and build cleanly.

---

## Environment Variables

Web app:

| Variable | Scope | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public | Supabase publishable key (preferred) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Supabase anon key (fallback) |
| `NEXT_PUBLIC_MAPBOX_TOKEN` | Public | Mapbox GL map rendering |
| `NEXT_PUBLIC_EXTENSION_ID` | Public | Chrome extension ID for auth bridge |
| `ANTHROPIC_API_KEY` | Server only | Claude API for preference processing |

The code accepts either `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` or `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Do not expose `ANTHROPIC_API_KEY` with a `NEXT_PUBLIC_` prefix.

Extension:

| Variable | Scope | Purpose |
|---|---|---|
| `WXT_PUBLIC_WORKER_URL` | Public | Cloudflare Worker endpoint |

Cloudflare Worker:

| Variable | Scope | Purpose |
|---|---|---|
| `SUPABASE_URL` | Worker env | Database access |
| `SUPABASE_ANON_KEY` | Worker env | JWT validation |
| `SUPABASE_SERVICE_ROLE_KEY` | Worker env | Bypass RLS for profile/waypoint reads |
| `EXTENSION_ID` | Worker env | CORS enforcement |
| `ANTHROPIC_API_KEY` | Worker env | Claude API for scoring narratives |
| `GOOGLE_KEY` | Worker env | Google Maps APIs (when using paid tier, not yet added) |

---

## Project Structure

```
property-scout/
├── cloudflare-worker/
│   ├── src/
│   │   ├── index.ts          # Request router, auth, CORS, /profile, /amenities-overpass, /waypoints, /score
│   │   ├── scoring.ts        # Deterministic scoring engine (commute curves, amenity weights)
│   │   ├── narrative.ts      # Claude API integration via raw fetch
│   │   ├── osrm.ts           # OSRM public server client for driving routes
│   │   └── types.ts          # ScoreRequest, ScoreResponse, WaypointScoreDetail, CategoryScoreDetail
│   ├── scripts/
│   │   └── dev.mjs           # Local dev runner with deterministic env handling
│   ├── package.json
│   ├── tsconfig.json
│   └── wrangler.jsonc
├── extension/
│   ├── wxt.config.ts
│   ├── tailwind.config.ts
│   ├── .env                  # WXT_PUBLIC_WORKER_URL
│   ├── entrypoints/
│   │   ├── background.ts     # Service worker — auth, scoring relay, amenity/waypoint fetch, score cache
│   │   ├── realtor.content.ts # Content script — extraction, sidebar mount, SPA navigation detection
│   │   └── popup/
│   │       ├── index.html
│   │       ├── App.tsx
│   │       ├── App.css
│   │       └── main.tsx
│   ├── components/
│   │   ├── Sidebar.tsx            # Unified floating sidebar (pre-score button + post-score panel)
│   │   ├── DebugPanel.tsx         # Dev-only extraction diagnostics (gated behind __PS_DEBUG__)
│   │   ├── AmenityDebugPanel.tsx  # Dev-only amenity fetch inspector (gated)
│   │   ├── WaypointDebugPanel.tsx # Dev-only waypoint fetch inspector (gated)
│   │   ├── PopupStatus.tsx        # Auth status in popup
│   │   ├── ScoreButton.tsx        # Legacy standalone score button (superseded by Sidebar)
│   │   └── ScorePanel.tsx         # Legacy standalone score panel (superseded by Sidebar)
│   ├── lib/
│   │   ├── auth.ts            # Token get/set/clear via chrome.storage.sync
│   │   ├── extract.ts         # RealtorListingExtractor class (DOM, JSON-LD, inline scripts, ListingModel)
│   │   ├── amenities.ts       # OSRM travel time enrichment for Worker amenity data
│   │   ├── score-cache.ts     # Score results cached in chrome.storage.local with 24h TTL
│   │   ├── geo.ts             # Haversine distance calculation
│   │   ├── profile-cache.ts   # Profile cache via chrome.storage.local (1hr TTL)
│   │   └── messages.ts        # Message type definitions
│   ├── types/
│   │   ├── listing.ts
│   │   ├── score.ts
│   │   ├── amenity.ts
│   │   └── database.types.ts
│   └── public/
└── (web app files at root)
    ├── app/
    │   ├── page.tsx                              # Landing page
    │   ├── (auth)/auth/callback/route.ts         # OAuth code exchange
    │   ├── (auth)/auth/error/page.tsx             # Auth error display
    │   └── (protected)/
    │       ├── layout.tsx                         # Server-side auth guard, ExtensionTokenSync
    │       ├── onboarding/page.tsx                # Redirects to /onboarding/map
    │       ├── onboarding/map/page.tsx            # Waypoint collection
    │       ├── onboarding/preferences/page.tsx    # Preference text + tags
    │       ├── dashboard/page.tsx                 # Profile review
    │       └── dashboard/waypoints/page.tsx       # Waypoint editing
    ├── components/
    │   ├── auth/google-sign-in-button.tsx
    │   ├── auth/extension-token-sync.tsx
    │   ├── dashboard/account-actions.tsx
    │   ├── dashboard/preferences-summary.tsx
    │   ├── dashboard/waypoint-summary.tsx
    │   ├── onboarding/preferences-form.tsx
    │   ├── onboarding/suggestion-chips.tsx
    │   ├── map/waypoint-manager.tsx
    │   ├── map/waypoint-map.tsx
    │   ├── map/waypoint-panel.tsx
    │   ├── map/types.ts
    │   ├── ui/button.tsx
    │   ├── ui/card.tsx
    │   └── providers/query-provider.tsx
    ├── lib/
    │   ├── claude.ts                              # Claude client wrapper
    │   ├── process-preferences.ts                 # Prompt builder, response parser, factor enrichment
    │   ├── osm-tag-map.ts                         # CATEGORY_CONFIG: 29 categories → OSM tags + radii
    │   ├── types/processed-factors.ts              # ProcessedFactor interface
    │   ├── security/prompt-injection.ts           # Input sanitisation
    │   ├── validations/preferences.schema.ts      # Zod schema
    │   └── supabase/
    │       ├── server.ts                          # Server components (cookie reads)
    │       ├── route.ts                           # Route handlers (can set/remove cookies)
    │       ├── client.ts                          # Browser client (persistSession: false)
    │       └── middleware.ts                      # Session refresh helper
    ├── api/
    │   ├── waypoints/route.ts                     # GET, POST, PUT
    │   ├── waypoints/[id]/route.ts                # PATCH, DELETE
    │   ├── profile/route.ts                       # DELETE
    │   └── profile/preferences/route.ts           # PATCH
    ├── proxy.ts                                   # Session refresh + route protection
    ├── next.config.mjs
    └── types/database.types.ts
```

---

## Web App API Routes

Waypoints (`app/api/waypoints/route.ts`):

- `GET` — returns authenticated user's waypoints ordered by `created_at`
- `POST` — creates one waypoint, enforces max 10 per user
- `PUT` — batch replaces all waypoints (deletes existing, inserts new set of 1–10)

Waypoints by ID (`app/api/waypoints/[id]/route.ts`):

- `PATCH` — updates one waypoint by `id` and `user_id`
- `DELETE` — deletes one waypoint by `id` and `user_id`

Preferences (`app/api/profile/preferences/route.ts`):

- `PATCH` — validates with Zod, runs prompt injection check, processes with Claude, stores `raw_preference_text`, `preference_tags`, `processed_factors`, and sets `onboarding_complete: true`

Profile (`app/api/profile/route.ts`):

- `DELETE` — deletes the user's profile row and signs out

Waypoint validation:

```ts
label: string, 1-80 chars
address: string, 3-240 chars
lat: number, -90 to 90
lng: number, -180 to 180
place_type: "work" | "school" | "medical" | "family" | "other"
priority: integer, 1-5
```

Preference validation:

```ts
raw_preference_text: string, max 1000 chars
preference_tags: string[], max 25 tags, each 1-64 chars
```

---

## Supabase Architecture

### Client Helpers

- `lib/supabase/server.ts` — server components (cookie reads, no-op writes)
- `lib/supabase/route.ts` — route handlers (can set/remove cookies)
- `lib/supabase/client.ts` — browser client (`persistSession: false`, session is cookie/server driven)
- `lib/supabase/middleware.ts` — session refresh helper for proxy routing

### Database Schema

Types in `types/database.types.ts`.

`profiles`:

- `id` (UUID, FK to `auth.users`, PK)
- `email`
- `full_name`
- `avatar_url`
- `onboarding_complete` (boolean)
- `raw_preference_text` (text)
- `preference_tags` (text[])
- `processed_factors` (JSONB — machine-readable scoring factors)
- `created_at`, `updated_at`

`waypoints`:

- `id` (UUID, PK)
- `user_id` (UUID, FK to `profiles.id`)
- `label`
- `address`
- `lat` (numeric(10,7))
- `lng` (numeric(10,7))
- `place_type` (`work` | `school` | `medical` | `family` | `other`)
- `priority` (integer, 1–5)
- `created_at`

Profile creation is automatic — the `on_auth_user_created` trigger inserts a profile row when a Supabase auth user is created.

RLS is enabled on both tables. Users can select/update their own profile and select/insert/update/delete only their own waypoints.

### Security Fixes Applied

- `pg_graphql` extension dropped (app does not use GraphQL)
- `REVOKE EXECUTE ON FUNCTION public.handle_new_user()` from `public`, `anon`, and `authenticated` (trigger still fires)
- `ALTER FUNCTION public.set_updated_at() SET search_path = public`
- `REVOKE SELECT ON public.profiles FROM anon` and `REVOKE SELECT ON public.waypoints FROM anon`
- Leaked password protection enabled in Supabase Auth settings

---

## Preference Processing and Claude

Preference processing is server-only. Claude is called at save-time (when the user submits preferences), not at score-time.

### Flow

1. User submits `raw_preference_text` and `preference_tags`
2. Zod validates length and shape (`lib/validations/preferences.schema.ts`)
3. `assessPromptInjection` checks for instruction-like or prompt-injection patterns (`lib/security/prompt-injection.ts`)
4. If blocked, route returns `400` with `{ error: "Input contains disallowed content" }`
5. If allowed, `processPreferences` sends sanitized preference data to Claude (`lib/process-preferences.ts`)
6. Claude returns a constrained JSON array of `{ category, importance, notes }`
7. Server validates categories against `FACTOR_CATEGORIES` — invalid categories are dropped
8. Valid factors are enriched with deterministic OSM tags and search radii from `CATEGORY_CONFIG`
9. Enriched `processed_factors` stored in profiles table
10. If Claude fails, preferences still save with `processed_factors: null`

Claude model: `claude-sonnet-4-6`

### Prompt Injection Protection

Blocked patterns include: ignore/disregard previous instructions, role override patterns (`system:`, `assistant:`), hidden/system prompt references, prompt exfiltration attempts, jailbreak phrases, markdown/system delimiter abuse.

The preference text is wrapped with `buildPreferencePromptSection` as untrusted data before being sent to Claude.

### Key Files

- `lib/claude.ts` — Claude client wrapper, requires `ANTHROPIC_API_KEY`
- `lib/process-preferences.ts` — builds Claude prompt, parses response, enriches factors
- `lib/security/prompt-injection.ts` — `assessPromptInjection`, `normalizePreferenceText`, `toPromptSafeUserText`, `buildPreferencePromptSection`
- `lib/validations/preferences.schema.ts` — Zod schema

---

## OSM-Aligned Processed Factors

Processed factors are designed to be directly usable by the Cloudflare Worker's Overpass API queries. Claude does not generate OSM tags — it only picks a category. The server enriches each category with deterministic OSM tags and search radii.

### Types (`lib/types/processed-factors.ts`)

```ts
interface ProcessedFactor {
  category: FactorCategory;                           // from fixed FACTOR_CATEGORIES list
  importance: "critical" | "high" | "medium" | "low";
  notes: string;                                       // specific detail from user's text
  osm_tags: { key: string; value: string }[];          // Overpass query parameters
  search_radius_m: number;                             // metres
}
```

### Category-to-OSM Mapping (`lib/osm-tag-map.ts`)

29 fixed categories. Examples:

| Category | OSM Tags | Radius |
|---|---|---|
| `schools` | `amenity=school`, `amenity=kindergarten` | 1500m |
| `supermarket` | `shop=supermarket`, `shop=convenience` | 1000m |
| `park` | `leisure=park`, `leisure=garden`, `leisure=nature_reserve` | 1000m |
| `bus_stop` | `highway=bus_stop`, `public_transport=platform` | 500m |
| `hospital` | `amenity=hospital` | 5000m |
| `fitness` | `leisure=fitness_centre`, `leisure=sports_centre` | 2000m |
| `train_station` | `railway=station`, `railway=halt` | 3000m |

The full list is in `CATEGORY_CONFIG`. To add a new category, update both `FACTOR_CATEGORIES` and `CATEGORY_CONFIG`.

---

## Cloudflare Worker

### Endpoints

**`GET /profile`** — Returns `{ processed_factors, onboarding_complete }` for the authenticated user.

**`POST /amenities-overpass`** — Proxies Overpass API queries for nearby amenities based on the user's processed factors. Accepts `{ lat, lng, processedFactors }`. Returns per-category results with `status: "success"` (query completed, even with zero results) or `status: "error"` (all mirrors failed, with error string). Amenity names composited from OSM tags: `name` → `alt_name` → `brand` → category-specific descriptors + street address + operator. Falls back to "Unnamed {category}" only when no useful tags exist.

**`GET /waypoints`** — Returns the authenticated user's waypoints.

**`POST /score`** — Full scoring pipeline. Authenticates JWT, fetches profile + waypoints from Supabase, geocodes address if lat/lng missing, queries Overpass for amenities (reuses same logic as `/amenities-overpass`), queries OSRM for driving routes to each waypoint, computes deterministic 0–100 score. Returns 503 `DATA_UNAVAILABLE` naming any input that could not be loaded, instead of scoring without it.

**`POST /summary`** — Calls Claude for strengths/weaknesses. Only runs when the user clicks "Write AI summary".

### Overpass Transport

Queries Overpass mirrors sequentially with compliant headers to prevent 406 rejections:

- Always sends `User-Agent`, `Accept: application/json`, `Content-Type: application/x-www-form-urlencoded; charset=UTF-8`
- On 406/403: moves to next mirror immediately (deterministic rejection)
- On 429/504/timeout: moves to next mirror immediately
- If all mirrors fail: returns category with `status: "error"` and an aggregated error string
- No retry delays — failed mirrors are skipped, not retried

### Scoring Formula (0–100)

```
score (out of 100) =
  commute_score (0–50 pts)
    — weighted average of per-waypoint commute scores
    — priority × place_type_multiplier weighting
    — piecewise linear curve:
        0–15 min  = 100–80%
        15–45 min = 80–30%
        45–90 min = 30–0%
        90+ min   = 0%

  + amenity_score (0–50 pts)
    — weighted average of per-category scores
    — importance weight determines category contribution
    — distance-weighted amenity counts
```

The score is deterministic: same listing + same profile = same number every time. Claude does not influence the numerical score — it only writes the explanation.

### Narrative Generation

- Claude Sonnet generates 1–5 strengths and 1–5 weaknesses
- Prompt enforces deduplication: each item must be a distinct fact, commute collapsed to 1–2 bullets, amenities collapsed unless meaningfully different
- Listing descriptions wrapped in `<listing_description>` tags with untrusted-data instructions
- Falls back to empty arrays on API failure

### Worker Source Files

| File | Purpose |
|---|---|
| `src/index.ts` | Request router, endpoints, JWT auth via Supabase REST API, CORS, Overpass transport, name resolution |
| `src/scoring.ts` | Deterministic scoring engine with piecewise linear commute curves, distance-weighted amenity counts, place type multipliers, importance weights |
| `src/narrative.ts` | Claude API integration via raw `fetch` (no SDK) |
| `src/osrm.ts` | OSRM public server client for driving route calculations |
| `src/types.ts` | Shared types: `ScoreRequest`, `ScoreResponse`, `WaypointScoreDetail`, `CategoryScoreDetail` |

---

## Extension

### The Three Contexts

**Content Script** (`entrypoints/realtor.content.ts`) — Runs inside the realtor.ca page. Reads the DOM and extracts listing data. Cannot make cross-origin fetch calls — must message the background worker for all API communication. Mounts the floating sidebar via Shadow DOM with `position: fixed`. Observes DOM mutations for SPA navigation. `sidebarKey` increments on pathname change to force React remount with fresh scoring state.

**Background Service Worker** (`entrypoints/background.ts`) — Runs persistently. Makes all outbound fetch calls. Holds no secrets — all secrets are in the Cloudflare Worker. Handles message types: `AUTH_TOKEN` (external, from web app), `SCORE_LISTING`, `FETCH_AMENITIES`, `FETCH_WAYPOINTS` (internal, from content script). Manages score cache (24h TTL in `chrome.storage.local`).

**Popup** (`entrypoints/popup/App.tsx`) — Shows auth status and links back to the web app. Does not contain scoring or amenity UI.

### Sidebar (`components/Sidebar.tsx`)

Unified floating sidebar replacing the earlier separate ScoreButton/ScorePanel components. Pre-score state shows "Score This Listing" button. Post-score state shows:

```
+----------------------------------+
| PropertyScout           DEV   X  |
+----------------------------------+
|        72 / 100                  |
|  [==========>        ]           |
|         [Rescore]                |
+----------------------------------+
| Strengths                        |
| + Excellent park access...       |
| + Strong school availability...  |
+----------------------------------+
| Weaknesses                       |
| - 75-99 min drives to all...     |
+----------------------------------+
| Commute                   23/50  |
| [+] Work Office  12 min | 8km   |
| [-] Mom's House  85 min | 76km  |
+----------------------------------+
| Amenities                 42/50  |
| [+] Parks (high) 3 found        |
| [~] Groceries (critical) 1/2    |
+----------------------------------+
```

All UI uses Shadow DOM (`createShadowRootUi`) with `:host { position: fixed !important }` to float over realtor.ca content.

### Listing Data Extraction

`RealtorListingExtractor` class in `lib/extract.ts` merges data from four sources:

| Source | Priority | What It Captures |
|---|---|---|
| Detail page DOM | 4 (highest) | Address (h1), property type (Property Summary labels), description (heading-based + prose fallback), MLS (text pattern) |
| Inline scripts | 3 | JSON key-value patterns (`AddressText`, `PropertyType`, `PublicRemarks`, coordinates), `ListingModel` constructor (MLS, lat/lng) |
| JSON-LD | 2 | `schema.org/Product` structured data: name, description, sku, category |
| Card selectors | 1 (lowest) | Search result cards with `data-testid` attributes |

Description extraction order: CSS selectors → heading-based ("Listing Description" / "Remarks" heading, next sibling) → prose fallback (shortest element with 100+ chars and 2+ sentences) → meta description.

Geocoding: if coordinates not available from DOM or inline scripts, geocodes via Photon/Nominatim.

Price, beds, and baths are intentionally excluded from extraction — the user has already filtered by those on realtor.ca. The scoring model focuses on proximity and lifestyle fit.

### Debug Panels

Three dev-only panels gated behind `const __PS_DEBUG__ = false` for tree-shaking:

- `DebugPanel.tsx` — extraction diagnostics
- `AmenityDebugPanel.tsx` — amenity fetch inspector with OSRM travel times (drive/walk/cycle) switchable via radio buttons
- `WaypointDebugPanel.tsx` — waypoint fetch inspector

### Extension Auth Flow

```
Web app login → ExtensionTokenSync fires
    → chrome.runtime.sendMessage(EXT_ID, { type: 'AUTH_TOKEN', token })
    → Extension stores in chrome.storage.sync (sandboxed to this extension)
    → Every Worker request includes Authorization: Bearer <token>
    → Worker validates with Supabase before processing
```

Token refresh is handled by the web app. If the token expires while the user is only on realtor.ca, the extension detects the 401 and prompts them to open the web app.

---

## Data Flow: Scoring a Listing

1. User visits a realtor.ca listing page
2. Content script extracts: address, property type, description, MLS number, coordinates (from DOM, JSON-LD, inline scripts, `ListingModel`)
3. If coordinates missing, geocodes via Photon/Nominatim
4. User clicks "Score This Listing" in sidebar
5. Content script sends `SCORE_LISTING` message to background worker
6. Background worker checks score cache (`chrome.storage.local`, 24h TTL, keyed by MLS number or address)
7. If cache miss, POSTs to Worker `/score` with listing data
8. Worker authenticates JWT, fetches user's `processed_factors` and waypoints from Supabase
9. Worker queries Overpass API for amenities in each category within search radius
10. Worker queries OSRM for driving routes to each waypoint
11. Worker computes deterministic score (commute 0–50 + amenities 0–50)
12. Worker calls Claude API with scoring data + listing description for narrative
13. Worker returns `ScoreResponse` with score, waypoint details, amenity details, strengths, weaknesses
14. Background worker caches result and sends to content script
15. Sidebar renders: score, strengths, weaknesses, commute breakdown, amenity breakdown

---

## User Flow

```
Landing page
  → Google Sign In
  → Supabase creates/loads profile (trigger)
  → If onboarding incomplete: /onboarding/map
    → Add waypoints (max 10)
    → /onboarding/preferences
    → Save preference text + tags
    → Prompt injection check
    → Claude processes into structured factors
    → Factors enriched with OSM tags
    → onboarding_complete = true
  → /dashboard
    → Review profile, waypoints, preference text/tags
    → Edit waypoints at /dashboard/waypoints
  → Extension on realtor.ca:
    → Content script extracts listing data from DOM
    → Sidebar shows "Score This Listing" button
    → User clicks → scoring pipeline runs
    → Sidebar shows score + breakdown
```

---

## TypeScript Types

### Listing and Score Types

```typescript
// extension/types/listing.ts
interface ListingData {
  address: string;
  propertyType: string | null;   // e.g. "Single Family / House"
  description: string | null;     // agent-written remarks
  lat: number | null;
  lng: number | null;
  mlsNumber: string | null;
}

// extension/types/score.ts
interface ScoreResult {
  score: number;                  // 0-100
  waypointProximity: {
    score: number;                // 0-50
    waypoints: WaypointScoreDetail[];
  };
  amenities: {
    score: number;                // 0-50
    categories: CategoryScoreDetail[];
  };
  strengths: string[];            // 1-5 AI-generated
  weaknesses: string[];           // 1-5 AI-generated
}
```

### Amenity Types

```typescript
// extension/types/amenity.ts
interface NearbyAmenity {
  name: string;
  lat: number;
  lng: number;
  straightLineDistanceM: number;
  travelTimes: {
    driving: { distanceM: number; durationS: number } | null;
    foot: { distanceM: number; durationS: number } | null;
    bicycle: { distanceM: number; durationS: number } | null;
  };
}

interface CategoryAmenityResult {
  category: string;
  label: string;
  importance: string;
  searchRadiusM: number;
  status: 'success' | 'error';
  amenities: NearbyAmenity[];
  error?: string;
}

type TravelMode = 'driving' | 'foot' | 'bicycle';
```

### Message Types

```typescript
// extension/lib/messages.ts
type ExtensionMessage =
  | { type: 'SCORE_LISTING'; payload: ListingData }
  | { type: 'AUTH_TOKEN'; token: string }
  | { type: 'GET_AUTH_STATUS' }
  | { type: 'FETCH_AMENITIES'; payload: { lat: number; lng: number } }
  | { type: 'FETCH_WAYPOINTS' };

type ScoreResponse =
  | { success: true; data: ScoreResult; cached: boolean }
  | { success: false; error: string; code: 'AUTH_EXPIRED' | 'RATE_LIMITED' | 'NETWORK_ERROR' | 'PROFILE_INCOMPLETE' | 'UNKNOWN' };

type AmenityResponse =
  | { success: true; data: CategoryAmenityResult[] }
  | { success: false; error: string; code: 'AUTH_EXPIRED' | 'PROFILE_INCOMPLETE' | 'NO_COORDINATES' | 'NETWORK_ERROR' | 'UNKNOWN' };
```

### Processed Factor Types

```typescript
// lib/types/processed-factors.ts
interface ProcessedFactor {
  category: FactorCategory;
  importance: "critical" | "high" | "medium" | "low";
  notes: string;
  osm_tags: { key: string; value: string }[];
  search_radius_m: number;
}
```

---

## API Strategy

Start with free APIs for the prototype. Upgrade selectively based on data quality needs.

| Need | Free (In Use) | Paid (Upgrade If Needed) |
|---|---|---|
| Geocoding | Nominatim / Photon (1 req/sec limit) | Google Geocoding (~$5/1k) |
| Nearby amenities | Overpass API (OSM) — via Worker | Google Places (~$32/1k) |
| Driving/walking/cycling time | OSRM (public demo server) | Google Distance Matrix (~$10/1k) |
| Transit commute time | No free option | Google Distance Matrix (~$10/1k) |

Google offers $200/month free credit across all Maps APIs. Transit commute times (TTC, GO Transit) require the paid Google Distance Matrix API — there is no free alternative.

OSRM's public demo server (`router.project-osrm.org`) supports three profiles: `driving`, `foot`, `bicycle`. Coordinate format is `{longitude},{latitude}` — not lat,lng.

All API keys live exclusively in the Cloudflare Worker's environment variables. Nothing sensitive is in the extension bundle.

---

## Security Model

### Secrets — None in the Extension

The extension bundle contains only the Cloudflare Worker URL (public), UI code, DOM extraction logic, and access to `chrome.storage` for the JWT.

All secrets live in Cloudflare Worker env vars: `ANTHROPIC_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `EXTENSION_ID`, `GOOGLE_KEY` (when added).

### Protections

| Threat | Mitigation |
|---|---|
| Extension bundle unpacked, secrets extracted | No secrets in bundle |
| Worker URL discovered, endpoint spammed | JWT required — no anonymous access |
| Valid user abuses scoring endpoint | Rate limit: 100 requests/user/day (to be added) |
| Stolen JWT used by third party | JWT expiry + re-auth prompt |
| Other extension reads stored token | `chrome.storage` is extension-sandboxed |
| CORS bypass | Worker only allows extension origin + web app origin |
| Overpass CORS blocks from extension | All Overpass queries routed through Worker |

### Production Hardening (To Be Applied)

See `PropertyScout_Production_Security_Hardening.md` for four changes required before shipping:

1. Replace dev-only localhost origins in `externally_connectable` with exact HTTPS app origin
2. Move token storage from `chrome.storage.sync` to `chrome.storage.session`
3. Add `sender.url` validation in `onMessageExternal` handler
4. Narrow `host_permissions` to exact Worker URL

---

## Build Phases and Status

| Phase | Description | Status |
|---|---|---|
| 1 | Realtor.ca reconnaissance — DOM structure inspected, extraction selectors implemented | ✅ Complete |
| 2 | Extension scaffold — WXT project, content script, background worker, popup, Shadow DOM | ✅ Complete |
| 3 | Auth token bridge — web app → extension JWT flow, `ExtensionTokenSync` | ✅ Complete |
| 4 | Cloudflare Worker — auth + amenity endpoints, Overpass proxy, mirror fallback | ✅ Complete |
| 4.5 | Amenity debug panel — Shadow DOM overlay, travel times, per-category error display | ✅ Complete |
| 5 | Scoring UI — Sidebar component with score button + score panel | ✅ Complete |
| 6 | Worker scoring — `/score` endpoint, deterministic scoring, Claude narratives | ✅ Complete |
| 7 | Polish and edge cases | Partial |
| 8 | Analytics and beta | Not started |

### Phase 7 — Remaining Tasks

- [ ] Handle rate limit exceeded (429) — show "Daily limit reached" in the sidebar
- [ ] Handle network failures — show retry button with exponential backoff
- [ ] Add the extension icon set (16, 32, 48, 128px) to `public/`
- [ ] Test with 1, 5, and 10 waypoints to ensure commute scoring scales correctly
- [ ] Verify Shadow DOM isolation — extension styles do not leak into realtor.ca and vice versa
- [ ] Remove or gate debug panels behind a dev-mode flag (they should not ship to end users)
- [ ] Apply production security hardening (see `PropertyScout_Production_Security_Hardening.md`)
- [ ] Verify Firefox build: `npx wxt build --browser firefox`
- [ ] KV caching for geocoding and amenity results
- [ ] Rate limiting (100 req/user/day)

### Phase 8 — Analytics and Beta

- [ ] Create `analytics_events` table in Supabase (see `PropertyScout_Metrics_Plan.md`)
- [ ] Add `/event` endpoint to Worker for logging scoring events
- [ ] Add client-side event logging to extension background worker
- [ ] Run beta test and extract resume metrics

---

## Known Constraints

- **OSRM public server**: sequential requests only, no parallel bursts
- **Overpass API**: mirrors tried sequentially with compliant headers; no retry on 403/406
- **Score cache**: 24h TTL in `chrome.storage.local`, keyed by MLS number or address
- **Extension auth**: token stored in `chrome.storage.sync`, set via `onMessageExternal` from web app
- **Debug panels**: gated behind `__PS_DEBUG__ = false` constant for production builds
- **Workers runtime**: no Node.js builtins; Claude API called via raw fetch, not SDK
- **Next.js canary**: dynamic route params and `searchParams` are Promises (differs from stable)
- **Batch waypoint replacement**: deletes before inserting — if insertion fails, the previous set is lost. A database RPC or transaction would be safer
- **SPA navigation detection**: MutationObserver on pathname only; search/hash changes do not reset sidebar state

---

## Guidance for Future Changes

- Keep Claude API calls server-side only — never expose `ANTHROPIC_API_KEY` to client code
- Do not send raw preference text to Claude before prompt-injection checks pass
- Keep `processed_factors` hidden from user-facing dashboard UI
- Keep OSM factor categories constrained to `FACTOR_CATEGORIES` — do not let Claude invent tags
- To add a new amenity category, update both `FACTOR_CATEGORIES` and `CATEGORY_CONFIG`
- This project uses Next.js canary — some APIs differ from stable. Check current docs before changing framework-specific code
- Treat `extension/` as its own WXT package with separate dependencies and scripts
- Treat `cloudflare-worker/` as its own package with separate dependencies and scripts
- All Overpass queries must go through the Cloudflare Worker — direct calls from the extension are blocked by CORS
- OSRM coordinate format is `{longitude},{latitude}` — not lat,lng. Double-check order when adding new OSRM calls
- Debug panels should be removed or gated behind a dev flag before shipping to end users
- Apply production security hardening before any public release

---

## Out of Scope

- Firefox-specific store submission (build works, submission is later)
- Safari port
- In-extension account creation or onboarding
- Listing search within the popup
- Push notifications
- Payment or subscription gating
- Brand design tokens (use neutral placeholder styles)
- Transit commute scoring (requires paid Google Distance Matrix)

---

## Git Context

The `extension` branch contains all commits from `main`. Recent work has been on the `extension` branch. The web app, extension, and Worker are in the same repo.

## AI Agent Files

- `AGENTS.md` and `CLAUDE.md` are auto-generated by Next.js canary's agent rules feature
- `AGENTS.md` contains guidance about the canary API surface — check `node_modules/next/dist/docs/` before writing Next-specific code
- Can be disabled with `agentRules: false` in `next.config`

---

## Cross-Reference

| Document | Covers |
|---|---|
| `PropertyScout_Metrics_Plan.md` | Analytics events table, beta test options, SQL queries for resume metrics, privacy considerations |
| `PropertyScout_Production_Security_Hardening.md` | Four security changes required before shipping (origins, storage, sender validation, host permissions) |
