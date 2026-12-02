# Powder Tracker

A personal OpenSnow-style powder forecast for your Colorado resorts, built from the
"DIY OpenSnow Brainstorm" doc and visual direction **D (lift ticket + chairlift + snow stake)**.
It installs on your phone's home screen, works offline with the last forecast, and runs free on Cloudflare.

## What it does

| Tab | What's on it |
| --- | --- |
| **Forecast** | Lift-ticket card per resort: 72 h chairlift (each chair = 6 h, filled by how hard it snows), snow stake with the likely range, Go / Worth it / Skip stub, one falling flake per inch, a 💨 tag when wind holds are likely and ☀️ for bluebird days (NWS sky cover ≤ 30% with 3″+ fresh). "Where to go" pick on top with its score broken down and a "why not X?" line. **Next 3 days / This weekend** toggle: the weekend pick ranks by **Ski day** (powder + recent snow + base − crowds − drive), so there's always a best bet. Roads banner (live COtrip) and a Dump board (most measured snow, last 3 days; most forecast, next 7). Filter by Pinned / All / your groups; sort by your order, best bet, most snow or closest. ☆ pins a resort. With passes set up, cards show "Epic · 2 left" or "🎟 ticket" and the pick counts the cost. |
| **Glance** | `/glance`: one screen like a widget: both picks, the five snowiest pinned resorts (next 72 h · weekend) and any closure or chain law on the way. Refreshes every 10 min. Android home-screen shortcuts (long-press the icon): This weekend, Glance, Roads, Log a ski day. |
| **Resort page** | Snow report / Webcams / Share buttons up top. 72 h hourly chart with a Blend / HRRR / ECMWF / GFS toggle, 15-day bars with ensemble whiskers (faded past day 7), tap a day for Overnight (4 pm–6 am) vs Day (6 am–4 pm), temps, gusts (with a lift-hold read), where the snow line sits on the mountain, Powder and Ski day breakdowns, NWS second opinion, SNOTEL measured snow, forecast vs reality, links (snow report, NWS, CAIC, AFD). Save a forecast snapshot or watch a trip. |
| **Snow obs** | SNOTEL depth, overnight / 24 h / 72 h new snow, SWE and a 72 h depth sparkline for every resort. |
| **Saved** | Trip watches (countdown, forecast for your dates, measured snow afterward) and forecast snapshots ("then vs now vs what fell"). Notes on both. |
| **My days** | Log a ski day with a 1–5 rating and notes; drop in a Slopes GPX (Logbook → ⋯ → Export As → GPX → Active Time) for runs, lifts, vertical and top speed; or **connect Strava** and ski/snowboard activities (Slopes can post to Strava) come in each evening, matched to the nearest resort. Each day shows the forecast and measured snow. Season stats: days, vertical, powder days (SNOTEL 6″+ that morning), average rating, pass use ("Epic 1 of 3"), days by month and by resort, biggest day and top speed. |
| **Alerts** | ntfy push: favorite ≥ 6″ in 48 h with the low end ≥ 3″; ≥ 4″ measured overnight; 6 am digest only when something changed by 2″+ (includes trip watches); road closures on the way to a pinned resort (4–10 am on drive days). Deduped per storm / per road event. Also: how much an hour of driving is worth to you, when you leave the resort, and **Your passes** (each group as unlimited or N days, and what a lift ticket costs in inches of snow). Links to **Friends**. |
| **When to leave** | Set an arrival time (default 8:30, Alerts tab). Each card and resort page says when to leave, from predicted traffic at I-70 choke points, holidays and snow on the passes, and suggests US-285 to Summit County when it's as good. It also shows the **drive home** (eastbound I-70 on weekend afternoons, set "Leave the resort" on Alerts) and when waiting it out saves 20+ min. Today's times also count **live COtrip** closures, chain/traction law, crashes and icy roads on the resort's route (a closed I-70 sends you over 285), and Kenosha Pass gusts of 45+ mph slow the 285 routes. Details: `src/lib/core/drive.ts`, `src/lib/core/roads.ts`, `docs/research/drive-times.md`. |
| **Roads** | `/roads`: everything COtrip reports on the ski corridors (I-70, US 40 Berthoud/Rabbit Ears, 285 + Hoosier, US 6, Boulder Canyon), with "drive home" marked, and links to each COtrip event. "This season so far" sums the logged closures, chain law and incidents per road (hours, weekend starts). Pushes (ntfy) on weekend/holiday/trip mornings when a road to a pinned resort is closed. |
| **Me** (friends) | A friend signed in with their own invite code picks their own pinned resorts and passes; their picks and tags follow them. |
| **How it works** | FAQ at `/help`: sorting, card tags, the weekend toggle, driving and roads, passes, the score, the forecast and alerts. |
| **Organize** | Reorder pinned resorts, edit elevations / drive time / crowd draw / SNOTEL stations / snow-ratio tune (with a one-tap suggestion once SNOTEL has measured 4+ storms against the forecast), create groups, and add any resort by search (nearest SNOTEL station is linked automatically; pick its route from Denver — I-70 exit, Berthoud, 285 or Boulder Canyon — for traffic, live roads and the drive home). |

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
- **Passes:** a resort on an unlimited pass costs nothing; a limited-pass day costs ¼ of a lift ticket (so a tie
  goes to the unlimited pass); off-pass or with the days used up, a full ticket (4″ by default). Limited days are
  counted from My days since Aug 1. Holiday blackout dates get a "check your pass" note, never a penalty.
  `src/lib/core/passes.ts`.
- **Ski day (v2, weekend mode):** the powder parts unclipped, plus snow from the 1–3 days before (½, ¼, ⅒), the
  last 7 days at SNOTEL (up to +3″), a thin-cover penalty under 24″ of SNOTEL depth (a penalty, never a veto)
  and ±2″ for a deeper or shallower base than the median resort. Logistic 0–100. `src/lib/core/skiday.ts`.

All of this lives in `src/lib/core/` as pure functions with unit tests (`npm test`).

## Architecture

```
cron (every 5 min) ──► Worker scheduled() ──► one small ingest stage ──► D1
cron (2, 7, 12… min) ─► roads stage (COtrip, Kenosha wind) ─────────────► D1
                                                                         ▲
phone ──► SvelteKit pages (same Worker) ── read only ────────────────────┘
       ◄── ntfy push (alerts stage)
```

- **One Cloudflare Worker** serves the SvelteKit app and runs the cron (`scripts/add-cron.mjs` wraps the
  adapter's output with a `scheduled()` handler). Cloudflare Pages is no longer supported by the SvelteKit
  adapter, so this deploys as a Worker with static assets.
- **Staged ingest** (`src/lib/server/ingest.ts`): each 5-minute slot does one small job, so every run stays inside
  the free plan's 10 ms CPU limit. Forecasts, ensembles and SNOTEL refresh hourly; NWS every ~3 h. A second
  cron (minutes 2, 7, 12…) fetches COtrip road feeds, one or two per run; the parser skips the map geometry
  (the winter-roads feed is ~1.7 MB), so a run costs well under 1 ms of parsing. Strava syncs from the
  housekeep slot in the evening.
  The **Refresh** button on the Forecast tab runs the same stages on demand.
- **D1** stores one JSON blob per resort per run (not one row per hour), precomputed summaries, SNOTEL daily
  rows, the 6 am forecast per day (for forecast vs reality), saved items, ski days, friends, a road log and
  settings (including the latest COtrip snapshots). Old runs are pruned after 2 days, road log rows after 400.

## Run it locally

```sh
npm install
npm run db:migrate:local
npm run dev            # http://localhost:5173 — first visit fetches forecasts
npm test               # unit tests for everything in src/lib/core (forecast, scoring, roads, passes, …)
npm run check          # type check
npm run lint           # ESLint + SonarJS (the SonarQube for IDE rules) + Svelte
npm run ci             # all of the above, then the production build
npm run preview        # production build under wrangler, with cron testing:
                       # curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=*/5+*+*+*+*"
```

## Deploy

Pushing to `main` deploys once Cloudflare Workers Builds is linked to the repo (Worker → Settings → Build:
build command **`npm run ci`**, deploy command `npx wrangler deploy`; the Cloudflare GitHub app also needs access
to the repo). A build command of plain `vite build` skips the cron wrapper and the forecasts stop updating. By hand:

```sh
npx wrangler login
npx wrangler d1 create powder-tracker           # first time: paste the database_id into wrangler.jsonc
npm run db:migrate:remote                       # after every pull that adds a file under migrations/
npm run ci && npx wrangler deploy               # what Workers Builds runs
```

(`npm run deploy` does the build and deploy in one step.) Then open the `*.workers.dev` URL on your phone and
**Add to Home Screen** (Safari: Share → Add to Home Screen).

**Set a passcode before first use.** Deployed without one, the app refuses to serve anything (it runs open
only on localhost). Passcodes must be 12+ characters; the login slows down after a wrong guess. Put them in
`.dev.vars` (git-ignored) and upload with `secret bulk`, which works anywhere; `wrangler secret put` needs a real
terminal (under a non-interactive shell it stores an empty value):

```sh
# .dev.vars
APP_PASSCODE=...        # you: full access
VIEWER_PASSCODE=...     # optional, for friends: read-only
npx wrangler secret bulk .dev.vars
```

| | Owner (`APP_PASSCODE`) | Friend (invite code) | Viewer (`VIEWER_PASSCODE`) |
|---|---|---|---|
| Forecast, Glance, resort pages, Snow obs, Roads, FAQ | ✓ | ✓ | ✓ |
| Their own pins and passes (picks fit them), on **Me** | – | ✓ | – |
| Pin for everyone, organize, Refresh, save, groups | ✓ | – | – |
| Saved, My days, Alerts (ntfy topic, arrival time), Strava, Friends | ✓ | hidden, 403 | hidden, 403 |

**Friends** (Alerts → Friends, `/friends`): make a code per friend; it's shown once (only a hash is stored) and
they sign in with it on the normal login page. "New code" replaces it; "Remove" signs them out at once. No secret
to set. Changing a passcode signs out everyone who used it. Secrets live only in Cloudflare, never in the repo. Each
copy of this app is one person's: someone who wants their own deploys it to their own Cloudflare account and database.

### Strava sync (optional)

1. On https://www.strava.com/settings/api create an app. **Authorization Callback Domain**: your Worker's host
   (e.g. `powder-tracker.<you>.workers.dev`, no `https://`).
2. Add `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET` to `.dev.vars` and run `npx wrangler secret bulk .dev.vars`
   (it uploads every line, so keep the passcodes in the file too, or use a separate file).
3. On **My days**, tap **Connect Strava** and approve. It imports this season's ski and snowboard activities,
   then checks each evening; **Sync now** runs it any time. In Slopes, turn on posting to Strava.

The tokens are stored in D1 (`settings._strava`) and only owner pages and the cron read them; **Disconnect**
revokes them on Strava and deletes them.

## Costs and limits

Expected cost is $0: about 576 cron runs a day (two crons), roughly 2,000 D1 row writes a day and about 200 Open-Meteo calls a
day, all well under the free limits. If a stage ever hits the free plan's 10 ms CPU limit (watch the Worker's logs
for `exceeded CPU`), Workers Paid ($5/mo) removes it.

## Not built yet (from the doc)

- Resort snow reports are **linked, not scraped** (owner's decision): each resort page links to the official report. Scrapers per resort would be too brittle.
- Live lift waits and live I-70 travel times (COtrip's speed data isn't in the public feed).
- A real iOS home-screen widget (it would need a native app; Glance stands in).
- Ski logs for friends, so their limited passes count down too.

Weather data by [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), NWS and NRCS SNOTEL. Road data: CDOT COtrip.
