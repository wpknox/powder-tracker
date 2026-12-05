# Handoff — 2026-12-05 (session 6: weekend day chips, leave now)

## Status

**Live** at https://powder-tracker.misty-cell-863d.workers.dev, version `859864fc` (session 6, deployed by the
owner 2026-12-05 after `npm run ci`). Remote D1 has every migration through **0007** (`friends`); session 6 added none.
Both crons are deployed: `*/5` (forecast ingest) and `2-59/5` (roads).
`npm run ci`: 0 type errors, lint clean, 110 tests, build OK.

Verified after the deploy: strangers get redirected to `/login` (`/api/refresh` → 401), and both crons wrote
to D1 after 23:34 (forecast at 23:40; COtrip chain law and road reports at 23:37 and 23:42).
The local dev D1 (`.wrangler`) now also has migrations 0005–0007; `/help` and Organize were checked at
390×844 on a local build run with an empty passcode (`--var APP_PASSCODE:`).

## Next session

0. **Owner's pick for session 7 (2026-12-05): which other resorts to add, maybe just to track snow.** Today there
   are 10 seeded resorts, all Colorado, all scored as drives from home (Eldora 60 min … Steamboat 190 min).
   Talk it through with the owner before building:
   - Which ones? Colorado candidates not seeded: Beaver Creek, Aspen Snowmass (4 mountains), Crested Butte,
     Telluride, Wolf Creek, Monarch, Ski Cooper, Purgatory, Silverton, Powderhorn, Echo Mountain. Out of state
     (trip or bragging-rights tracking): Alta/Snowbird, Jackson Hole, Big Sky, Taos, Mammoth, etc. Their passes (Ikon/Epic) matter for picks.
   - A **"watch only" resort** (no drive): shows snow, Dump board and alerts, but is never a pick and has no leave
     times or road issues. Likely a column (e.g. `track_only`) in a new migration, honored by `bestPerResort` /
     `weekendPicks`, cards (no "Leave …"), the resort page (no When to leave), road alerts and Organize.
     Or: far resorts stay scored but are a trip, not a day (fly/drive the night before).
   - Out of state works for the forecast (Open-Meteo, NWS grids are national; `tz` is per resort), SNOTEL
     station ids carry the state (`"xxx:UT:SNTL"`), COtrip roads are Colorado only, and `drive.ts` routes are
     Colorado only (a plain drive falls back to `PLAIN`).
   - **CPU budget:** ingest does a third of the resorts per 5-min slot on a 10 ms limit. Doubling the list
     means checking `wrangler tail` for `exceeded CPU`, and maybe a fourth batch.
   - Seeded via a migration like `0002_seed.sql` (lat/lon, base/summit/forecast ft, SNOTEL, report/cam URLs),
     or let the owner add them on Organize (custom resorts already exist).

1. **Walk the owner through setup** (they asked for help with both): the Cloudflare GitHub app link so a push
   deploys again (steps just below), then the Strava API app (README → Strava sync) so the new paging gets a real
   run. Then: check the Roads banner and leave times on a snowy weekend morning.
2. **Drive home: keep moving (owner decision, 2026-12-02).** The owner will drive up to **30 min longer** to
   avoid sitting in stopped traffic, especially after skiing, and a closed road is never acceptable. Today
   `planHome` in `drive.ts` takes the quickest route and ignores `closed`. Build: drop closed routes when
   another is open; among the rest, within fastest + 30 min, prefer the least queue time (the `PEAK_HOME` and
   live-incident minutes, not free-flow minutes). Apply the same to the "better" leave-time tip. With tests.
3. `npx wrangler tail` for a few slots now and then: no `exceeded CPU`, and a road push fires once on a real
   closure (`alerts_sent` rows starting `road:`).
4. Later ideas (unchanged): tune `drive.ts` delays from `road_log` after a few storm weekends; ski logs for
   friends so their limited passes count down; check the snow-ratio suggestions once ~4 storms are logged.
5. Optional lint: with every SonarJS rule on, the leftovers are style rules outside the Sonar way profile
   (complexity a little over 10 in `days/+page.server.ts` load (20), `resort/[id]` load (18), `manage` update
   (14)). Splitting those would be the next tidy-up if the owner wants one.

## Session 6 (2026-12-05): owner feedback from a real Saturday

Owner: the app works well; two gaps. Deployed by the owner on 2026-12-05 as version `859864fc` (no migration); strangers still get `/login`, `/api/refresh` → 401.
- **Weekend Sat / Sun chips** (Forecast → This weekend): *Both days · Sat · Sun*. `weekendPicks()` in
  `recommend.ts` scores each weekend day once and returns the pick over both plus one per day; cards' stakes show
  that day's snow (`daySnow`). `weekendDays()` in `time.ts` keeps Saturday as a chip until noon
  (`TODAY_UNTIL_HOUR`), even after the 10 am rule drops it from the pick over both.
- **Today's leave time**: the resort page's When to leave keeps today until noon; past the planned time it shows
  "Now · there 11:24 am" (`planNow()` in `drive.ts`, same route choice as `planDrive` via `chooseRoute`).
  Picks and cards for today say "Leave now, there …" (`DayScore.goNow`, set when `extra.nowMin` is passed).
- Not done: a late arrival doesn't lower today's score, so at 9:30 the Saturday pick can still be a 3 h drive.

## Session 5 (2026-12-02): code review, bug fixes, docs

- **Review of session 4's code.** Default SonarJS (`npm run lint`) was already clean. With *every* SonarJS rule
  on, the hits were style rules outside the Sonar way profile, plus one real one: `makePick` took an unused
  `resorts` argument (removed, 9 call sites).
- **Behavior-neutral cleanups:** misplaced JSDoc in `drive.ts`/`roads.ts`; one `sha256` (in `friends.ts`) for both
  the role and friend cookies; a no-op filter in `getConditions`; one clock read in the resort loader; Organize's
  two confirm-then-save handlers share a `confirmed()` helper.
- **Bugs fixed (with tests):**
  1. `maybeBlackout` missed the Saturday after Thanksgiving (docs said Fri–Sat).
  2. Strava sync read only the first 100 activities (all sports) after the season start, so a busy fall could
     hide ski days for good. It now pages (`morePages`, 100 per page, up to 10 pages).
  3. Ski day's "Last 7 days" summed 8 days of SNOTEL; `getConditions` now reads the 7 days before today.
  4. Login's `?next=` accepted `/\host` (some browsers read it as another site). `safeNext()` in `access.ts`.
- **Not changed (a design question for the owner):** the drive home doesn't switch away from a closed route
  the way the drive up does.
- **Docs:** README (Glance, Me, passes, Kenosha wind, road history, season stats, two crons, lint/ci, deploy
  caveat), FAQ (card tags, road alerts, stale "doesn't see Kenosha wind", entries moved to the right sections),
  CLAUDE.md (manual deploys for now, layout, both crons). American spelling throughout (behavior, favorites,
  colored, canceled, neighbor, meters, modeled, afterward).

**Auto-deploy from GitHub still doesn't fire.** Pushing `51a37d4` produced no check run and the repo has no
webhooks, so the Cloudflare GitHub app isn't connected to this repo. Owner to-do: GitHub → Settings →
Applications → Cloudflare Workers and Pages → Repository access → add `powder-tracker`; then Cloudflare →
powder-tracker → Settings → Build → connect `wpknox/powder-tracker`, branch `main`, build `npm run ci`,
deploy `npx wrangler deploy`. Until then deploy by hand (README → Deploy) and run `npm run db:migrate:remote`
when a pull adds a migration.

## Session 4, part 2 (2026-12-02)

9. **Bluebird days** (`mountain.ts`: `daytimeSky`, `isBluebird`, `bluebirdDates`): NWS grid `skyCover` (already
   fetched by the NWS stage, no new request) → 9 am–3 pm mean per date; ≤ 30% cloud with 3″+ fresh in the 3 days
   before → ☀️ on cards, a pick chip, and a "Sky, 9–3" stat in the day view. `nowLocalHour` caches one
   `Intl.DateTimeFormat` per zone (construction was ~12 ms cold).
10. **Drive home** (`planHome` in `drive.ts`): eastbound `PEAK_HOME` curves (tunnel, Floyd Hill; Sunday ×1.2,
    Saturday ×0.7, holidays ×1.3), live COtrip events in the home direction, and a better leave time between
    1:30 and 7:30 pm when it saves 20+ min. New setting "Leave the resort" (Alerts, default 3:30 pm). Shown,
    not scored: 🏠 line on the pick (weekends/holidays or when waiting helps), "Home …" under When to leave when
    it's 15+ min over normal, and in the day view.
11. **Snow-ratio suggestions** (`src/lib/core/tune.ts`): median SNOTEL ÷ lead-1 forecast over 4+ storms (2″+),
    moved halfway (√) in 0.05 steps, shown on Organize's resort editor when off by 0.1+, one-tap Apply. Only
    storms forecast after the last change count (`settings._tuned:<id>`, set by Apply or a hand edit).
12. **Route picker for custom resorts** (migration **0005** `resorts.route`, applied local + remote):
    `customRoutes()` builds I-70-to-exit (Floyd always; tunnel west of exit 214; Vail Pass west of 190),
    I-70 + Berthoud, US 285, or Boulder Canyon. `routesFor(ref)` takes an id or `{ id, route }` everywhere
    (`planDrive`, `planHome`, `routeRoads`, road alerts). Seeded resorts keep their hand-built routes.
14. **Pass-aware picks** (`src/lib/core/passes.ts`, tests): owner holds **Ikon + a 3-day Epic** pass. Settings
    `passes` (group id → unlimited or N days) and `ticketIn` (default 4″) under "Your passes" on Alerts.
    Unlimited: no cost; limited: −¼ ticket and a "Epic · 2 left" tag (days = distinct `ski_days` dates since
    Aug 1 at that group's resorts, not counting resorts also on an unlimited pass); off-pass or used up: −ticket.
    Owner only (viewers get no pass cost or tags). Also removed a Denver neighborhood from the default
    `homeLabel` and a seed comment (it is still in git history).
15. **Road history** (migration **0006** `road_log`, applied local + remote): each roads run upserts closures,
    chain/traction law and incidents (first_seen/last_seen per COtrip id); housekeep prunes after 400 days.
    `/roads` shows "This season so far" (count, hours, weekend starts per road and kind, `roadHistory()`).
    Next: compare these against `LIVE_DELAY` / `PEAK_HOME` once a few storm weekends are logged.
16. **Holiday blackouts** (owner unsure of their Epic tier): `maybeBlackout()` in `passes.ts` flags Thanksgiving
    Fri–Sat, Dec 26–Jan 3, MLK and Presidents' Sat–Mon at limited-pass resorts as a 🎫 "check your pass" note
    on the pick. No penalty.
17. **Kenosha Pass wind**: Open-Meteo hourly gusts at 39.4136, −105.7578 in roads slot 2 (every 20 min) →
    `_wind:kenosha` {am: 5–10 am peak, pm: 1–7 pm peak}; `windDelay()` 45→5, 55→10, 65+→20 min on routes with
    the `kenosha` choke (up uses am, home uses pm); 💨 note under When to leave, in the drive tip and home tip.
18. **Season stats on My days** (`src/lib/core/season.ts`, tested): days (distinct dates), vertical, powder days
    (SNOTEL 6″+ that morning), average rating, pass use ("Epic 1 of 3", red when used up; counted like the
    picks), days by month, by resort, biggest day and top speed.
19. **Widget feel**: `/glance` (viewer-allowed, re-exports the Forecast loader so pass data stays owner-only)
    shows both picks, top 5 pinned by 72 h snow with weekend totals, and closures/chain law; `refreshAll()`
    on return and every 10 min. Manifest `shortcuts` (Android long-press): /?when=weekend, /glance, /roads,
    /days?add=1 (opens the log form). "Glance view" button at the bottom of Forecast.
20. **Glance header fix** (owner reported content under the status bar): Glance now uses `.page-head`.
21. **Friend accounts** (migration **0007** `friends`; owner chose "own code + own pins/passes"):
    - `src/lib/core/friends.ts` (tested): 16-char codes from a no-lookalike alphabet (≈80 bits, rejection
      sampling), stored as SHA-256 only; cookie `f.<id>.<sha256(id + code_hash)>`, so Remove or New code
      signs them out. Login tries owner/viewer passcodes first, then the code (same 1.5 s delay on failure).
    - Role `friend` in `access.ts`: viewer pages plus `/me` (GET/POST). `locals.friend` set in hooks;
      `touchFriend` writes `last_seen` at most hourly.
    - Forecast/resort/Glance loaders swap in the friend's pins (`withFriendPins`) and passes (days not counted:
      `getPassAccess(..., countUsed=false)`). Pins via ☆ post to `/me?/pin`; never touch `resorts.pinned`.
    - `/friends` (owner): make code (shown once, share sheet), New code, Remove. Linked from Alerts.
      Nav for friends: Forecast, Snow obs, Me.
    - Verified locally end to end (test passcode): friend 200 on /, /glance, /resort, /roads, /me; 403 on
      /alerts, /days, /saved, /manage, /friends and `/?/pin`; own pins/pass tags differ from the owner's;
      removal → redirected to login.
13. `.grid2` in `app.css` used `1fr 1fr`, so inputs overflowed the resort editor on a phone; now `minmax(0, 1fr)`.

## Session 4 (2026-12-02): what was built

Owner decisions this session (also in memory): thin cover is a **penalty only**; cards show **both** the powder
tier and Ski day; roads wanted **everywhere** (banner, per-resort drive, leave times, ntfy); the owner **uses
Strava**; manual deploys are fine.

1. **Live road conditions (COtrip).** Public feed, no key: `https://api-511x-co.carsprogram.org/events/map-features?eventClassifications=`
   `chainLaws | roadClosures | roadReports | winterDriving` (found via cotrip.org's runtime config
   `https://511.cotrip.org/configs/main.json`; unofficial, may change). Not available: travel times/speeds
   (signs are GIF images, speeds come from Google tiles).
   - `src/lib/core/roads.ts` (+ `roads.test.ts`): `parseRoadFeed` scans the raw text and JSON-parses only the
     `properties` of events on watched routes (I-70, US 40, US 285, CO 9, US 6, CO 119): 0.6 ms vs 4.4 ms for a
     full parse of the 1.7 MB winter feed. Route matching by mile point + direction (`issuesOn`), live delay
     (closure 60, chain 25, incident 10, traction 8, conditions 5 each capped at 15), road alerts.
   - `drive.ts`: every route has `roads` segments (mile points in a comment there; Eldora's CO 119 and the
     US 6 / CO 9 numbers are approximate). `planDrive` takes `live` events (today only); a closed road
     loses to the other route outright.
   - Second cron `ROADS_CRON = '2-59/5 * * * *'` → `roads` stage; `ROAD_ROTATION` fetches chain+incidents every
     10 min, closures and winter roads every 20. Snapshots in `settings` as `_roads:<feed>`; stale after 2 h.
   - UI: Roads banner on the Forecast tab (`RoadBanner.svelte`), `/roads` page (viewer-allowed), "On the roads
     now" on resort pages. Push alerts 4–10 am on weekends/holidays/trip days for closures (and chain law when
     every route is hit), once per event id (`road:<id>` in `alerts_sent`), from the roads stage.
2. **Scoring v2 / Ski day** (`src/lib/core/skiday.ts`, tests in `skiday.test.ts`): powder parts unclipped + carryover
   (½, ¼, ⅒ of the 3 days before; forecast for today on, SNOTEL `obs_daily` for past days) + last-7-days SNOTEL
   (≤ +3″) + thin cover < 24″ (≤ −8″) + base vs median (±2″); logistic score. Weekend pick, "Best bet" sort and
   headline use it ("X is your best bet" on dry weekends). Cards show "Ski day N" (and "thin base") in weekend
   mode; resort day view has a Ski day breakdown. `getConditions()` in `db.ts` builds the inputs.
3. **From SNOW.fyi** (research below): wind-hold read (`mountain.ts`: breezy ≥ 25, windy ≥ 40, holds ≥ 55 mph
   gusts in ski hours) as a 💨 tag on cards and a line in day details; snow line vs base/summit; **Dump board**
   (`DumpBoard.svelte`); **Share** button on resort pages (native share sheet, clipboard fallback).
4. **Snow report / Webcams** buttons at the top of resort pages; webcam URLs for all seeded resorts (0003,
   checked to load, except Vail and Steamboat which block bots; same URL pattern as their sister resorts).
5. **Strava sync** (`src/lib/core/strava.ts`, `src/lib/server/strava.ts`, `/days/strava`): OAuth with a state
   cookie, tokens in `settings._strava`, refresh on expiry, imports AlpineSki/Snowboard/BackcountrySki since the
   season start, nearest resort within 12 km, fills a GPX-logged day instead of duplicating; Sync now /
   Disconnect; evening sync (17–21 h) from housekeep. **Not exercised against real Strava**: needs the owner's
   API app (README → Strava sync). Tested locally: unconfigured state, redirect to Strava, bad state refused.
6. **Offline mode was broken** (found in production logs): the service worker mapped Kit 3's `{ path }` manifest
   entries with `String()`, requested `/[object Object]` for every file and precached nothing. Fixed; locally the
   shell cache now holds 98 files.
7. Verified in production after deploy: all four COtrip feeds stored (`roads/0..3 ok=true`, no CPU errors),
   forecast stages still running.
8. Small fixes: `/favicon.ico`, FAQ links to Organize/Alerts are plain text for viewers, "updated X ago" wording,
   README Deploy (secret bulk, push-to-deploy) and feature list, FAQ sections "Live road conditions" and
   "What's Ski day?".

### Research notes (for later)
- **SNOW.fyi** (free, no account; 14-day cards): bluebird-day flag (clear sky after snow), 7-level lift-ops wind
  scale, rain dots, R/S line band vs base/peak, Dump Board (last 3/14 days vs next 7/14), share, links to the
  official report and webcams instead of base depth, region-specific models (HRDPS/RDPS/HRRR/NBM/GEM/GFS for
  N. America). Manual: https://catalium.net/snow-fyi-user-manual/
- Common asks for these apps: wind holds, powder quality, road/I-70 conditions, crowds, base depth, lift status,
  widgets, cheaper than OpenSnow. Reddit threads didn't come up in search.

## Next session (written end of session 4; superseded above)

1. Owner: fix the GitHub ↔ Cloudflare link (above), set up Strava (README), and check the Roads banner on a
   snowy weekend morning. Ask how the live delays and Ski day felt.
2. `npx wrangler tail`: confirm `roads/0..3` and the forecast stages stay under the CPU limit, and that a road
   alert fires once on a real closure (check `alerts_sent` for `road:%`).
3. Ideas not built: a real iOS widget (would need a native app; Glance is the stand-in), tuning `drive.ts` delays from `road_log` once it has a season's data,
   friends' own ski logs (so limited passes count down for them). Watch whether the
   ratio suggestions look sane once real storms are logged (needs ~4 storms with SNOTEL new snow).

---

# Session 3 notes (2026-12-02)

## Status

**Live** at https://powder-tracker.misty-cell-863d.workers.dev, behind the owner passcode, and in use on
the owner's phone. Code: public repo https://github.com/wpknox/powder-tracker, branch `main`.

Verified at the end of session 3:
- `npm run ci` passes (type check 0 errors, lint clean, 50 tests, build + cron wrapper).
- Live: strangers are redirected to `/login`, `/api/*` answers 401, and wrong passcodes are slowed. Cron
  writes within a minute of a deploy: forecasts, ensembles and SNOTEL are all filling in.
- The live version is `a30cbdd8` (a manual `npm run deploy` at 02:40 UTC Dec 2), which is the lint-cleanup
  code. Later commits change only docs and `package.json` scripts.

**Unconfirmed: auto-deploy from GitHub.** The owner linked the Worker to the repo and says it "seems to be
doing alright", but at the end of the session neither of the last two pushes (`cb0c7dd`, `d523b60`) had a
Cloudflare check run on GitHub or a new deployment in `npx wrangler deployments list`. camp-finder's commits
do show a "Cloudflare Pages" check, so the GitHub app works for that repo. **First job next session**: see
"Next session" below.

Not exercised yet: adding a custom resort through `/manage` search (the `nearestSnotel()` lookup is untested),
deleting saved items or days, alert rules firing on real data, and the viewer (friend) passcode on the live
site (it was tested locally only).

## Session 3 summary (2026-12-01 → 02)

- Git repo + public GitHub repo; first push only after a scan for secrets.
- Access control: owner and viewer roles (`src/lib/core/access.ts`), fail-closed without a passcode,
  security headers. See "Repo and access control".
- Deployed to Workers + D1; passcodes set via `wrangler secret bulk .dev.vars`.
- Cloudflare Access tried, then dropped: passcode only (owner's decision).
- ESLint + SonarJS added: 76 problems → 0 (see "Lint / SonarQube cleanup").
- `npm run ci` added for Cloudflare's build command; CLAUDE.md documents push-to-deploy.

## Next session (written end of session 3; superseded)

1. **Confirm auto-deploy.** `gh api repos/wpknox/powder-tracker/commits/$(git rev-parse HEAD)/check-runs` and
   `npx wrangler deployments list`. If nothing is building, the owner checks:
   - GitHub → Settings → Applications → Cloudflare Workers and Pages → Repository access includes
     powder-tracker.
   - Cloudflare → powder-tracker → Settings → Build: repo `wpknox/powder-tracker`, branch `main`, build
     command **`npm run ci`**, deploy command `npx wrangler deploy`, root `/`.
   Then push a trivial commit and confirm a deployment with Source = Workers Builds and that cron writes
   continue (`resort_state.updated_at` advancing). A build that skips `npm run build` drops the cron
   wrapper, and forecast updates stop silently.
2. **Health check after a day live.** `npx wrangler tail` for a few slots: look for `exceeded CPU` or failing
   stages. In D1, check that `forecast_daily` gets rows after 6–8 am Denver time and that `obs_daily` grows.
   If the owner has set alerts, check `alerts_sent`.
3. **Owner setup on the phone** (if not done): pins, groups, arrival time, ntfy topic + Send test. The remote
   DB started empty.
4. **Small fixes:**
   - `/help` links to Organize and Alerts show to viewers and lead to a 403; hide them for viewers.
   - `/favicon.ico` isn't a static file, so it 403s or redirects; add one or a redirect.
   - README: replace the Access text in Deploy with passcode + `secret bulk` + push-to-deploy, and refresh
     "What it does" / "Not built yet" (Forecast toggle, When to leave, FAQ, link-out snow reports).
5. **Then the owner's feature list** in "After deploy: the owner's priorities", starting with **Scoring v2**
   (weekend picks; confirm the open questions with the owner first), then the "Snow report ↗" button, then
   Strava sync (ask whether they use Strava).
6. When wrangler ships a release that fixes the `ws` audit warnings (dev only), update it.

## Session 2 work (2026-12-01)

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

## Repo and access control (end of session 2)

- **GitHub:** public repo https://github.com/wpknox/powder-tracker, branch `main`. Before the first push,
  everything committed was scanned for keys and tokens; none found. `.gitignore` also blocks `.dev.vars*`,
  `.env*`, `*.pem`, `*.key`, `.playwright-mcp/` and pnpm leftovers.
- **Roles** (`src/lib/core/access.ts`, tested in `access.test.ts`):
  - owner (`APP_PASSCODE`): everything.
  - viewer (`VIEWER_PASSCODE`, optional, for friends): GET only on `/`, `/resort/*`, `/obs` and `/help`.
    No Saved, My days, Alerts or Organize pages; no pin, Refresh or save controls; saved notes are stripped
    from resort pages.
  - none: only the login page and `/api/cron` (which has its own per-isolate token).
- **Fails closed:** deployed with a passcode that is missing or under 12 characters, every page answers 503
  "locked". Cron keeps running. With no passcode set, only localhost runs open.
- **Other safeguards:** 1.5 s wait after each wrong passcode. `X-Robots-Tag: noindex`, `robots.txt`
  disallow-all, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`. Changing a passcode signs out
  everyone who used it.
- **Verified:** over HTTP on the wrangler build for stranger, viewer, owner and the locked state. Viewer
  screenshots: `.playwright-mcp/viewer-*.png`. `npm run check` 0 errors; `npm test` 49 pass.
- **Known nit:** links to Organize in the `/help` FAQ show to viewers and lead to a 403 page.
- **Deferred:** a login for each friend with their own pins and settings (invite codes). Discussed with the
  owner; to come after deploy, if wanted.

## Decisions for deploy (owner, 2026-12-01)

- **Host on Workers, not Pages.** Pages has no cron triggers, and the staged ingest needs the 5-minute
  cron. `powder-tracker.pages.dev` was unregistered (DNS doesn't resolve), but it would need a second Worker
  just for cron, so it was dropped. The URL will be `powder-tracker.<account-subdomain>.workers.dev`. The
  account's workers.dev subdomain looks like `misty-cell-863d`, judging by another project. The owner can
  rename it once under Workers → Subdomain, but that changes the URL of every Worker on the account.
- **Private site: passcode only (owner's decision, 2026-12-02).** Cloudflare Access was tried, but the
  dashboard setup didn't take effect: strangers still reached the app's login page. The owner was fine
  with that: the address can be found, but the passcode (16 characters, 1.5 s per wrong guess) can't be
  guessed. Access stays an option if they ever want a second lock.
- **The passcode stays out of the repo.** The owner hasn't chosen one yet. Never write it to a file, a
  commit, a command-line argument or chat. `npx wrangler secret put APP_PASSCODE` prompts for it with
  hidden input, so the owner types it there and nowhere else. For local tests use throwaway values in
  `.dev.vars` (git-ignored) and delete the file afterward.

## Lint / SonarQube cleanup (2026-12-02)

`npm run lint` (ESLint 10 + eslint-plugin-sonarjs + typescript-eslint + eslint-plugin-svelte; config in
`eslint.config.js`) went from 76 problems to 0. It's the same SonarJS engine as the owner's VS Code
extension, so their editor warnings should mostly be gone; `.svelte` and CSS coverage may differ a little.
- Split the long functions into named helpers with no change in behavior: `runStage` (one function per
  stage), `evaluateAlerts` (three rules plus a digest), `buildSummary` (`buildDay`), `scoreDay`/`makePick`,
  SNOTEL parsing, GPX parsing, and the resort page loader. New test for `deltaText`; 50 tests pass.
- Deprecated Kit APIs replaced: `invalidateAll` → `refreshAll`, `json()` → `Response.json()`. Internal
  links use `resolve()`.
- One rule is off for `.svelte` only (`sonarjs/no-use-of-empty-return-value`): it misreads
  `{@render snippet()}`.
- Added a `prepare` script (`svelte-kit sync`): `npm install` had removed Kit's generated `$app/tsconfig`
  link, which broke vitest until the next sync.
- Exercised at 390×844 on the built app: Forecast, resort, Organize (arrow-key reorder + Saved pill),
  Alerts (Random topic), and pin/unpin from the Forecast tab. No console errors. **Deployed** 2026-12-02 02:40 UTC
  (version `a30cbdd8`). A cron write followed within a minute: forecasts, ensembles and SNOTEL all
  filling.
- `npm audit`: 5 high findings, all `ws` inside wrangler/miniflare (local dev only, not in the deployed
  Worker). They were there before this work; wait for a wrangler release that fixes them, and don't
  run `audit fix --force`.

## Deploy progress (2026-12-02)

Done:
- **Live at https://powder-tracker.misty-cell-863d.workers.dev.** D1 database `powder-tracker`
  (`ad8c13c2-…`, WNAM) has been created and migrated, and the 5-minute cron is deployed.
- `APP_PASSCODE` and `VIEWER_PASSCODE` are set (16 and 18 characters), uploaded with
  `wrangler secret bulk .dev.vars`. A first try with `! wrangler secret put` stored empty values: see
  CLAUDE.md. Checked live: strangers are redirected to login, `/api/*` answers 401, and a wrong code waits
  1.5 s.
- Cron works from Cloudflare: forecasts for 9 resorts were stored within minutes of deploying.
  Open-Meteo still times out from the dev machine; that's a local network issue only.

Still to do:
1. ~~Cloudflare Access~~: dropped; see Decisions. Passcode only.
2. Ensembles and SNOTEL filled in within the first hour (verified). The rest moved to "Next session".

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

- `api.open-meteo.com` times out from the dev machine (since session 2) but works from Cloudflare, so the
  live cron is fine. Local Refresh fails for the forecast stages; that's a local network issue.
- The dev server logs `TSCONFIG_ERROR: Failed to load tsconfig '$app/tsconfig'` during Vite's dependency scan
  and skips pre-bundling. The app works; worth a look if dev startup gets slow.

- The local D1 test data is under the **old placeholder id** (`00000000-…`): see CLAUDE.md for how to view
  it. The local D1 (`.wrangler/state`) holds test data: a Loveland snapshot and trip watch, a Nov 28 Loveland ski
  day, pins in the owner's order (Winter Park, Copper, Breck, Steamboat, Vail, A-Basin), Ikon / Epic / Day trips
  groups, arrival 08:30, and ntfy topic `powder-b4pdfgujuzes`. It doesn't affect the remote DB. To reset:
  delete `.wrangler/state` and run `npm run db:migrate:local`.
- Nothing is left running: dev servers and log tails were stopped at the end of session 3.
- When forecasts look wrong, check the snow ratio table and `rangeFor` consensus in `src/lib/core/snow.ts`
  first, then the scoring weights in `src/lib/core/recommend.ts`. When drive times look wrong, check
  `drive.ts`. All of these thresholds are rules of thumb not yet tuned against real outcomes.
- README refresh: see "Next session", step 4.
