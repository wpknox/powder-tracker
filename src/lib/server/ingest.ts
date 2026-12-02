// The cron fires every 5 minutes; each run does ONE small stage so every
// invocation stays well inside the free plan's 10 ms CPU limit. Each resort's
// forecast, ensemble and SNOTEL are refreshed every hour; NWS every ~3 hours.
//
//   slot (minute/5)  stage
//   0, 1, 2          forecast  (deterministic HRRR/ECMWF/GFS, resort batch 0–2)
//   3, 4, 5          ensemble  (ECMWF 51-member ranges, batch 0–2)
//   6                snotel    (all stations, one request)
//   7, 8, 9          nws       (one resort each; the grid JSON is large)
//   10               alerts    (ntfy rules + dedupe)
//   11               housekeep (prune old runs, capture the 6 am forecast)
//
// A second cron (ROADS_CRON, minutes 2, 7, 12…) runs the `roads` stage only: one or two COtrip
// feeds per run (ROAD_ROTATION), so chain law and incidents refresh every 10 minutes, closures
// and winter road conditions every 20. Road alerts go out from the same stage.
import { db, getKV, getResorts, getRoadSnaps, getSettings, getStates, latestEnsemble, latestForecast, logRoadEvents, setKV } from './db';
import { fetchEnsembles, fetchForecasts, fetchNws, fetchPassWind, fetchRoadFeed, fetchSnotel, nwsGridUrl, sendNtfy } from './sources';
import { liveEvents, roadAlerts, type RoadFeed } from '#lib/core/roads.ts';
import { routesFor } from '#lib/core/drive.ts';
import { getStrava, syncStrava } from './strava';
import { dayType } from '#lib/core/time.ts';
import { buildSummary } from '#lib/core/snow.ts';
import { dailyObs, summarizeObs } from '#lib/core/obs.ts';
import { evaluateAlerts, type SentRecord, type TripWatch } from '#lib/core/alerts.ts';
import { addDays, nowLocalHour } from '#lib/core/time.ts';
import type { EnsembleBlob, ForecastBlob, Resort } from '#lib/core/types.ts';

export const STAGES = ['forecast', 'ensemble', 'snotel', 'nws', 'alerts', 'housekeep', 'roads'] as const;
/** The second cron trigger (wrangler.jsonc): road data only. */
export const ROADS_CRON = '2-59/5 * * * *';
/** Which COtrip feeds each roads run fetches, by (minute / 5) % 4. */
export const ROAD_ROTATION: RoadFeed[][] = [['chainLaws', 'roadReports'], ['roadClosures'], ['chainLaws', 'roadReports'], ['winterDriving']];
export type Stage = (typeof STAGES)[number];
export const BATCHES = 3;
const HOME_TZ = 'America/Denver';

export function stageForTime(d: Date, cron = ''): { stage: Stage; batch: number } {
	if (cron === ROADS_CRON) return { stage: 'roads', batch: Math.floor(d.getUTCMinutes() / 5) % ROAD_ROTATION.length };
	const slot = Math.floor(d.getUTCMinutes() / 5) % 12;
	if (slot <= 2) return { stage: 'forecast', batch: slot };
	if (slot <= 5) return { stage: 'ensemble', batch: slot - 3 };
	if (slot === 6) return { stage: 'snotel', batch: 0 };
	if (slot <= 9) return { stage: 'nws', batch: d.getUTCHours() * 3 + (slot - 7) };
	if (slot === 10) return { stage: 'alerts', batch: 0 };
	return { stage: 'housekeep', batch: 0 };
}

function batchOf(resorts: Resort[], b: number): Resort[] {
	return [...resorts].sort((x, y) => x.id.localeCompare(y.id)).filter((_, i) => i % BATCHES === b % BATCHES);
}

const upsertState = (col: 'summary' | 'nws' | 'obs', id: string, value: unknown) =>
	db()
		.prepare(
			`INSERT INTO resort_state (resort_id, ${col}, updated_at) VALUES (?, ?, ?)
			 ON CONFLICT(resort_id) DO UPDATE SET ${col} = excluded.${col}, updated_at = excluded.updated_at`
		)
		.bind(id, JSON.stringify(value), new Date().toISOString());

async function summarize(r: Resort, blob?: ForecastBlob | null, ens?: EnsembleBlob | null) {
	const f = blob ?? (await latestForecast(r.id));
	if (!f) return null;
	const e = ens === undefined ? await latestEnsemble(r.id) : ens;
	return upsertState('summary', r.id, buildSummary(f, e, r, nowLocalHour(f.tz || r.tz)));
}

export interface StageResult {
	stage: Stage;
	batch: number;
	resorts: string[];
	ok: boolean;
	error?: string;
	ms: number;
	sent?: number;
}

interface StageCtx {
	all: Resort[];
	batch: number;
	origin: string;
}
type StageOutput = { resorts: string[]; sent?: number };

async function stageForecast({ all, batch }: StageCtx): Promise<StageOutput> {
	const rs = batchOf(all, batch);
	if (!rs.length) return { resorts: [] };
	const blobs = await fetchForecasts(rs);
	const now = new Date().toISOString();
	const stmts = [];
	for (const r of rs) {
		const b = blobs[r.id];
		if (!b) continue;
		stmts.push(db().prepare('INSERT INTO forecast_runs (resort_id, fetched_at, payload) VALUES (?, ?, ?)').bind(r.id, now, JSON.stringify(b)));
		const s = await summarize(r, b);
		if (s) stmts.push(s);
	}
	if (stmts.length) await db().batch(stmts);
	return { resorts: rs.map((r) => r.id) };
}

async function stageEnsemble({ all, batch }: StageCtx): Promise<StageOutput> {
	const rs = batchOf(all, batch);
	if (!rs.length) return { resorts: [] };
	const ens = await fetchEnsembles(rs);
	const stmts = [];
	for (const r of rs) {
		const e = ens[r.id];
		if (!e) continue;
		stmts.push(
			db()
				.prepare(
					'INSERT INTO ensemble_runs (resort_id, fetched_at, payload) VALUES (?, ?, ?) ON CONFLICT(resort_id) DO UPDATE SET fetched_at = excluded.fetched_at, payload = excluded.payload'
				)
				.bind(r.id, e.fetchedAt, JSON.stringify(e))
		);
		const s = await summarize(r, undefined, e);
		if (s) stmts.push(s);
	}
	if (stmts.length) await db().batch(stmts);
	return { resorts: rs.map((r) => r.id) };
}

async function stageSnotel({ all }: StageCtx): Promise<StageOutput> {
	const stations = [...new Set(all.flatMap((r) => r.snotel))];
	const pts = await fetchSnotel(stations, HOME_TZ);
	const stmts = [];
	for (const r of all) {
		const primary = r.snotel.find((s) => pts[s]?.length);
		if (primary) stmts.push(upsertState('obs', r.id, summarizeObs(primary, pts[primary])));
	}
	const upsertDaily = db().prepare(
		'INSERT INTO obs_daily (station, date, new_in, depth_in, swe_in) VALUES (?, ?, ?, ?, ?) ON CONFLICT(station, date) DO UPDATE SET new_in = excluded.new_in, depth_in = excluded.depth_in, swe_in = excluded.swe_in'
	);
	for (const [station, p] of Object.entries(pts)) {
		for (const d of dailyObs(p)) stmts.push(upsertDaily.bind(station, d.date, d.newIn, d.depthIn, d.sweIn));
	}
	if (stmts.length) await db().batch(stmts);
	return { resorts: all.filter((r) => r.snotel.length).map((r) => r.id) };
}

async function stageNws({ all, batch }: StageCtx): Promise<StageOutput> {
	if (!all.length) return { resorts: [] };
	const sorted = [...all].sort((x, y) => x.id.localeCompare(y.id));
	const r = sorted[batch % sorted.length];
	const row = await db().prepare('SELECT nws_grid FROM resorts WHERE id = ?').bind(r.id).first<{ nws_grid: string | null }>();
	let grid = row?.nws_grid ?? null;
	if (!grid) {
		grid = await nwsGridUrl(r);
		await db().prepare('UPDATE resorts SET nws_grid = ? WHERE id = ?').bind(grid, r.id).run();
	}
	const nws = await fetchNws(r, grid);
	await upsertState('nws', r.id, nws).run();
	return { resorts: [r.id] };
}

/** Where tapping an alert opens: the resort's page, or the forecast. */
function alertLink(origin: string, resortId?: string | null): string | undefined {
	if (!origin) return undefined;
	return resortId ? `${origin}/resort/${resortId}` : `${origin}/`;
}

async function stageAlerts({ all, origin }: StageCtx): Promise<StageOutput> {
	const settings = await getSettings();
	if (!settings.alertsEnabled || !settings.ntfyTopic) return { resorts: [], sent: 0 };
	const states = await getStates();
	const since = new Date(Date.now() - 7 * 86400_000).toISOString();
	const sent = (await db().prepare('SELECT key, sent_at, value FROM alerts_sent WHERE sent_at >= ?').bind(since).all<SentRecord>()).results;
	const trips = (await db().prepare("SELECT id, resort_id, start_date, end_date, title FROM saved WHERE kind = 'trip'").all<TripWatch>()).results;
	const lastDigest = await getKV<Record<string, number>>('_digest');
	const { messages, digestState } = evaluateAlerts({
		resorts: all,
		summaries: Object.fromEntries(all.map((r) => [r.id, states[r.id]?.summary ?? null])),
		obs: Object.fromEntries(all.map((r) => [r.id, states[r.id]?.obs ?? null])),
		settings,
		sent,
		trips,
		localHour: nowLocalHour(HOME_TZ),
		lastDigest
	});
	const link = origin || (await getKV<string>('_origin')) || '';
	const record = db().prepare(
		'INSERT INTO alerts_sent (key, sent_at, title, body, value, ok) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET sent_at = excluded.sent_at, title = excluded.title, body = excluded.body, value = excluded.value, ok = excluded.ok'
	);
	let n = 0;
	for (const m of messages) {
		const ok = await sendNtfy(settings.ntfyServer, settings.ntfyTopic, {
			title: m.title,
			body: m.body,
			tags: m.tags,
			priority: m.priority,
			click: alertLink(link, m.resortId)
		}).catch(() => false);
		await record.bind(m.key, new Date().toISOString(), m.title, m.body, m.value, ok ? 1 : 0).run();
		if (ok) n++;
	}
	if (digestState) await setKV('_digest', digestState);
	return { resorts: [], sent: n };
}

/** What the ~6 am forecast said about each of the next 8 days, kept for forecast-vs-reality. */
async function captureMorningForecasts(all: Resort[], today: string) {
	const states = await getStates();
	const insert = db().prepare(
		'INSERT OR IGNORE INTO forecast_daily (resort_id, date, lead_days, snow_in, overnight_in, lo_in, hi_in) VALUES (?, ?, ?, ?, ?, ?, ?)'
	);
	const stmts = [];
	for (const r of all) {
		const s = states[r.id]?.summary;
		if (!s) continue;
		for (let lead = 0; lead < 8; lead++) {
			const d = s.days.find((x) => x.date === addDays(today, lead));
			if (d) stmts.push(insert.bind(r.id, d.date, lead, d.snow, d.overnight, d.lo, d.hi));
		}
	}
	return stmts;
}

async function stageHousekeep({ all }: StageCtx): Promise<StageOutput> {
	const cutoff = new Date(Date.now() - 2 * 86400_000).toISOString();
	const old = new Date(Date.now() - 45 * 86400_000).toISOString();
	const stmts = [
		db().prepare('DELETE FROM forecast_runs WHERE fetched_at < ?').bind(cutoff),
		db().prepare('DELETE FROM alerts_sent WHERE sent_at < ?').bind(old),
		// Road history: keep about two seasons.
		db().prepare('DELETE FROM road_log WHERE last_seen < ?').bind(new Date(Date.now() - 400 * 86400_000).toISOString())
	];
	const local = nowLocalHour(HOME_TZ);
	const hour = Number(local.slice(11, 13));
	if (hour >= 6 && hour <= 8) stmts.push(...(await captureMorningForecasts(all, local.slice(0, 10))));
	await db().batch(stmts);
	// Evenings, after a ski day: pull new ski activities from Strava (if connected).
	if (hour >= 17 && hour <= 21 && (await getStrava())) {
		await syncStrava().catch((e) => console.error('[strava] sync failed:', e instanceof Error ? e.message : e));
	}
	return { resorts: [] };
}

/** Is today a day the owner would drive up: a weekend, a holiday, or a saved trip? */
async function isDriveDay(today: string): Promise<boolean> {
	const t = dayType(today);
	if (t === 'weekend' || t === 'holiday') return true;
	const trip = await db()
		.prepare("SELECT 1 AS x FROM saved WHERE kind = 'trip' AND start_date <= ? AND end_date >= ? LIMIT 1")
		.bind(today, today)
		.first();
	return !!trip;
}

async function sendRoadAlerts(all: Resort[], origin: string): Promise<number> {
	const settings = await getSettings();
	if (!settings.alertsEnabled || !settings.ntfyTopic) return 0;
	const local = nowLocalHour(HOME_TZ);
	const since = new Date(Date.now() - 3 * 86400_000).toISOString();
	const sent = await db().prepare("SELECT key FROM alerts_sent WHERE key LIKE 'road:%' AND sent_at >= ?").bind(since).all<{ key: string }>();
	const msgs = roadAlerts({
		pinned: all.filter((r) => r.pinned),
		routes: (id) => routesFor(all.find((r) => r.id === id) ?? id).map((r) => r.roads),
		events: liveEvents(await getRoadSnaps(), Date.now()),
		localHour: local,
		driveDay: await isDriveDay(local.slice(0, 10)),
		sentKeys: new Set(sent.results.map((r) => r.key))
	});
	const link = origin || (await getKV<string>('_origin')) || '';
	let n = 0;
	for (const m of msgs) {
		const ok = await sendNtfy(settings.ntfyServer, settings.ntfyTopic, {
			title: m.title,
			body: m.body,
			tags: ['construction'],
			priority: 4,
			click: link ? `${link}/roads` : undefined
		}).catch(() => false);
		await db()
			.prepare(
				'INSERT INTO alerts_sent (key, sent_at, title, body, value, ok) VALUES (?, ?, ?, ?, NULL, ?) ON CONFLICT(key) DO UPDATE SET sent_at = excluded.sent_at, ok = excluded.ok'
			)
			.bind(m.key, new Date().toISOString(), m.title, m.body, ok ? 1 : 0)
			.run();
		if (ok) n++;
	}
	return n;
}

async function stageRoads({ all, batch, origin }: StageCtx): Promise<StageOutput> {
	const feeds = ROAD_ROTATION[batch % ROAD_ROTATION.length];
	for (const f of feeds) {
		const snap = await fetchRoadFeed(f);
		await setKV(`_roads:${f}`, snap);
		await logRoadEvents(snap);
	}
	// Slot 2 repeats chain law and incidents; it also refreshes the Kenosha Pass wind (every 20 min).
	if (batch % ROAD_ROTATION.length === 2) await setKV('_wind:kenosha', await fetchPassWind());
	// Closures and chain law are what alerts care about; check after those feeds refresh.
	const sent = feeds.includes('winterDriving') ? 0 : await sendRoadAlerts(all, origin);
	return { resorts: [], sent };
}

const RUNNERS: Record<Stage, (ctx: StageCtx) => Promise<StageOutput>> = {
	forecast: stageForecast,
	ensemble: stageEnsemble,
	snotel: stageSnotel,
	nws: stageNws,
	alerts: stageAlerts,
	housekeep: stageHousekeep,
	roads: stageRoads
};

export async function runStage(stage: Stage, batch = 0, origin = ''): Promise<StageResult> {
	const t0 = Date.now();
	try {
		const out = await RUNNERS[stage]({ all: await getResorts(), batch, origin });
		return { stage, batch, ok: true, ms: Date.now() - t0, ...out };
	} catch (e) {
		const error = e instanceof Error ? e.message : String(e);
		console.error(`[ingest] ${stage}/${batch} failed: ${error}`);
		return { stage, batch, resorts: [], ok: false, error, ms: Date.now() - t0 };
	}
}

/** Every step of a full refresh, in order, for the "Refresh now" button. */
export function fullRefreshPlan(resortCount: number): { stage: Stage; batch: number }[] {
	const plan: { stage: Stage; batch: number }[] = [];
	for (let b = 0; b < BATCHES; b++) plan.push({ stage: 'forecast', batch: b });
	for (let b = 0; b < BATCHES; b++) plan.push({ stage: 'ensemble', batch: b });
	plan.push({ stage: 'snotel', batch: 0 });
	for (let i = 0; i < resortCount; i++) plan.push({ stage: 'nws', batch: i });
	for (let b = 0; b < ROAD_ROTATION.length; b++) if (b !== 2) plan.push({ stage: 'roads', batch: b });
	return plan;
}
