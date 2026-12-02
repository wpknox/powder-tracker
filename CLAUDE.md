# Powder Tracker

Personal, phone-first powder forecast PWA for Colorado resorts. SvelteKit 3 on one Cloudflare Worker + D1.
User-facing overview, forecast method and deploy steps: `README.md`. **Current status and next steps: `HANDOFF.md`. Read it first when resuming work.**

## Source of truth for intent

The build follows two claude.ai artifacts; on any question of product direction, they win:
- Brainstorm doc "Powder Tracker — DIY OpenSnow Brainstorm": https://claude.ai/artifact/XpTqKdLMtx1hxFhbWaK2gp (read-only; read with the docs connector).
- Design "Powder Tracker — Visual Directions" (artifact slug `2c44940b-365e-4ce4-844d-201de2f75c58`). Direction **D** (lift ticket + chairlift + snow stake) is the one built.

The owner wants it easy to use one-handed on a phone: pin resorts, organize them, save things to check later.

## Deploys: pushing to `main` is meant to deploy the live site

Cloudflare Workers Builds is meant to be linked to the GitHub repo (`wpknox/powder-tracker`), so every push to
`main` goes live. Run `npm run ci` before pushing. Cloudflare's settings must be: build command `npm run ci`
(type check, lint, tests, then `vite build` + the cron wrapper, so a failure stops the deploy) and deploy
command `npx wrangler deploy`. A plain `vite build` skips `scripts/add-cron.mjs`, and the cron then stops
silently. Secrets live on the Worker and survive deploys.

**As of 2026-12-02 the GitHub link isn't working** (no check runs, no webhooks), so a push does not deploy.
Until the owner fixes it (steps in `HANDOFF.md`), deploys are manual (`npm run ci && npx wrangler deploy`, then
`npm run db:migrate:remote` if a migration was added): ask the owner before running them.

## Verify every change

```sh
npm run check   # svelte-check, must be 0 errors
npm run lint    # ESLint + SonarJS (same rules as the SonarQube IDE extension) + Svelte, must be clean
npm test        # vitest, src/lib/core/*.test.ts
```
UI changes: screenshot at 390×844 with Playwright, saving under `.playwright-mcp/` (other paths are refused).

## Layout

- `src/lib/core/`: pure logic with tests: forecast and snow ratio, scoring (`recommend.ts`, `skiday.ts`), drive and
  roads (`drive.ts`, `roads.ts`), passes, alerts, SNOTEL, GPX, Strava mapping, season stats, friends, access rules.
  Change behavior here, with tests.
- `src/lib/server/`: D1 access (`db.ts`), external APIs (`sources.ts`), staged ingest (`ingest.ts`), passcodes and
  friend cookies (`auth.ts`), Strava OAuth and sync (`strava.ts`).
- `src/routes/`: pages; each `+page.server.ts` reads D1 only and never calls external APIs, except the form actions
  on `/manage`, `/alerts` and `/days` (Strava), plus `/days/strava` (OAuth) and `/api/refresh`.

## Gotchas (SvelteKit 3 / Vite 8 / adapter-cloudflare 9)

- There is no `svelte.config.js`. Kit config goes in `sveltekit({ adapter })` in `vite.config.ts`.
- `$lib` is gone. Import with the package.json subpath `#lib/...` and an **explicit `.ts`** extension (`'#lib/core/snow.ts'`).
- `Handle` comes from `@sveltejs/kit/hooks`. The service worker uses `$app/manifest` (`immutable`, `assets`) and `$app/env` (`version`).
- `tsconfig.json` must extend `$app/tsconfig`, keep `$app/types` in `types`, and exclude `src/service-worker.ts`.
- Bindings: `import { env } from 'cloudflare:workers'`; types live in `Cloudflare.Env` in `src/app.d.ts`.
- Use **npm only**. A `pnpm install` on top of the npm tree symlinks Kit, Vite then loads two copies of Kit's client, and `invalidateAll`/`deserialize` silently do nothing or throw ("parse before init_transport"). Fix: `rm -rf node_modules && npm ci`.
- `wrangler secret put` under Claude Code's `!` has no TTY: it never prompts and stores an **empty** secret.
  Set secrets with `npx wrangler secret bulk .dev.vars` (git-ignored file, prints names only) or in a real terminal.
- Internal links use `resolve()` from `$app/paths` (`resolve('/resort/[id]', { id })`); lint enforces it.
- Local D1 data is keyed by `database_id`. The old test data sits under the placeholder id
  `00000000-…`; to view it, run `wrangler dev` with a copy of the built config using that id and
  `--persist-to .wrangler/state`, plus `--var APP_PASSCODE:` to run open without the real passcodes.
- New deps with install scripts are blocked by npm `allowScripts`: run `npm approve-scripts <pkg>` then `npm rebuild`.

## Cron and the CPU budget

- The adapter has no `scheduled()`. `scripts/add-cron.mjs` runs after `vite build`, writes a wrapper `entry.js` that POSTs to `/api/cron` with a per-isolate token, and repoints the generated wrangler config's `main`. The POST carries an `origin` header so SvelteKit's CSRF check passes; keep it.
- Two crons: `*/5` (forecast ingest) and `2-59/5` (`ROADS_CRON`: COtrip feeds, Kenosha wind). Local test: `npm run preview`, then `curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=*/5+*+*+*+*"` (or `cron=2-59/5+*+*+*+*` for roads). The old `/__scheduled` path 404s.
- The free plan allows 10 ms CPU per invocation, so ingest is split into 12 five-minute slots (`STAGES` in `ingest.ts`), each doing one small job over a third of the resorts. Put new background work in its own slot or batch.

## Forecast-data facts the code depends on

- `gfs_seamless` is HRRR for the first ~48 h, so GFS gets no consensus vote while HRRR covers a window.
- ECMWF on Open-Meteo has no freezing level; GFS's is borrowed.
- Open-Meteo snowfall uses a flat 7:1 ratio; `snow.ts` re-derives snow from precip with a temperature-based ratio × the resort's `ratio_adj`.

## Privacy

The repo is public; each deploy is one owner's. Access rules live in `src/lib/core/access.ts` (tested):
owner (`APP_PASSCODE`) does everything; viewer (`VIEWER_PASSCODE`) may only GET `/`, `/resort`, `/obs`, `/help`, `/roads`, `/glance`;
a friend (own invite code, `friends` table) gets the viewer pages plus `/me`, and their own pins/passes via `locals.friend`.
**A new route is owner-only until added to `VIEWER` there; a new personal field must not reach viewer pages**
(see how the resort page drops `saved` for viewers). Deployed with no passcode, the app fails closed (503).

External requests carry no personal details. The NWS User-Agent stays the generic `powder-tracker (personal snow forecast app)`.
