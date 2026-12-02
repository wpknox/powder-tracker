// Season totals for My days: counts, vertical, powder days, pass use, best day, by month.
import type { PassRule } from './passes';

export interface SeasonDay {
	date: string;
	resort_id: string | null;
	rating: number | null;
	vertical_ft: number | null;
	top_mph: number | null;
	/** SNOTEL new snow that morning at the resort's station, if known. */
	measured: number | null;
}

export interface SeasonStats {
	days: number;
	vertical: number;
	/** Days with 6″+ measured that morning. */
	powderDays: number;
	avgRating: number | null;
	topMph: number | null;
	best: { date: string; resort_id: string | null; vertical_ft: number } | null;
	/** Per pass group: days used, and the limit for a limited pass. */
	passes: { group: number; used: number; days: number | null }[];
	/** "2026-12" → days, in month order. */
	months: { month: string; days: number }[];
	resorts: { resort_id: string | null; days: number }[];
}

export const POWDER_DAY_IN = 6;

export function seasonStats(
	all: SeasonDay[],
	since: string,
	groupsOf: (resortId: string | null) => number[],
	passes: PassRule[]
): SeasonStats {
	const days = all.filter((d) => d.date >= since);
	// One ski day per date, even if logged twice (GPX and Strava both): count distinct dates for days.
	const dates = new Set(days.map((d) => d.date));
	const ratings = days.map((d) => d.rating).filter((r): r is number => r !== null);
	const tops = days.map((d) => d.top_mph).filter((r): r is number => r !== null);
	let best: SeasonStats['best'] = null;
	for (const d of days) if (d.vertical_ft && (!best || d.vertical_ft > best.vertical_ft)) best = { date: d.date, resort_id: d.resort_id, vertical_ft: d.vertical_ft };
	const count = <K>(key: (d: SeasonDay) => K) => {
		const m = new Map<K, Set<string>>();
		for (const d of days) {
			const k = key(d);
			const set = m.get(k) ?? new Set<string>();
			set.add(d.date);
			m.set(k, set);
		}
		return m;
	};
	const unlimited = passes.filter((p) => p.days === null).map((p) => p.group);
	return {
		days: dates.size,
		vertical: days.reduce((a, d) => a + (d.vertical_ft ?? 0), 0),
		powderDays: new Set(days.filter((d) => (d.measured ?? 0) >= POWDER_DAY_IN).map((d) => d.date)).size,
		avgRating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null,
		topMph: tops.length ? Math.round(Math.max(...tops)) : null,
		best,
		passes: passes.map((p) => {
			// A limited pass only spends a day where no unlimited pass covers the resort (as passes.ts counts).
			const on = days.filter((d) => {
				const gs = groupsOf(d.resort_id);
				return gs.includes(p.group) && (p.days === null || !gs.some((g) => unlimited.includes(g)));
			});
			return { group: p.group, used: new Set(on.map((d) => d.date)).size, days: p.days };
		}),
		months: [...count((d) => d.date.slice(0, 7))].map(([month, s]) => ({ month, days: s.size })).sort((a, b) => a.month.localeCompare(b.month)),
		resorts: [...count((d) => d.resort_id)].map(([resort_id, s]) => ({ resort_id, days: s.size })).sort((a, b) => b.days - a.days)
	};
}
