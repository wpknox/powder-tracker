import { error, fail } from '@sveltejs/kit';
import { db, getConditions, getGroups, getPassAccess, getPassWind, getResort, getResorts, getRoadSnaps, getSettings, getState, getStates, latestForecast } from '#lib/server/db.ts';
import { medianDepth } from '#lib/core/skiday.ts';
import { issuesOn, liveEvents, roadsFetchedAt } from '#lib/core/roads.ts';
import { routeRoads } from '#lib/core/drive.ts';
import { accessPart, type Access } from '#lib/core/passes.ts';
import { buildHours, type HourMode } from '#lib/core/snow.ts';
import { addDays, nowLocalHour, nowLocalMinutes } from '#lib/core/time.ts';
import type { Hour, ModelKey } from '#lib/core/types.ts';

type HourPoint = { t: string; snowIn: number; tempF: number | null };

/** The next 72 h from now for one model (or the blend), rounded for the chart. */
function next72(hrs: Hour[], m: HourMode, nowHour: string): HourPoint[] {
	const i0 = Math.max(0, hrs.findIndex((h) => h.t === nowHour));
	return hrs
		.slice(i0, i0 + 72)
		.filter((h) => m === 'blend' || h.src)
		.map((h) => ({ t: h.t, snowIn: Math.round(h.snowIn * 100) / 100, tempF: h.tempF === null ? null : Math.round(h.tempF) }));
}

/** Snow per calendar day from today on, over the hours the model covers. */
function dailyTotals(hrs: Hour[], today: string): Record<string, number> {
	const byDay: Record<string, number> = {};
	for (const h of hrs) {
		if (!h.src || h.t < today) continue;
		const d = h.t.slice(0, 10);
		byDay[d] = (byDay[d] ?? 0) + h.snowIn;
	}
	return Object.fromEntries(Object.entries(byDay).map(([k, v]) => [k, Math.round(v * 10) / 10]));
}

export async function load({ params, locals }) {
	const found = await getResort(params.id);
	if (!found) error(404, 'Resort not found');
	// A friend sees their own pin, not the owner's.
	const resort = locals.friend ? { ...found, pinned: locals.friend.pins.includes(found.id) } : found;
	const [state, blob, groups, settings, roadSnaps] = await Promise.all([
		getState(resort.id),
		latestForecast(resort.id),
		getGroups(),
		getSettings(),
		getRoadSnaps()
	]);
	// Ski day needs this resort's SNOTEL conditions and the median depth across all resorts.
	const [allResorts, allStates] = await Promise.all([getResorts(), getStates()]);
	const nowHour = nowLocalHour(resort.tz);
	const today = nowHour.slice(0, 10);
	const conds = await getConditions(allResorts, allStates, today);
	// Live road events on any of this resort's routes; the page applies them to today's drive.
	const roadIssues = issuesOn(routeRoads(resort), liveEvents(roadSnaps, Date.now()));
	// Pass cost for this resort; personal, so owner only.
	let access: Access | null = null;
	if (locals.role === 'owner') access = (await getPassAccess([resort], settings.passes, today))[resort.id] ?? null;
	else if (locals.friend) access = (await getPassAccess([resort], locals.friend.passes, today, false))[resort.id] ?? null;
	const pass = accessPart(access, locals.friend ? locals.friend.ticketIn : settings.ticketIn, (id) => groups.find((g) => g.id === id)?.name ?? 'pass');

	// Hourly next 72 h and daily totals per model, for the comparison toggle.
	const modes: HourMode[] = ['blend', ...((blob ? Object.keys(blob.models) : []) as ModelKey[])];
	const hourly: Partial<Record<HourMode, HourPoint[]>> = {};
	const dailyByModel: Partial<Record<HourMode, Record<string, number>>> = {};
	if (blob) {
		for (const m of modes) {
			const hrs = buildHours(blob, resort, nowHour, m);
			hourly[m] = next72(hrs, m, nowHour);
			dailyByModel[m] = dailyTotals(hrs, today);
		}
	}

	// Forecast vs reality: what the 6 am forecast the day before said vs what SNOTEL measured.
	const station = resort.snotel[0] ?? null;
	const from = addDays(today, -10);
	const [obsRows, fcRows, saved] = await Promise.all([
		station
			? db().prepare('SELECT date, new_in, depth_in FROM obs_daily WHERE station = ? AND date >= ? ORDER BY date DESC').bind(station, from).all<{ date: string; new_in: number | null; depth_in: number | null }>()
			: Promise.resolve({ results: [] as { date: string; new_in: number | null; depth_in: number | null }[] }),
		db()
			.prepare('SELECT date, lead_days, snow_in, overnight_in, lo_in, hi_in FROM forecast_daily WHERE resort_id = ? AND date >= ? AND lead_days IN (0, 1)')
			.bind(resort.id, from)
			.all<{ date: string; lead_days: number; snow_in: number; overnight_in: number; lo_in: number; hi_in: number }>(),
		db().prepare('SELECT id, kind, title, note, start_date, end_date, created_at FROM saved WHERE resort_id = ? ORDER BY created_at DESC').bind(resort.id).all()
	]);
	// Forecast for ski day D's 6am-to-6am window ≈ previous day's daytime + D's overnight;
	// use the lead-1 forecast of D's overnight plus the previous day's calendar snow as a simple proxy.
	const fc = new Map<string, number>();
	for (const r of fcRows.results) if (r.lead_days === 1) fc.set(r.date, r.overnight_in);
	const vsReality = obsRows.results.map((o) => ({
		date: o.date,
		measured: o.new_in,
		depth: o.depth_in,
		forecast: fc.get(o.date) ?? null
	}));

	return {
		resort,
		summary: state.summary,
		nws: state.nws,
		obs: state.obs,
		hourly,
		dailyByModel,
		modes,
		groups,
		settings: { inchesPerDriveHour: settings.inchesPerDriveHour, arriveBy: settings.arriveBy, leaveResortAt: settings.leaveResortAt },
		nowHour,
		// To the minute, for "leave now" once today's leave time has passed.
		nowMin: nowLocalMinutes(resort.tz),
		vsReality,
		// Saved notes are personal: viewers never receive them.
		saved: locals.role !== 'owner' ? [] : saved.results as { id: number; kind: string; title: string | null; note: string | null; start_date: string | null; end_date: string | null; created_at: string }[],
		ensembleAt: state.summary?.ensembleAt ?? null,
		pass,
		wind: await getPassWind(),
		ski: { cond: conds[resort.id] ?? null, medianDepth: medianDepth(Object.values(conds)) },
		roads: { fetchedAt: roadsFetchedAt(roadSnaps), issues: roadIssues, routed: routeRoads(resort).length > 0 }
	};
}

export const actions = {
	pin: async ({ params, request }) => {
		const f = await request.formData();
		const pinned = f.get('pinned') === '1';
		if (pinned) {
			await db()
				.prepare('UPDATE resorts SET pinned = 1, sort_order = (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM resorts WHERE pinned = 1) WHERE id = ?')
				.bind(params.id)
				.run();
		} else {
			await db().prepare('UPDATE resorts SET pinned = 0 WHERE id = ?').bind(params.id).run();
		}
		return { ok: true };
	},
	snapshot: async ({ params, request }) => {
		const f = await request.formData();
		const note = String(f.get('note') ?? '').slice(0, 500);
		const state = await getState(params.id);
		const resort = await getResort(params.id);
		if (!state.summary || !resort) return fail(400, { error: 'No forecast to save yet' });
		const s = state.summary;
		const payload = { next24: s.next24, next48: s.next48, next72: s.next72, days: s.days, chairs: s.chairs, fetchedAt: s.fetchedAt };
		await db()
			.prepare("INSERT INTO saved (kind, resort_id, title, note, payload) VALUES ('snapshot', ?, ?, ?, ?)")
			.bind(params.id, `${resort.name} forecast`, note || null, JSON.stringify(payload))
			.run();
		return { saved: 'snapshot' };
	},
	trip: async ({ params, request }) => {
		const f = await request.formData();
		const start = String(f.get('start') ?? '');
		const end = String(f.get('end') ?? '') || start;
		const note = String(f.get('note') ?? '').slice(0, 500);
		if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end < start) {
			return fail(400, { error: 'Pick a start date and an end date on or after it' });
		}
		const resort = await getResort(params.id);
		await db()
			.prepare("INSERT INTO saved (kind, resort_id, title, note, start_date, end_date) VALUES ('trip', ?, ?, ?, ?, ?)")
			.bind(params.id, `${resort?.name ?? params.id} trip`, note || null, start, end)
			.run();
		return { saved: 'trip' };
	},
	groups: async ({ params, request }) => {
		const f = await request.formData();
		const ids = f.getAll('group').map(Number).filter(Number.isFinite);
		await db().batch([
			db().prepare('DELETE FROM resort_groups WHERE resort_id = ?').bind(params.id),
			...ids.map((g) => db().prepare('INSERT OR IGNORE INTO resort_groups (resort_id, group_id) VALUES (?, ?)').bind(params.id, g))
		]);
		return { saved: 'groups' };
	}
};
