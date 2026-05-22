# PropertyScout — Brand Kit

Last updated: May 22, 2026

---

## Brand Identity

**Vibe:** Playful and punchy. Think Cash App meets Duolingo — confident, energetic, zero corporate energy. Built for uni students and young adults navigating Ontario's rental and housing market.

**Wordmark style:** All lowercase `propertyscout` — no camelCase in the brand mark. Lowercase reads younger and more approachable.

**Voice in one line:** A friend who already found their apartment and is helping you find yours.

---

## Color Palette

### Primary — Mango

The lead color. Primary buttons, score rings, the thing your eye hits first. It says "tap me" and "this matters."

| Stop | Hex | Usage |
|---|---|---|
| Mango Light | `#FFF3E5` | Backgrounds, warning-adjacent surfaces |
| Mango Pale | `#FFD19A` | Hover states, light fills |
| Mango (primary) | `#FF8A29` | CTAs, score rings, primary actions |
| Mango Deep | `#CC6400` | Text on mango-light backgrounds, pressed states |

### Positive — Lime

The thumbs up. Strengths, success states, good amenity counts.

| Stop | Hex | Usage |
|---|---|---|
| Lime Light | `#E5FBF0` | Success backgrounds, strength pill fills |
| Lime Pale | `#90EDBE` | Hover states, light accents |
| Lime (primary) | `#3DD68C` | Success indicators, positive scores |
| Lime Deep | `#1A8F55` | Text on lime-light backgrounds |

### Accent — Grape

The brain. AI breakdowns, secondary CTAs, anything that signals "smart thing happening behind the scenes."

| Stop | Hex | Usage |
|---|---|---|
| Grape Light | `#F0EAFE` | AI feature backgrounds |
| Grape Pale | `#C4B5FD` | Hover states, ghost button borders |
| Grape (primary) | `#8B5CF6` | Secondary buttons, AI features, flair |
| Grape Deep | `#5B21B6` | Text on grape-light backgrounds |

### Neutrals

Cool purple-gray tones. Never sterile white — always a hint of purple-gray warmth.

| Name | Hex | Usage |
|---|---|---|
| White | `#FEFEFE` | Page backgrounds |
| Cloud | `#F4F3F8` | Surface backgrounds, card fills, score card bg |
| Mist | `#9C98B0` | Tertiary text, placeholders, subtle labels |
| Slate | `#64607A` | Secondary text, body copy |
| Midnight | `#1A1625` | Primary text, headings |

### CSS Variables

```css
:root {
  --ps-mango: #FF8A29;
  --ps-mango-light: #FFF3E5;
  --ps-mango-pale: #FFD19A;
  --ps-mango-deep: #CC6400;

  --ps-lime: #3DD68C;
  --ps-lime-light: #E5FBF0;
  --ps-lime-pale: #90EDBE;
  --ps-lime-deep: #1A8F55;

  --ps-grape: #8B5CF6;
  --ps-grape-light: #F0EAFE;
  --ps-grape-pale: #C4B5FD;
  --ps-grape-deep: #5B21B6;

  --ps-midnight: #1A1625;
  --ps-slate: #64607A;
  --ps-mist: #9C98B0;
  --ps-cloud: #F4F3F8;
  --ps-white: #FEFEFE;
}
```

---

## Typography

### Display — Bricolage Grotesque

Variable optical-size grotesque with chunky, slightly irregular letterforms. Feels handmade without being gimmicky. Used for headings, the wordmark, score numbers, and any text that needs to grab attention.

- Source: Google Fonts (free)
- Weights used: 400, 600, 700, 800
- Optical size range: 12–96
- Letter-spacing: `-1px` to `-1.5px` at display sizes (28px+)

### Body — Outfit

Geometric sans-serif with rounded terminals. Modern and casual at small sizes, clean and legible in long-form body text. Used for body copy, UI labels, buttons, pills, metadata.

- Source: Google Fonts (free)
- Weights used: 300, 400, 500, 600
- Letter-spacing: default (no adjustment needed)

### Font Import

```css
@import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,600;12..96,700;12..96,800&family=Outfit:wght@300;400;500;600&display=swap');
```

### CSS Variables

```css
:root {
  --ff-display: 'Bricolage Grotesque', sans-serif;
  --ff-body: 'Outfit', sans-serif;
}
```

### Type Scale

| Size | Weight | Font | Usage |
|---|---|---|---|
| 28px+ | 800 | Display | Hero headings, page titles |
| 20px | 600–700 | Display | Section headings, score numbers |
| 16px | 500 | Body | Subheadings, card titles |
| 15px | 400 | Body | Body copy, descriptions |
| 14px | 400–500 | Body | UI labels, button text |
| 12px | 400 | Body | Metadata, captions, pills |
| 11px | 500 | Body | Section labels (uppercase, letter-spacing: 0.15em) |

---

## Logo

Two variants. All use lowercase `propertyscout`.

### Icon

Mango rounded square with white house elements. One design used everywhere — app icon, favicon, extension icons (16, 32, 48, 128px), and as the leading element in the icon + wordmark lockup.

**Icon construction:**
- Mango rounded square (`rx="14"` at 52px; scale `rx` proportionally at other sizes)
- White roof stroke (`stroke-width: 3.5`, `stroke-linecap: round`, `stroke-linejoin: round`)
- Semi-transparent white house body (`rx="3"`, `opacity: 0.35`)
- White circle (r=5) centered on the house body
- Mango dot (r=2) centered inside the white circle — creates the bullseye/radar motif

### Icon + Wordmark

The same icon followed by the wordmark (`property` in Midnight, `scout` in Mango, Bricolage Grotesque 800). Used for the web app header, Chrome Web Store listing, marketing materials, and any context where brand recognition matters alongside the name.

### Wordmark Only

Text-only fallback in Bricolage Grotesque 800. `property` in Midnight, `scout` in Mango. Used in tight horizontal spaces where the icon would be too small to read.

---

## UI Tokens

### Buttons

Four button styles:

| Style | Background | Text | Border | Usage |
|---|---|---|---|---|
| Primary | `--ps-mango` | `#fff` | none | Main CTA — "Score this listing" |
| Secondary | `--ps-grape` | `#fff` | none | Secondary actions — "View breakdown" |
| Ghost | transparent | `--ps-grape` | `2px solid --ps-grape-pale` | Tertiary — "Add waypoint" |
| Soft | `--ps-lime-light` | `--ps-lime-deep` | none | Positive/low-priority — "Save for later" |

All buttons: `border-radius: 12px`, `padding: 11px 24px`, `font-weight: 600`, `font-size: 14px`, `font-family: var(--ff-body)`.

Active state: `transform: scale(0.96)`.

### Score Ring

- Track: `--ps-cloud` (`#F4F3F8`), 6px stroke
- Progress: `--ps-mango` (`#FF8A29`), 6px stroke, `stroke-linecap: round`
- Score number: Bricolage Grotesque 800, 26px, Midnight
- Denominator: Outfit 400, 11px, Mist

### Strength/Weakness Pills

- Strength: `background: --ps-lime-light`, `color: --ps-lime-deep`, Tabler icon prefix
- Weakness: `background: --ps-mango-light`, `color: --ps-mango-deep`, Tabler icon prefix
- All pills: `border-radius: 20px`, `padding: 3px 10px`, `font-size: 11px`, `font-weight: 600`

### Score Card

- Background: `--ps-cloud`
- Border: `0.5px solid` border-tertiary
- Border-radius: `16px`
- Padding: `18px 22px`
- Layout: flex row, score ring left, details right
- Address: Bricolage Grotesque 700, 16px, Midnight
- Metadata: Outfit 400, 12px, Mist

### Section Labels

Uppercase, `letter-spacing: 0.15em`, `font-size: 12px`, `font-weight: 500`, Outfit, color Mist. Optional oversized section number (Bricolage Grotesque 800, 48px, Cloud) as a background element.

### General Tokens

| Token | Value |
|---|---|
| Border radius (buttons) | 12px |
| Border radius (cards) | 14–16px |
| Border radius (pills) | 20px (full pill) |
| Border width | 0.5px default, 2px for ghost buttons and featured items |
| Border color | Use platform border-tertiary variable |
| Card background | `--ps-cloud` for contained cards, transparent for page-level |

---

## Tone of Voice

### Principles

- Talk like a friend who's already been through the apartment hunt
- Specific over vague — "12-minute walk to campus" not "conveniently located"
- Numbers over adjectives — "3 grocery stores within 500m" not "great amenity access"
- Casual but never sloppy
- Use "you" and "your" — it's their home, not a data point
- Confident but never condescending

### Examples

| Do say | Don't say |
|---|---|
| "12-minute walk to campus. Three grocery stores within 500m. Yeah, this one's solid." | "Our AI-driven scoring algorithm has computed optimal proximity metrics for this listing." |
| "Heads up — zero grocery stores in walking distance. You'd be driving for every carton of milk." | "Insufficient amenity density detected within the configured search radius parameters." |
| "You'd save 20 minutes off your morning commute compared to your current place." | "Leveraging geospatial intelligence to surface actionable location insights." |
| "This place scored 81. It's close to everything you care about." | "The composite weighted score derived from multi-factor analysis is 81." |

---

## Icon System

Use Tabler Icons (outline style only) throughout the UI. Common icons:

| Context | Icon |
|---|---|
| Score/lightning | `ti-bolt` |
| Parks/nature | `ti-trees` |
| Schools/campus | `ti-school` |
| Driving/commute | `ti-car` |
| Walking | `ti-walk` |
| Groceries | `ti-shopping-cart` |
| Home/listing | `ti-home` |
| Waypoint/pin | `ti-map-pin` |
| Search | `ti-search` |
| Settings | `ti-settings` |
| Expand/collapse | `ti-chevron-down` |
| Success/check | `ti-check` |
| Warning/alert | `ti-alert-triangle` |
| Close | `ti-x` |

Sizing: 12px inside pills, 16px inline with text, 20px as leading icons in buttons and cards.

---

## Cross-Reference

| Document | Covers |
|---|---|
| `PropertyScout_Project.md` | Architecture, codebase, build phases, scoring formula, security model |
| `PropertyScout_Metrics_Plan.md` | Analytics events, beta test options, SQL queries for resume metrics |
| `PropertyScout_Production_Security_Hardening.md` | Security changes required before shipping |
