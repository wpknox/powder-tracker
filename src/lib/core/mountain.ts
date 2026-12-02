// Plain-language reads of a day's wind and snow line, for cards and day details.
// Wind levels follow the idea of SNOW.fyi's lift-operations wind scale, set on gusts at the forecast
// elevation (upper mountain), where Colorado's exposed lifts (A-Basin's Lenawee, Loveland's Chair 9,
// Breck's T-bars, Winter Park's Panoramic) go on wind hold first.
import type { DaySummary } from './types';
import { addDays } from './time';

export type WindLevel = 'calm' | 'breezy' | 'windy' | 'holds';

export function windLevel(gustMph: number | null): WindLevel | null {
	if (gustMph === null) return null;
	if (gustMph >= 55) return 'holds';
	if (gustMph >= 40) return 'windy';
	if (gustMph >= 25) return 'breezy';
	return 'calm';
}

export const WIND_TEXT: Record<WindLevel, string> = {
	calm: 'Light wind',
	breezy: 'Breezy, cold on the lifts',
	windy: 'Windy: exposed upper lifts may go on hold',
	holds: 'Wind holds likely on upper lifts'
};

/** Short tag for a card, only when wind could change the day. */
export function windTag(gustMph: number | null): string | null {
	const l = windLevel(gustMph);
	if (l === 'holds') return '💨 holds likely';
	if (l === 'windy') return '💨 windy';
	return null;
}

/**
 * Where the snow line sits on the mountain while it's snowing. `fzlFt` in a day summary is already
 * the snow level (freezing level − 1,000 ft) during precip.
 */
export function snowLine(day: Pick<DaySummary, 'fzlFt' | 'snow'>, baseFt: number, summitFt: number): string | null {
	if (day.fzlFt === null || day.snow < 0.5) return null;
	if (day.fzlFt <= baseFt) return 'Snow to the base';
	if (day.fzlFt >= summitFt) return 'Rain or mix to the summit';
	return `Rain or mix below ${(Math.round(day.fzlFt / 100) * 100).toLocaleString('en-US')} ft`;
}

/** Daytime (9 am–3 pm local) mean sky cover per date, %, from hourly points. */
export function daytimeSky(hours: { t: string; pct: number }[]): Record<string, number> {
	const acc: Record<string, { sum: number; n: number }> = {};
	for (const h of hours) {
		const hr = Number(h.t.slice(11, 13));
		if (hr < 9 || hr > 15) continue;
		const d = h.t.slice(0, 10);
		const a = (acc[d] ??= { sum: 0, n: 0 });
		a.sum += h.pct;
		a.n++;
	}
	return Object.fromEntries(Object.entries(acc).map(([d, a]) => [d, Math.round(a.sum / a.n)]));
}

/** Fresh snow (in) and a mostly clear day: the best kind of powder day. */
export const BLUEBIRD = { maxSkyPct: 30, minFreshIn: 3 };

export function isBluebird(skyPct: number | null | undefined, freshIn: number): boolean {
	return skyPct !== null && skyPct !== undefined && skyPct <= BLUEBIRD.maxSkyPct && freshIn >= BLUEBIRD.minFreshIn;
}

/** Fresh snow on the ground at first chair on `date`: its overnight plus the day before's daytime. */
export function freshFor(days: Pick<DaySummary, 'date' | 'overnight' | 'day'>[], date: string): number {
	const d = days.find((x) => x.date === date);
	const prev = days.find((x) => x.date === addDays(date, -1));
	return (d?.overnight ?? 0) + (prev?.day ?? 0);
}

/** Dates in `days` that look bluebird, given NWS daytime sky cover per date. */
export function bluebirdDates(days: Pick<DaySummary, 'date' | 'overnight' | 'day'>[], sky: Record<string, number> | undefined): string[] {
	if (!sky) return [];
	return days.filter((d) => isBluebird(sky[d.date], freshFor(days, d.date))).map((d) => d.date);
}

/** Open-Meteo hourly gusts (local time) → peak per date, 5–10 am and 1–7 pm. */
export function passGustByDate(times: string[], gusts: (number | null)[]): Record<string, { am: number | null; pm: number | null }> {
	const out: Record<string, { am: number | null; pm: number | null }> = {};
	times.forEach((t, i) => {
		const g = gusts[i];
		if (typeof g !== 'number') return;
		const date = t.slice(0, 10);
		const h = Number(t.slice(11, 13));
		const slot = out[date] ?? (out[date] = { am: null, pm: null });
		if (h >= 5 && h <= 10) slot.am = Math.max(slot.am ?? 0, g);
		if (h >= 13 && h <= 19) slot.pm = Math.max(slot.pm ?? 0, g);
	});
	return out;
}
