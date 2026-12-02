# Powder Tracker

A personal OpenSnow-style powder forecast for your Colorado resorts, built from the
"DIY OpenSnow Brainstorm" doc and visual direction **D (lift ticket + chairlift + snow stake)**.
It installs on your phone's home screen, works offline with the last forecast, and runs free on Cloudflare.

## What it does

| Tab | What's on it |
| --- | --- |
| **Forecast** | Lift-ticket card per resort: 72 h chairlift (each chair = 6 h, filled by how hard it snows), snow stake with the likely range, Go / Worth it / Skip stub, one falling flake per inch. "Where to go" pick on top with its score broken down and a "why not X?" line. Filter by Pinned / All / your groups; sort by your order, best bet, most snow or closest. ☆ pins a resort. |
| **Resort page** | 72 h hourly chart with a Blend / HRRR / ECMWF / GFS toggle, 15-day bars with ensemble whiskers (faded past day 7), tap a day for Overnight (4 pm–6 am) vs Day (6 am–4 pm), temps, gusts, snow level and rain risk, NWS second opinion, SNOTEL measured snow, forecast vs reality, links (snow report, NWS, CAIC, AFD). Save a forecast snapshot or watch a trip. |
| **Snow obs** | SNOTEL depth, overnight / 24 h / 72 h new snow, SWE and a 72 h depth sparkline for every resort. |
| **Saved** | Trip watches (countdown, forecast for your dates, measured snow afterwards) and forecast snapshots ("then vs now vs what fell"). Notes on both. |
| **My days** | Log a ski day with a 1–5 rating and notes; drop in a Slopes GPX (Logbook → ⋯ → Export As → GPX → Active Time) for runs, lifts, vertical and top speed. Each day shows the forecast and measured snow. Season totals and Ikon days. |
| **Alerts** | ntfy push: favorite ≥ 6″ in 48 h with the low end ≥ 3″; ≥ 4″ measured overnight; 6 am digest only when something changed by 2″+ (includes trip watches). Deduped per storm. Also: how much an hour of driving is worth to you. |
| **When to leave** | Set an arrival time (default 8:30, Alerts tab). Each card and resort page says when to leave, from predicted traffic at I-70 choke points, holidays and snow on the passes, and suggests US-285 to Summit County when it's as good. Details: `src/lib/core/drive.ts`, `docs/research/drive-times.md`. |
| **How it works** | FAQ at `/help`: sorting, the weekend toggle, driving, the score and the forecast. |
| **Organize** | Reorder pinned resorts, edit elevations / drive time / crowd draw / SNOTEL stations / snow-ratio tune, create groups, and add any resort by search (nearest SNOTEL station is linked automatically). |

## How the forecast works

- **Models:** Open-Meteo HRRR (0–~60 h), ECMWF IFS 9 km (to 15 days) and GFS, requested at each resort's
  "forecast at" elevation (about ⅔ up the mountain). The hourly blend uses HRRR for the first 48 h, then ECMWF.
- **Snow ratio:** Open-Meteo's flat 7:1 is replaced with a temperature-based ratio (8:1 near freezing up to 17:1 in
  the dendritic zone), times a per-resort tune you can adjust once you've compared against SNOTEL.
- **Headline + range:** the headline is the median of the models that cover the window plus the ECMWF ensemble
  median. GFS sits out while HRRR covers the window, because GFS-seamless *is* HRRR there. The range is the
  51-member ensemble's 10th–90th percentile, widened to include every model. A wide range means the models
  disagree, so wait a day.
- **Pick score (v1, rules you can read):** halfway between the low end and the headline for overnight snow plus
  half credit for daytime snow; a bonus for cold snow; penalties for wind and rain risk; a crowd discount
  (weekend/holiday × closeness to Denver × storm size × resort size); and a drive penalty (inches per extra hour,
  set on the Alerts tab). Go ≥ 50, Worth it ≥ 25.

All of this lives in `src/lib/core/` as pure functions with unit tests (`npm test`).

## Architecture

```
cron (every 5 min) ──► Worker scheduled() ──► one small ingest stage ──► D1
                                                                         ▲
phone ──► SvelteKit pages (same Worker) ── read only ────────────────────┘
       ◄── ntfy push (alerts stage)
```

- **One Cloudflare Worker** serves the SvelteKit app and runs the cron (`scripts/add-cron.mjs` wraps the
  adapter's output with a `scheduled()` handler). Cloudflare Pages is no longer supported by the SvelteKit
  adapter, so this deploys as a Worker with static assets.
- **Staged ingest** (`src/lib/server/ingest.ts`): each 5-minute slot does one small job, so every run stays inside
  the free plan's 10 ms CPU limit. Forecasts, ensembles and SNOTEL refresh hourly; NWS every ~3 h.
  The **Refresh** button on the Forecast tab runs the same stages on demand.
- **D1** stores one JSON blob per resort per run (not one row per hour), precomputed summaries, SNOTEL daily
  rows, the 6 am forecast per day (for forecast vs reality), saved items, ski days and settings.
  Old runs are pruned after 2 days.

## Run it locally

```sh
npm install
npm run db:migrate:local
npm run dev            # http://localhost:5173 — first visit fetches forecasts
npm test               # unit tests for the forecast, scoring, alerts, SNOTEL and GPX logic
npm run check          # type check
npm run preview        # production build under wrangler, with cron testing:
                       # curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=*/5+*+*+*+*"
```

## Deploy

```sh
npx wrangler login
npx wrangler d1 create powder-tracker           # paste the database_id into wrangler.jsonc
npm run db:migrate:remote
npm run deploy
```

Then open the `*.workers.dev` URL on your phone and **Add to Home Screen** (Safari: Share → Add to Home Screen).

**Set a passcode before first use.** Deployed without one, the app refuses to serve anything (it runs open
only on localhost). Passcodes must be 12+ characters; the login slows down after a wrong guess.

```sh
npx wrangler secret put APP_PASSCODE      # you: full access
npx wrangler secret put VIEWER_PASSCODE   # optional, for friends: read-only
```

| | Owner (`APP_PASSCODE`) | Viewer (`VIEWER_PASSCODE`) |
|---|---|---|
| Forecast, resort pages, Snow obs, FAQ | ✓ | ✓ |
| Pin, organize, Refresh, save, groups | ✓ | – |
| Saved, My days, Alerts (ntfy topic, arrival time) | ✓ | hidden, 403 |

Changing a passcode signs out everyone who used it. Secrets live only in Cloudflare (`wrangler secret`),
never in the repo; for local testing put them in `.dev.vars`, which git ignores. Each copy of this app is
one person's: someone who wants their own deploys it to their own Cloudflare account and database.

## Costs and limits

Expected cost is $0: about 288 cron runs a day, roughly 2,000 D1 row writes a day and about 200 Open-Meteo calls a
day, all well under the free limits. If a stage ever hits the free plan's 10 ms CPU limit (watch the Worker's logs
for `exceeded CPU`), Workers Paid ($5/mo) removes it.

## Not built yet (from the doc)

- Resort snow reports are **linked, not scraped** (owner's decision): each resort page links to the official report. Scrapers per resort would be too brittle.
- Automatic Strava bridge for Slopes days (stage 2). Manual GPX upload (stage 1) is in.
- Auto-tuning snow ratios from the forecast-vs-SNOTEL history. The data is being collected (`forecast_daily`,
  `obs_daily`) and the per-resort "snow ratio tune" is editable.
- Live lift waits, I-70 closures, and friends / pass-aware picks (open questions in the doc).

Weather data by [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), NWS and NRCS SNOTEL.
