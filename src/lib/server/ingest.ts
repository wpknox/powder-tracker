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
import { db, getKV, getResorts, getSettings, getStates, latestEnsemble, latestForecast, setKV } from './db';
import { fetchEnsembles, fetchForecasts, fetchNws, fetchSnotel, nwsGridUrl, sendNtfy } from './sources';
import { buildSummary } from '#lib/core/snow.ts';
import { dailyObs, summarizeObs } from '#lib/core/obs.ts';
import { evaluateAlerts, type SentRecord, type TripWatch } from '#lib/core/alerts.ts';
import { addDays, nowLocalHour } from '#lib/core/time.ts';
import type { EnsembleBlob, ForecastBlob, Resort } from '#lib/core/types.ts';

export const STAGES = ['forecast', 'ensemble', 'snotel', 'nws', 'alerts', 'housekeep'] as const;
export type Stage = (typeof STAGES)[number];
export const BATCHES = 3;
const HOME_TZ = 'America/Denver';

export function stageForTime(d: Date): { stage: Stage; batch: number } {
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

export async function runStage(stage: Stage, batch = 0, origin = ''): Promise<StageResult> {
	const t0 = Date.now();
	const done = (resorts: string[], extra: Partial<StageResult> = {}): StageResult => ({
		stage,
		batch,
		resorts,
		ok: true,
		ms: Date.now() - t0,
		...extra
	});
	try {
		const all = await getResorts();
		switch (stage) {
			case 'forecast': {
				const rs = batchOf(all, batch);
				if (!rs.length) return done([]);
				const blobs = await fetchForecasts(rs);
				const now = new Date().toISOString();
				const stmts = [];
				for (const r of rs) {
					const b = blobs[r.id];
					if (!b) continue;
					stmts.push(
						db().prepare('INSERT INTO forecast_runs (resort_id, fetched_at, payload) VALUES (?, ?, ?)').bind(r.id, now, JSON.stringify(b))
					);
					const s = await summarize(r, b);
					if (s) stmts.push(s);
				}
				if (stmts.length) await db().batch(stmts);
				return done(rs.map((r) => r.id));
			}
			case 'ensemble': {
				const rs = batchOf(all, batch);
				if (!rs.length) return done([]);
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
				return done(rs.map((r) => r.id));
			}
			case 'snotel': {
				const stations = [...new Set(all.flatMap((r) => r.snotel))];
				const pts = await fetchSnotel(stations, HOME_TZ);
				const stmts = [];
				for (const r of all) {
					const primary = r.snotel.find((s) => pts[s]?.length);
					if (!primary) continue;
					stmts.push(upsertState('obs', r.id, summarizeObs(primary, pts[primary])));
				}
				for (const [station, p] of Object.entries(pts)) {
					for (const d of dailyObs(p)) {
						stmts.push(
							db()
								.prepare(
									'INSERT INTO obs_daily (station, date, new_in, depth_in, swe_in) VALUES (?, ?, ?, ?, ?) ON CONFLICT(station, date) DO UPDATE SET new_in = excluded.new_in, depth_in = excluded.depth_in, swe_in = excluded.swe_in'
								)
								.bind(station, d.date, d.newIn, d.depthIn, d.sweIn)
						);
					}
				}
				if (stmts.length) await db().batch(stmts);
				return done(all.filter((r) => r.snotel.length).map((r) => r.id));
			}
			case 'nws': {
				if (!all.length) return done([]);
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
				return done([r.id]);
			}
			case 'alerts': {
				const settings = await getSettings();
				if (!settings.alertsEnabled || !settings.ntfyTopic) return done([], { sent: 0 });
				const states = await getStates();
				const since = new Date(Date.now() - 7 * 86400_000).toISOString();
				const sent = (await db().prepare('SELECT key, sent_at, value FROM alerts_sent WHERE sent_at >= ?').bind(since).all<SentRecord>()).results;
				const trips = (
					await db().prepare("SELECT id, resort_id, start_date, end_date, title FROM saved WHERE kind = 'trip'").all<TripWatch>()
				).results;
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
				let n = 0;
				for (const m of messages) {
					const ok = await sendNtfy(settings.ntfyServer, settings.ntfyTopic, {
						title: m.title,
						body: m.body,
						tags: m.tags,
						priority: m.priority,
						click: link ? `${link}${m.resortId ? `/resort/${m.resortId}` : '/'}` : undefined
					}).catch(() => false);
					await db()
						.prepare(
							'INSERT INTO alerts_sent (key, sent_at, title, body, value, ok) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET sent_at = excluded.sent_at, title = excluded.title, body = excluded.body, value = excluded.value, ok = excluded.ok'
						)
						.bind(m.key, new Date().toISOString(), m.title, m.body, m.value, ok ? 1 : 0)
						.run();
					if (ok) n++;
				}
				if (digestState) await setKV('_digest', digestState);
				return done([], { sent: n });
			}
			case 'housekeep': {
				const cutoff = new Date(Date.now() - 2 * 86400_000).toISOString();
				const old = new Date(Date.now() - 45 * 86400_000).toISOString();
				const stmts = [
					db().prepare('DELETE FROM forecast_runs WHERE fetched_at < ?').bind(cutoff),
					db().prepare('DELETE FROM alerts_sent WHERE sent_at < ?').bind(old)
				];
				// Capture what the ~6 am forecast said about each of the next 8 days.
				const local = nowLocalHour(HOME_TZ);
				const hour = Number(local.slice(11, 13));
				if (hour >= 6 && hour <= 8) {
					const states = await getStates();
					const today = local.slice(0, 10);
					for (const r of all) {
						const s = states[r.id]?.summary;
						if (!s) continue;
						for (let lead = 0; lead < 8; lead++) {
							const d = s.days.find((x) => x.date === addDays(today, lead));
							if (!d) continue;
							stmts.push(
								db()
									.prepare(
										'INSERT OR IGNORE INTO forecast_daily (resort_id, date, lead_days, snow_in, overnight_in, lo_in, hi_in) VALUES (?, ?, ?, ?, ?, ?, ?)'
									)
									.bind(r.id, d.date, lead, d.snow, d.overnight, d.lo, d.hi)
							);
						}
					}
				}
				await db().batch(stmts);
				return done([]);
			}
		}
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
	return plan;
}
