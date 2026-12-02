import { fail } from '@sveltejs/kit';
import { db, getGroups, getResorts, getSettings } from '#lib/server/db.ts';
import { seasonStart } from '#lib/core/passes.ts';
import { seasonStats } from '#lib/core/season.ts';
import { nowLocalHour } from '#lib/core/time.ts';
import type { GpxSummary } from '#lib/core/gpx.ts';
import { disconnectStrava, getStrava, stravaConfigured, syncStrava } from '#lib/server/strava.ts';

interface DayRow {
	id: number;
	strava_id: string | null;
	date: string;
	resort_id: string | null;
	rating: number | null;
	note: string | null;
	vertical_ft: number | null;
	runs: number | null;
	lifts: number | null;
	top_mph: number | null;
	distance_mi: number | null;
	duration_min: number | null;
}

export async function load() {
	const [rows, resorts, groups, strava, settings] = await Promise.all([
		db().prepare('SELECT * FROM ski_days ORDER BY date DESC, id DESC').all<DayRow>(),
		getResorts(),
		getGroups(),
		getStrava(),
		getSettings()
	]);
	const days = rows.results;
	// Join each day with what the forecast said and what SNOTEL measured.
	const dates = [...new Set(days.map((d) => d.date))];
	const cond = new Map<string, { measured: number | null; depth: number | null; forecast: number | null }>();
	if (dates.length) {
		const ph = dates.map(() => '?').join(',');
		const [obs, fc] = await Promise.all([
			db().prepare(`SELECT station, date, new_in, depth_in FROM obs_daily WHERE date IN (${ph})`).bind(...dates).all<{ station: string; date: string; new_in: number | null; depth_in: number | null }>(),
			db().prepare(`SELECT resort_id, date, overnight_in FROM forecast_daily WHERE lead_days = 1 AND date IN (${ph})`).bind(...dates).all<{ resort_id: string; date: string; overnight_in: number }>()
		]);
		for (const d of days) {
			const r = resorts.find((x) => x.id === d.resort_id);
			const o = obs.results.find((x) => x.station === r?.snotel[0] && x.date === d.date);
			const f = fc.results.find((x) => x.resort_id === d.resort_id && x.date === d.date);
			cond.set(String(d.id), { measured: o?.new_in ?? null, depth: o?.depth_in ?? null, forecast: f?.overnight_in ?? null });
		}
	}
	const season = seasonStart(nowLocalHour('America/Denver').slice(0, 10));
	return {
		days: days.map((d) => ({ ...d, conditions: cond.get(String(d.id)) ?? null })),
		resorts: resorts.map((r) => ({ id: r.id, name: r.name, groups: r.groups })),
		groups,
		season,
		stats: seasonStats(
			days.map((d) => ({ ...d, measured: cond.get(String(d.id))?.measured ?? null })),
			season,
			(id) => resorts.find((r) => r.id === id)?.groups ?? [],
			settings.passes
		),
		today: nowLocalHour('America/Denver').slice(0, 10),
		// Status only: tokens never leave the server.
		strava: {
			configured: stravaConfigured(),
			connected: !!strava,
			athlete: strava?.athleteName ?? null,
			lastSync: strava?.lastSync ?? null,
			lastResult: strava?.lastResult ?? null
		}
	};
}


export const actions = {
	add: async ({ request }) => {
		const f = await request.formData();
		const date = String(f.get('date') ?? '');
		const resort = String(f.get('resort') ?? '') || null;
		const rating = Number(f.get('rating') ?? 0) || null;
		const note = String(f.get('note') ?? '').slice(0, 1000) || null;
		if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(400, { error: 'Pick a date' });
		let gpx: GpxSummary | null = null;
		const raw = String(f.get('gpx') ?? '');
		if (raw) {
			try {
				gpx = JSON.parse(raw) as GpxSummary;
			} catch {
				return fail(400, { error: "Couldn't read that GPX summary" });
			}
		}
		const res = await db()
			.prepare(
				'INSERT INTO ski_days (date, resort_id, rating, note, vertical_ft, runs, lifts, top_mph, distance_mi, duration_min) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id'
			)
			.bind(date, resort, rating, note, gpx?.verticalFt ?? null, gpx?.runs ?? null, gpx?.lifts ?? null, gpx?.topMph ?? null, gpx?.distanceMi ?? null, gpx?.durationMin ?? null)
			.first<{ id: number }>();
		if (gpx && res?.id) {
			const segs = gpx.segments.slice(0, 400);
			for (let i = 0; i < segs.length; i += 50) {
				await db().batch(
					segs.slice(i, i + 50).map((s) =>
						db()
							.prepare('INSERT INTO ski_segments (day_id, kind, start, end, vertical_ft, top_mph, distance_mi) VALUES (?, ?, ?, ?, ?, ?, ?)')
							.bind(res.id, s.kind, s.start, s.end, s.verticalFt, s.topMph, s.distanceMi)
					)
				);
			}
		}
		return { added: true };
	},
	rate: async ({ request }) => {
		const f = await request.formData();
		await db().prepare('UPDATE ski_days SET rating = ? WHERE id = ?').bind(Number(f.get('rating')) || null, Number(f.get('id'))).run();
		return { ok: true };
	},
	stravaSync: async () => {
		try {
			const r = await syncStrava();
			if (!r) return fail(400, { error: 'Strava is not connected' });
			return { synced: r };
		} catch (e) {
			return fail(502, { error: `Strava sync failed: ${e instanceof Error ? e.message : String(e)}` });
		}
	},
	stravaDisconnect: async () => {
		await disconnectStrava();
		return { disconnected: true };
	},
	delete: async ({ request }) => {
		const id = Number((await request.formData()).get('id'));
		await db().batch([
			db().prepare('DELETE FROM ski_segments WHERE day_id = ?').bind(id),
			db().prepare('DELETE FROM ski_days WHERE id = ?').bind(id)
		]);
		return { ok: true };
	}
};
