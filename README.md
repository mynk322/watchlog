# Taste-first discovery

The home, `/swipe`, `/library`, and `/taste` routes work without secrets using a clearly labelled
starter collection and browser-local choices. `npm run dev` or `npm run build && npm start` can
run this guest preview. Missing account services never expose account routes or write APIs.

Production (`VERCEL_ENV=production`) still requires `DATABASE_URL`; when configured, the build
runs `prisma migrate deploy` before Next.js. Existing rows are not rewritten by discovery setup.

# Watchlog

A personal, dynamic log of every movie and series you've watched — plus what's next — sorted by release year, with high-res posters pulled live from TMDB.

## Stack

- **Next.js 16** (App Router, Turbopack) + TypeScript + Tailwind CSS v4
- **Prisma 7** + **Postgres** (Neon in production)
- **TMDB API** for search, posters, metadata, and India-prioritized watch-provider links
- Deployed on **Vercel**; catalog refresh runs every 6 hours via a GitHub Actions scheduled workflow (Vercel's free tier only allows daily cron, so this runs outside it)

## Local development

1. Copy `.env.example` to `.env` and fill in:
   - `DATABASE_URL` — a local or remote Postgres connection string
   - `TMDB_API_KEY` — a TMDB **API Read Access Token** (Settings → API on themoviedb.org)
   - `CRON_SECRET` — any random string, used to authorize `/api/cron/refresh`
2. Install dependencies and set up the database:
   ```bash
   npm install
   npx prisma migrate dev
   ```
3. Run the dev server:
   ```bash
   npm run dev
   ```

## How it works

- **Watched** / **Watchlist** — search TMDB from the header search bar, add a result to either list. Grid is grouped by release year, newest first.
- **Discover** — a trending row, cached in the DB and refreshed periodically so it's never empty.
- **Click a poster** — opens the best available "watch" link (India region prioritized, falling back to US/UK, then a Google search) in a new tab.
- **`/api/cron/refresh`** — re-fetches metadata for every saved title and repopulates the trending cache. Protected by `CRON_SECRET` (sent as a Bearer token). Triggered every 6 hours by `.github/workflows/refresh-catalog.yml`, which needs two repo secrets: `APP_URL` (the deployed site URL) and `CRON_SECRET` (matching the one set in Vercel).

## Deployment

Deployed via Vercel, connected to this GitHub repo for auto-deploy on push to `main`. Required production environment variables: `DATABASE_URL`, `TMDB_API_KEY`, `CRON_SECRET`.

### Google AdSense

Set `NEXT_PUBLIC_ADSENSE_CLIENT=ca-pub-1349726962406037` in the Watchlog deployment and redeploy. Leave it unset for environments that should not publish an AdSense account. Confirm the `google-adsense-account` meta tag and the public `/ads.txt` entry on the production domain, then request review in AdSense. Keep `NEXT_PUBLIC_AD_BANNERS_ENABLED=false` to verify ownership without serving ads.

For manual display ads, configure the numeric `NEXT_PUBLIC_AD_SLOT_TOP` (Discover, Lists, and title pages), `NEXT_PUBLIC_AD_SLOT_SIDEBAR`, and `NEXT_PUBLIC_AD_SLOT_INLINE` (title pages). Keep Auto ads off in AdSense to use only these placements. Unconfigured slots do not render; `NEXT_PUBLIC_AD_BANNERS_PLACEHOLDER=true` is for preview only.

Watchlog’s cookie banner controls whether the AdSense script loads; it is not a Google-certified consent management platform (CMP). Before serving ads where Google requires a certified CMP (including the EEA, UK, and Switzerland), set up and verify a [Google-certified CMP](https://support.google.com/adsense/answer/13554116) for the domain. Leave live ads disabled until those requirements are met.
