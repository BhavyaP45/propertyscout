# Property Scout Web

Next.js 14 + Supabase web application for Property Scout onboarding and profile management.

## Stack

- Next.js 14 App Router + TypeScript
- Supabase Auth (`@supabase/ssr`) with Google OAuth (PKCE)
- Supabase Postgres with RLS (`profiles`, `waypoints`)
- Tailwind CSS
- TanStack Query for optimistic mutations
- React Hook Form + Zod validation
- Mapbox GL JS + Geocoding API

## Environment Variables

Copy `.env.example` to `.env.local` and set values:

```bash
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
NEXT_PUBLIC_MAPBOX_TOKEN=...
```

## Local Development

```bash
npm install
npm run dev
```

## Supabase Setup

1. Run SQL migration in `supabase/migrations/20260312000000_initial_schema.sql`
2. Enable Google OAuth provider in Supabase Auth
3. Set redirect URL to `http://localhost:3000/auth/callback`
4. Generate type definitions when schema changes:

```bash
npx supabase gen types typescript --project-id <your-project-id> --schema public > types/database.types.ts
```

## Implemented Routes

- `/` landing page with Google sign-in
- `/auth/callback` OAuth exchange and redirect logic
- `/onboarding/map` waypoint map onboarding step
- `/onboarding/preferences` preference text onboarding step
- `/dashboard` profile summary and editing hub

## API Routes

- `GET/POST /api/waypoints`
- `PATCH/DELETE /api/waypoints/:id`
- `PATCH /api/profile/preferences`
- `DELETE /api/profile`
