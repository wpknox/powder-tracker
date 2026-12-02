// D1 access. The app only ever reads what the cron ingest wrote.
import type { PassGust } from '#lib/core/drive.ts';
import { accessFor, seasonStart, type Access, type PassRule } from '#lib/core/passes.ts';
import { env } from 'cloudflare:workers';
import type {
	EnsembleBlob,
	ForecastBlob,
	Group,
	NwsSummary,
	ObsSummary,
	Resort,
	Settings,
	Summary
} from '#lib/core/types.ts';
import { DEFAULT_SETTINGS } from '#lib/core/types.ts';
import { LOGGED_KINDS, liveEvents, ROAD_FEEDS, type RoadLogRow, type RoadSnapshot } from '#lib/core/roads.ts';
import type { ResortConditions } from '#lib/core/skiday.ts';

export const db = () => env.DB;

interface ResortRow {
	id: string;
	name: string;
	region: string;
	lat: number;
	lon: number;
	base_ft: number;
	summit_ft: number;
	forecast_ft: number;
	snotel: string;
	drive_min: number;
	acres: number;
	crowd: number;
	ratio_adj: number;
	pinned: number;
	sort_order: number;
	report_url: string | null;
	cams_url: string | null;
	caic_url: string | null;
	nws_grid: string | null;
	custom: number;
	route: string | null;
	tz: string;
}

function toResort(r: ResortRow, groups: number[]): Resort {
	let snotel: string[] = [];
	try {
		snotel = JSON.parse(r.snotel);
	} catch {
		snotel = [];
	}
	return {
		id: r.id,
		name: r.name,
		region: r.region,
		lat: r.lat,
		lon: r.lon,
		base_ft: r.base_ft,
		summit_ft: r.summit_ft,
		forecast_ft: r.forecast_ft,
		snotel,
		drive_min: r.drive_min,
		acres: r.acres,
		crowd: r.crowd,
		ratio_adj: r.ratio_adj,
		pinned: !!r.pinned,
		sort_order: r.sort_order,
		report_url: r.report_url,
		cams_url: r.cams_url,
		caic_url: r.caic_url,
		custom: !!r.custom,
		route: r.route ?? null,
		tz: r.tz,
		groups
	};
}

export async function getResorts(): Promise<Resort[]> {
	const [rows, links] = await db().batch([
		db().prepare('SELECT * FROM resorts ORDER BY pinned DESC, sort_order, name'),
		db().prepare('SELECT resort_id, group_id FROM resort_groups')
	]);
	const byResort = new Map<string, number[]>();
	for (const l of links.results as { resort_id: string; group_id: number }[]) {
		byResort.set(l.resort_id, [...(byResort.get(l.resort_id) ?? []), l.group_id]);
	}
	return (rows.results as unknown as ResortRow[]).map((r) => toResort(r, byResort.get(r.id) ?? []));
}

export async function getResort(id: string): Promise<(Resort & { nws_grid: string | null }) | null> {
	const row = await db().prepare('SELECT * FROM resorts WHERE id = ?').bind(id).first<ResortRow>();
	if (!row) return null;
	const links = await db().prepare('SELECT group_id FROM resort_groups WHERE resort_id = ?').bind(id).all<{ group_id: number }>();
	return { ...toResort(row, links.results.map((l) => l.group_id)), nws_grid: row.nws_grid };
}

export async function getGroups(): Promise<Group[]> {
	const r = await db().prepare('SELECT * FROM groups ORDER BY sort_order, name').all<Group>();
	return r.results;
}

export interface ResortState {
	summary: Summary | null;
	nws: NwsSummary | null;
	obs: ObsSummary | null;
	updated_at: string | null;
}

const parse = <T>(s: string | null | undefined): T | null => {
	if (!s) return null;
	try {
		return JSON.parse(s) as T;
	} catch {
		return null;
	}
};

export async function getStates(): Promise<Record<string, ResortState>> {
	const r = await db().prepare('SELECT * FROM resort_state').all<{
		resort_id: string;
		summary: string | null;
		nws: string | null;
		obs: string | null;
		updated_at: string | null;
	}>();
	const out: Record<string, ResortState> = {};
	for (const row of r.results) {
		out[row.resort_id] = {
			summary: parse<Summary>(row.summary),
			nws: parse<NwsSummary>(row.nws),
			obs: parse<ObsSummary>(row.obs),
			updated_at: row.updated_at
		};
	}
	return out;
}

export async function getState(id: string): Promise<ResortState> {
	const row = await db()
		.prepare('SELECT * FROM resort_state WHERE resort_id = ?')
		.bind(id)
		.first<{ summary: string | null; nws: string | null; obs: string | null; updated_at: string | null }>();
	return {
		summary: parse<Summary>(row?.summary),
		nws: parse<NwsSummary>(row?.nws),
		obs: parse<ObsSummary>(row?.obs),
		updated_at: row?.updated_at ?? null
	};
}

export async function latestForecast(id: string): Promise<ForecastBlob | null> {
	const row = await db()
		.prepare('SELECT payload FROM forecast_runs WHERE resort_id = ? ORDER BY fetched_at DESC LIMIT 1')
		.bind(id)
		.first<{ payload: string }>();
	return parse<ForecastBlob>(row?.payload);
}

export async function latestEnsemble(id: string): Promise<EnsembleBlob | null> {
	const row = await db().prepare('SELECT payload FROM ensemble_runs WHERE resort_id = ?').bind(id).first<{ payload: string }>();
	return parse<EnsembleBlob>(row?.payload);
}

export async function getSettings(): Promise<Settings> {
	const r = await db().prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>();
	const s: Record<string, unknown> = { ...DEFAULT_SETTINGS };
	for (const row of r.results) {
		if (row.key in DEFAULT_SETTINGS) s[row.key] = parse(row.value) ?? s[row.key];
	}
	return s as unknown as Settings;
}

export async function setSettings(patch: Partial<Settings>): Promise<void> {
	const stmts = Object.entries(patch)
		.filter(([k]) => k in DEFAULT_SETTINGS)
		.map(([k, v]) =>
			db()
				.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
				.bind(k, JSON.stringify(v))
		);
	if (stmts.length) await db().batch(stmts);
}

export async function getKV<T>(key: string): Promise<T | null> {
	const row = await db().prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>();
	return parse<T>(row?.value);
}

export async function setKV(key: string, value: unknown): Promise<void> {
	await db()
		.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
		.bind(key, JSON.stringify(value))
		.run();
}

/** The latest snapshot of each COtrip feed, in ROAD_FEEDS order (null if never fetched). */
export async function getRoadSnaps(): Promise<(RoadSnapshot | null)[]> {
	const keys = ROAD_FEEDS.map((f) => `_roads:${f}`);
	const r = await db()
		.prepare(`SELECT key, value FROM settings WHERE key IN (${keys.map(() => '?').join(',')})`)
		.bind(...keys)
		.all<{ key: string; value: string }>();
	const byKey = new Map(r.results.map((x) => [x.key, parse<RoadSnapshot>(x.value)]));
	return keys.map((k) => byKey.get(k) ?? null);
}

/**
 * Ski day inputs per resort from its primary SNOTEL station: depth now, the last 7 days of new
 * snow, and measured snow per date (for carryover from days already gone).
 */
export async function getConditions(
	resorts: Resort[],
	states: Record<string, ResortState>,
	today: string
): Promise<Record<string, ResortConditions>> {
	// The 7 days before today (today's SNOTEL reading isn't in yet).
	const from = new Date(Date.parse(`${today}T12:00:00Z`) - 7 * 86400_000).toISOString().slice(0, 10);
	const rows = await db()
		.prepare('SELECT station, date, new_in FROM obs_daily WHERE date >= ? AND date < ?')
		.bind(from, today)
		.all<{ station: string; date: string; new_in: number | null }>();
	const byStation = new Map<string, Record<string, number>>();
	for (const r of rows.results) {
		if (r.new_in === null) continue;
		const m = byStation.get(r.station) ?? {};
		m[r.date] = r.new_in;
		byStation.set(r.station, m);
	}
	const out: Record<string, ResortConditions> = {};
	for (const r of resorts) {
		const obs = states[r.id]?.obs ?? null;
		const station = obs?.station ?? r.snotel[0];
		if (!station) continue;
		const measured = byStation.get(station) ?? {};
		const week = Object.values(measured);
		out[r.id] = {
			depthIn: obs?.depthIn ?? null,
			recent7: week.length ? Math.round(week.reduce((a, v) => a + v, 0) * 10) / 10 : null,
			measured
		};
	}
	return out;
}

/**
 * Pass access per resort from the owner's pass settings, counting limited-pass days already logged
 * this season (a day at a resort also on an unlimited pass doesn't spend a limited day).
 */
export async function getPassAccess(
	resorts: Pick<Resort, 'id' | 'groups'>[],
	passes: PassRule[],
	today: string,
	/** Count limited-pass days from My days (the owner's log); friends have no log, so all their days are left. */
	countUsed = true
): Promise<Record<string, Access | null>> {
	if (!passes.length) return {};
	const limited = passes.filter((p) => p.days !== null).map((p) => p.group);
	const unlimited = passes.filter((p) => p.days === null).map((p) => p.group);
	const used: Record<number, number> = {};
	if (limited.length && countUsed) {
		const q = (n: number) => Array.from({ length: n }, () => '?').join(', ');
		const rows = await db()
			.prepare(
				`SELECT rg.group_id AS g, COUNT(DISTINCT sd.date) AS n FROM ski_days sd JOIN resort_groups rg ON rg.resort_id = sd.resort_id
				 WHERE sd.date >= ? AND rg.group_id IN (${q(limited.length)})
				 AND sd.resort_id NOT IN (SELECT resort_id FROM resort_groups WHERE group_id IN (${q(unlimited.length || 1)}))
				 GROUP BY rg.group_id`
			)
			.bind(seasonStart(today), ...limited, ...(unlimited.length ? unlimited : [-1]))
			.all<{ g: number; n: number }>();
		for (const r of rows.results) used[r.g] = r.n;
	}
	return Object.fromEntries(resorts.map((r) => [r.id, accessFor(r.groups, passes, used)]));
}

/** Record a feed's current closures, chain/traction law and incidents: new ids insert, known ones extend last_seen. */
export async function logRoadEvents(snap: RoadSnapshot): Promise<void> {
	const now = snap.fetchedAt;
	const events = liveEvents([snap], Date.parse(now)).filter((e) => LOGGED_KINDS.includes(e.kind));
	if (!events.length) return;
	await db().batch(
		events.map((e) =>
			db()
				.prepare(
					`INSERT INTO road_log (id, kind, route, dir, mp_lo, mp_hi, title, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
					 ON CONFLICT(id) DO UPDATE SET last_seen = excluded.last_seen, kind = excluded.kind`
				)
				.bind(e.id, e.kind, e.route, e.dir, e.mp?.[0] ?? null, e.mp?.[1] ?? null, e.title.slice(0, 200), now, now)
		)
	);
}

/** road_log rows since a date, for the season summary. */
export async function getRoadLog(since: string): Promise<RoadLogRow[]> {
	const r = await db()
		.prepare('SELECT id, kind, route, dir, first_seen, last_seen FROM road_log WHERE first_seen >= ? ORDER BY first_seen')
		.bind(since)
		.all<RoadLogRow>();
	return r.results;
}

/** Kenosha Pass gusts by date, if fetched in the last 6 hours. */
export async function getPassWind(): Promise<Record<string, PassGust>> {
	const w = await getKV<{ fetchedAt: string; byDate: Record<string, PassGust> }>('_wind:kenosha');
	if (!w || Date.now() - Date.parse(w.fetchedAt) > 6 * 3_600_000) return {};
	return w.byDate;
}

// ---- Friends ---------------------------------------------------------------

export interface Friend {
	id: number;
	name: string;
	pins: string[];
	passes: PassRule[];
	ticketIn: number;
	createdAt: string;
	lastSeen: string | null;
}

interface FriendRow {
	id: number;
	name: string;
	code_hash: string;
	pins: string;
	passes: string;
	ticket_in: number;
	created_at: string;
	last_seen: string | null;
}

const toFriend = (r: FriendRow): Friend => ({
	id: r.id,
	name: r.name,
	pins: parse<string[]>(r.pins) ?? [],
	passes: parse<PassRule[]>(r.passes) ?? [],
	ticketIn: r.ticket_in,
	createdAt: r.created_at,
	lastSeen: r.last_seen
});

/** A friend and their code hash (for checking a cookie), or null. */
export async function getFriendAuth(id: number): Promise<{ friend: Friend; codeHash: string } | null> {
	const r = await db().prepare('SELECT * FROM friends WHERE id = ?').bind(id).first<FriendRow>();
	return r ? { friend: toFriend(r), codeHash: r.code_hash } : null;
}

export async function friendByCode(codeHash: string): Promise<{ id: number; codeHash: string } | null> {
	const r = await db().prepare('SELECT id, code_hash FROM friends WHERE code_hash = ?').bind(codeHash).first<{ id: number; code_hash: string }>();
	return r ? { id: r.id, codeHash: r.code_hash } : null;
}

export async function listFriends(): Promise<Friend[]> {
	const r = await db().prepare('SELECT * FROM friends ORDER BY name').all<FriendRow>();
	return r.results.map(toFriend);
}

export async function createFriend(name: string, codeHash: string, pins: string[]): Promise<void> {
	await db().prepare('INSERT INTO friends (name, code_hash, pins) VALUES (?, ?, ?)').bind(name, codeHash, JSON.stringify(pins)).run();
}

export async function setFriendCode(id: number, codeHash: string): Promise<void> {
	await db().prepare('UPDATE friends SET code_hash = ? WHERE id = ?').bind(codeHash, id).run();
}

export async function deleteFriend(id: number): Promise<void> {
	await db().prepare('DELETE FROM friends WHERE id = ?').bind(id).run();
}

export async function updateFriendPrefs(id: number, p: { pins?: string[]; passes?: PassRule[]; ticketIn?: number }): Promise<void> {
	const cur = await getFriendAuth(id);
	if (!cur) return;
	const f = { ...cur.friend, ...p };
	await db()
		.prepare('UPDATE friends SET pins = ?, passes = ?, ticket_in = ? WHERE id = ?')
		.bind(JSON.stringify(f.pins), JSON.stringify(f.passes), f.ticketIn, id)
		.run();
}

/** Record that a friend used the app, at most once an hour (no write on every request). */
export async function touchFriend(f: Friend): Promise<void> {
	if (f.lastSeen && Date.now() - Date.parse(`${f.lastSeen}Z`) < 3_600_000) return;
	await db().prepare("UPDATE friends SET last_seen = datetime('now') WHERE id = ?").bind(f.id).run();
}

/** Resorts as a friend sees them: their own pins, in their order. */
export function withFriendPins<T extends { id: string; pinned: boolean; sort_order: number }>(resorts: T[], pins: string[]): T[] {
	return resorts.map((r) => {
		const i = pins.indexOf(r.id);
		return { ...r, pinned: i >= 0, sort_order: i >= 0 ? i + 1 : 999 };
	});
}
