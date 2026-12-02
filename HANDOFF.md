# Handoff — 2026-12-01 (end of session 2)

## Status

v1 plus this session's additions work locally and are verified; **not deployed yet**. Deploying is the next job:
the owner can't use it on their phone until it's online.

Verified at the end of this session:
- `npm run check`: 0 errors. `npm test`: 40 tests pass (`core.test.ts`, `drive.test.ts`).
- `npm run build` succeeds and the cron wrapper is applied.
- Every UI change was exercised in the browser at 390×844, including touch drag (CDP touch events).
- Earlier, in session 1: every ingest stage runs OK against the live APIs, and the scheduled handler fires under `wrangler dev`.

Not exercised yet: adding a custom resort through `/manage` search (the
`nearestSnotel()` lookup is untested), deleting saved items or days, and alert rules firing on real data.

## Done this session (2026-12-01)

- **Broken dev install fixed.** A `pnpm install` on top of the npm tree made Vite load two copies of Kit's client,
  so `invalidateAll` did nothing and `deserialize` threw: nothing updated until a refresh. Reinstalled with
  `npm ci`; the stray `pnpm-lock.yaml` was moved out of the repo. CLAUDE.md now says npm only.
- **Organize tab:** pin, unpin and reorder update instantly and save through one `order` action (the full pinned
  list, so the latest save wins). Drag handle ⠿ for touch and mouse (Pointer Events, listeners on `window`
  because re-rendering drops pointer capture), plus arrow keys. A "Saving… / Saved ✓" pill covers every form on
  the page. Drag math: `src/lib/core/reorder.ts`. The Forecast tab's ☆ keeps its optimistic state after a save.
- **"Next 3 days | This weekend" toggle** on the Forecast tab. Weekend = the coming Sat + Sun only (owner's
  call); today counts until 10 am. It drives the pick, the ticket tiers, the "Best bet" and "Most snow" sorts,
  the snow stake, which shows Sat–Sun snow (`windowSnow()`: Fri 4 pm to Sun 4 pm), and the chairlift, which
  slides to Fri–Sun (`summary.weekendChairs`, built by `buildWeekendChairs()` in `snow.ts`; summaries built
  before this fall back to the next 72 h until the next ingest). Code: `weekendDates()`, `windowSnow()`, and the `window` option in `recommend.ts`.
- **FAQ at `/help`**, linked from "How it works" at the bottom of the Forecast tab and from Organize (the "?"
  next to the sort menu was removed at the owner's request). Sections: Forecast tab, Driving, The score, The
  forecast, Organizing & alerts. It quotes live settings. **Keep it in step when scoring, drive or alert rules
  change.**
- **"My order" sort** = pinned in Organize order, then the rest A to Z (unpinned used to follow a stale
  `sort_order`).
- **When to leave** (`src/lib/core/drive.ts`, tests in `drive.test.ts`). The owner sets an arrival time
  (`arriveBy`, default **08:30**, "Arrival time" on the Alerts tab) and the app works back to a leave time per
  resort and day:
  - Drive = the resort's normal `drive_min` + delays at choke points (Floyd Hill, tunnel, Vail Pass, Berthoud,
    Rabbit Ears, Kenosha, Hoosier, Boulder Canyon), scaled by day type, month and storm size, + road-snow time
    at passes.
  - Offers leaving up to 1 h earlier only if that saves 15+ min (the owner doesn't need first chair).
  - US-285 route for Breck/Copper/Keystone; picked when faster or within 10 min ("better for our sanity").
  - `scoreDay` uses the predicted drive, so tunnel-skipping Winter Park and Eldora gain on jammed weekends.
  - Shown on each card ("Leave 6:45 Thu · 1 h 44 m"), in the pick (with a 🚗 tip), and on each resort page: a
    "When to leave" list for the next 7 days with a **page-only what-if arrival stepper** (− / + 15 min, or the
    native time picker; "Reset to 8:30" link; it doesn't change the saved default).
  - The delay numbers are **estimates** from CDOT's published patterns (`docs/research/drive-times.md`), not
    measurements. Routes exist only for the seeded resort ids; custom resorts get a plain drive.
- **Research:** `docs/research/drive-times.md` covers I-70 patterns, the 285 alternative, data sources (CDOT
  COtrip, Google/TomTom/Mapbox routing) and a privacy note: send a public origin, never the owner's home.

## Access control (added end of session 2)

Repo is public on GitHub (`wpknox/powder-tracker`). Owner and read-only viewer passcodes, fail-closed when
deployed without `APP_PASSCODE`, viewers get no personal pages or edit controls, 1.5 s delay on wrong codes,
noindex/robots + frame headers. Verified over HTTP on the wrangler build for stranger/viewer/owner and the
locked state; screenshots `.playwright-mcp/viewer-*.png`. Per-friend accounts with invite codes (own pins and
settings) were discussed and deferred until after deploy.

## Next: deploy (do this first)

1. The owner runs `! npx wrangler login` (needs a browser).
2. `npx wrangler d1 create powder-tracker`, then paste the returned `database_id` into `wrangler.jsonc`. It's
   currently the placeholder `00000000-0000-0000-0000-000000000000`.
3. `npm run db:migrate:remote`
4. `npm run deploy`. Note the `*.workers.dev` URL.
5. **Before opening the URL**, set `npx wrangler secret put APP_PASSCODE` (12+ chars). Until then the app
   answers 503 "locked" (cron still runs). Optionally `VIEWER_PASSCODE` for friends (read-only).
6. On the deployed site, run **Refresh** once from the Forecast tab. Then watch `npx wrangler tail` through a
   full hour of cron slots for `exceeded CPU` or failing stages.
7. Owner: open the URL in Safari → Share → Add to Home Screen. On the Alerts tab, check the arrival time (8:30),
   make a random ntfy topic, save, subscribe in the ntfy app, and press Send test. The remote DB starts empty,
   so pins, groups and settings need setting again (the local ones are test data).
8. Suggest `git init` and a first commit before deploying, so there's a known-good version to return to.

## After deploy: the owner's priorities

0. **Scoring v2: better weekend picks (owner raised 2026-12-01; design agreed in outline, not built).**
   The owner's example: Vail shows 12″ for the weekend but rates "Skip" (score ~15). Why:
   - The score rates one day (`bestPerResort` → single best `DaySummary`), so Fri-night + Sat snow doesn't help
     Sunday, even though it's still fresh.
   - It only sees new snow: no base depth or earlier-in-the-week snow, so a deep base with 2″ fresh rates the
     same as a bare one with 2″.
   - Tiers are absolute (Skip < 25). A weekend skier needs "where's best", not "whether to go".
   - The drive penalty for Vail (2 h 40 m at 2″/h past the first hour) is about 3″. It's a setting.
   Proposed changes (confirm with the owner before building):
   - **Storm total:** count snow from the previous 24–72 h with decaying weight, not just the overnight window.
   - **Conditions part:** from SNOTEL data already collected (`obs` depth and new snow, `obs_daily` history):
     early-season thin-cover penalty, the last 7 days' snow, and how a resort compares with the others (one or
     two resorts getting much more snow this season rank higher). SNOTEL sits near, not at, the resorts: use it
     to compare resorts, not as the resort's base.
   - **Two ratings:** Powder (today's Go / Worth it / Skip) and Ski day (powder + conditions − crowds − drive,
     ranked across resorts). Weekend mode's pick and "Best bet" use Ski day, so there's always a best option.
   - Update the FAQ ("How is the score worked out?", "Go / Worth it / Skip") when it ships.
   Open questions for the owner: is early-season thin cover a hard "don't go" or just a penalty? Should Ski day
   show its own label on the card, or replace the tier in weekend mode?

1. **Slopes / Strava sync.** The owner wants this. Stage 1 (manual GPX export from Slopes → upload on My days)
   is done. Stage 2: Slopes can post to Strava, so pull days from the Strava API (OAuth + a sync stage in its
   own cron slot). Needs design: OAuth app registration (owner), token storage in D1, matching activities to
   ski days. Ask first whether the owner already uses Strava.
2. **Resort snow reports: link, don't scrape (owner's decision 2026-12-01).** Scraping each resort is too
   brittle. Every seeded resort already has an official `report_url`, shown under **Links** on its page and
   editable with ✎ on Organize. To finish:
   - Make it more prominent: a "Snow report ↗" button near the top of the resort page, and maybe on the card or
     the pick.
   - Fill in `cams_url` (webcams) for the seeded resorts; it's empty now.
   - When adding a custom resort, prompt for its report URL.
3. **Drive times, next steps** (see the research doc):
   - The owner drives a few weekends and reports how far off the predictions were; then tune `PEAK`, `DAY`,
     `MONTH` and `roadSnowDelay` in `drive.ts`.
   - The drive home (Sunday eastbound is often the worst leg) isn't counted yet.
   - CDOT COtrip live feed (free key; the owner must sign up): live closures, chain law and Kenosha wind, plus
     logging segment times each cron slot to learn real patterns. Put it in its own `STAGES` slot.
   - Custom resorts have no route; consider a route picker in the resort editor.
4. Auto-tune each resort's `ratio_adj` from `forecast_daily` vs `obs_daily` after a few storms.
5. Open ideas from the brainstorm doc: lift waits, friends, and pass-aware picks (groups like Ikon/Epic already
   work as manual filters).

## Loose ends

- **At the end of this session `api.open-meteo.com` (the main forecast API) timed out from this machine, while
  `ensemble-api.open-meteo.com` answered in 0.6 s.** The forecast stages fail with `fetch failed` until it's back.
  It isn't caused by the code. Re-check with `curl -m 15 https://api.open-meteo.com/` before deploying; if it
  persists, look at Open-Meteo's status and the `getJson` timeout in `sources.ts`.
- The dev server logs `TSCONFIG_ERROR: Failed to load tsconfig '$app/tsconfig'` during Vite's dependency scan
  and skips pre-bundling. The app works; worth a look if dev startup gets slow.

- The local D1 (`.wrangler/state`) holds test data: a Loveland snapshot and trip watch, a Nov 28 Loveland ski
  day, pins in the owner's order (Winter Park, Copper, Breck, Steamboat, Vail, A-Basin), Ikon / Epic / Day trips
  groups, arrival 08:30, and ntfy topic `powder-b4pdfgujuzes`. It doesn't affect the remote DB. To reset:
  delete `.wrangler/state` and run `npm run db:migrate:local`.
- A dev server may still be running on :5173 (started in the background this session).
- When forecasts look wrong, check the snow ratio table and `rangeFor` consensus in `src/lib/core/snow.ts`
  first, then the scoring weights in `src/lib/core/recommend.ts`. When drive times look wrong, check
  `drive.ts`. All of these thresholds are rules of thumb not yet tuned against real outcomes.
- The README's "What it does" table and "Not built yet" list predate this session. Update them when deploying
  (Forecast toggle, When to leave, FAQ, the decision to link out to snow reports).
