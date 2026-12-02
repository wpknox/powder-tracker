// SNOTEL measured snow: depth sensors are noisy and snow settles, so "new snow"
// is the biggest rise within a window, computed on a 3-hour median-smoothed series.
import type { ObsSummary } from './types';
import { addDays, addHours, parseLocal } from './time';
import { round1 } from './snow';

export interface ObsPoint {
	t: string; // "YYYY-MM-DDTHH:00" station local time
	depth: number | null;
	swe: number | null;
	temp: number | null;
}

/** "2026-11-28 01:00" → "2026-11-28T01:00" */
export const snotelTime = (s: string) => s.replace(' ', 'T').slice(0, 16);

export function smooth(points: ObsPoint[]): (number | null)[] {
	return points.map((_, i) => {
		const w = [points[i - 1]?.depth, points[i].depth, points[i + 1]?.depth].filter(
			(x): x is number => x !== null && x !== undefined
		);
		if (!w.length) return null;
		w.sort((a, b) => a - b);
		return w[Math.floor(w.length / 2)];
	});
}

/** Largest rise in depth between `from` and `to` (local hours). */
export function maxRise(points: ObsPoint[], depth: (number | null)[], from: string, to: string): number | null {
	const a = parseLocal(from);
	const b = parseLocal(to);
	let min = Infinity;
	let best = 0;
	let seen = 0;
	for (let i = 0; i < points.length; i++) {
		const x = parseLocal(points[i].t);
		if (x < a || x > b) continue;
		const d = depth[i];
		if (d === null) continue;
		seen++;
		min = Math.min(min, d);
		best = Math.max(best, d - min);
	}
	return seen >= 3 ? round1(best) : null;
}

export function summarizeObs(station: string, points: ObsPoint[], fetchedAt = new Date().toISOString()): ObsSummary {
	const sorted = [...points].sort((a, b) => (a.t < b.t ? -1 : 1));
	const depth = smooth(sorted);
	let li = sorted.length - 1;
	while (li >= 0 && depth[li] === null) li--;
	const latest = li >= 0 ? sorted[li] : null;
	const latestHour = latest?.t ?? null;
	const today = latestHour?.slice(0, 10) ?? null;
	const lastSwe = [...sorted].reverse().find((p) => p.swe !== null)?.swe ?? null;
	const lastTemp = [...sorted].reverse().find((p) => p.temp !== null)?.temp ?? null;
	const tail = latestHour ? sorted.map((p, i) => ({ t: p.t, d: depth[i] })).filter((p) => p.t > addHours(latestHour, -72)) : [];
	return {
		fetchedAt,
		station,
		latestHour,
		depthIn: li >= 0 ? depth[li] : null,
		sweIn: lastSwe,
		tempF: lastTemp,
		new24: latestHour ? maxRise(sorted, depth, addHours(latestHour, -24), latestHour) : null,
		new72: latestHour ? maxRise(sorted, depth, addHours(latestHour, -72), latestHour) : null,
		overnight: today ? maxRise(sorted, depth, `${addDays(today, -1)}T16:00`, `${today}T06:00`) : null,
		depthSeries: tail
	};
}

export interface ObsDaily {
	date: string;
	/** New snow for ski day D: rise from 6 am the day before to 6 am on D. */
	newIn: number | null;
	depthIn: number | null;
	sweIn: number | null;
}

export function dailyObs(points: ObsPoint[]): ObsDaily[] {
	const sorted = [...points].sort((a, b) => (a.t < b.t ? -1 : 1));
	if (!sorted.length) return [];
	const depth = smooth(sorted);
	const dates = [...new Set(sorted.map((p) => p.t.slice(0, 10)))];
	const out: ObsDaily[] = [];
	for (const date of dates) {
		const end = `${date}T06:00`;
		const idx = sorted.findIndex((p) => p.t === end);
		if (idx < 0) continue;
		out.push({
			date,
			newIn: maxRise(sorted, depth, `${addDays(date, -1)}T06:00`, end),
			depthIn: depth[idx],
			sweIn: sorted[idx].swe
		});
	}
	return out;
}
