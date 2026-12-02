// D1 access. The app only ever reads what the cron ingest wrote.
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
import { ROAD_FEEDS, type RoadSnapshot } from '#lib/core/roads.ts';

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
