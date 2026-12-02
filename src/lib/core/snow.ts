// Turns raw model output into skiable inches: snow ratio, model blending,
// Overnight/Day buckets, chairlift blocks and confidence ranges.
import type {
	Chair,
	DaySummary,
	EnsembleBlob,
	ForecastBlob,
	Hour,
	ModelKey,
	Range,
	Resort,
	Summary
} from './types';
import { addDays, addHours, dow, hoursBetween, parseLocal, weekendDates } from './time';

const MM_PER_IN = 25.4;
export const MODEL_LABEL: Record<ModelKey, string> = {
	hrrr: 'HRRR',
	ecmwf: 'ECMWF',
	gfs: 'GFS'
};

/**
 * Snow-to-liquid ratio from the air temperature at forecast elevation.
 * Open-Meteo uses a flat 7:1; cold Colorado storms are much fluffier.
 * Peak fluff is in the dendritic growth zone (roughly 10–18°F at the surface
 * on a cold storm); very cold air makes small, denser crystals.
 */
export function snowRatio(tempF: number | null): number {
	if (tempF === null) return 12;
	if (tempF >= 32) return 8;
	if (tempF >= 28) return 10;
	if (tempF >= 24) return 12;
	if (tempF >= 18) return 15;
	if (tempF >= 10) return 17;
	if (tempF >= 0) return 15;
	return 12;
}

export const cToF = (c: number | null) => (c === null ? null : c * 1.8 + 32);
export const kmhToMph = (k: number | null) => (k === null ? null : k * 0.621371);
export const mToFt = (m: number | null) => (m === null ? null : m * 3.28084);
export const cmToIn = (cm: number) => cm / 2.54;

/** Liquid water (mm) that falls as snow this hour, and the Open-Meteo 7:1 depth (in). */
function snowWater(
	omSnowCm: number | null,
	precipMm: number | null,
	tempC: number | null
): { waterMm: number; omIn: number } {
	if (omSnowCm !== null) {
		return { waterMm: (omSnowCm * 10) / 7, omIn: cmToIn(omSnowCm) };
	}
	if (precipMm !== null && tempC !== null && tempC <= 0.5) {
		return { waterMm: precipMm, omIn: cmToIn((precipMm * 7) / 10) };
	}
	return { waterMm: 0, omIn: 0 };
}

export type HourMode = 'blend' | ModelKey;

/**
 * Hourly series for a resort. "blend" uses HRRR for the first 48 h (sharpest
 * for timing), then ECMWF, then GFS as the fallback.
 */
export function buildHours(
	blob: ForecastBlob,
	resort: Pick<Resort, 'ratio_adj'>,
	nowHour: string,
	mode: HourMode = 'blend'
): Hour[] {
	const { hrrr, ecmwf, gfs } = blob.models;
	const len = Math.max(
		hrrr?.precipMm.length ?? 0,
		ecmwf?.precipMm.length ?? 0,
		gfs?.precipMm.length ?? 0
	);
	const offsetNow = hoursBetween(blob.start, nowHour);
	const out: Hour[] = [];
	const has = (k: ModelKey | undefined, i: number) => {
		if (!k) return false;
		const s = blob.models[k];
		return !!s && s.precipMm[i] !== null && s.precipMm[i] !== undefined && s.tempC[i] !== null;
	};

	for (let i = 0; i < len; i++) {
		let src: ModelKey | undefined;
		if (mode === 'blend') {
			const lead = i - offsetNow;
			const order: ModelKey[] = lead < 48 ? ['hrrr', 'ecmwf', 'gfs'] : ['ecmwf', 'gfs'];
			src = order.find((k) => has(k, i));
		} else if (has(mode, i)) {
			src = mode;
		}
		const t = addHours(blob.start, i);
		if (!src) {
			out.push({ t, snowIn: 0, omSnowIn: 0, tempF: null, gustMph: null, fzlFt: null, precipIn: 0, src: null });
			continue;
		}
		const s = blob.models[src]!;
		const tempF = cToF(s.tempC[i]);
		const { waterMm, omIn } = snowWater(s.omSnowCm[i], s.precipMm[i], s.tempC[i]);
		const snowIn = (waterMm / MM_PER_IN) * snowRatio(tempF) * (resort.ratio_adj || 1);
		// ECMWF has no freezing level on Open-Meteo; borrow GFS's.
		const fzl = s.fzlM[i] ?? gfs?.fzlM[i] ?? null;
		out.push({
			t,
			snowIn,
			omSnowIn: omIn,
			tempF,
			gustMph: kmhToMph(s.gustKmh[i] ?? null),
			fzlFt: mToFt(fzl),
			precipIn: (s.precipMm[i] ?? 0) / MM_PER_IN,
			src
		});
	}
	return out;
}

function sumWindow(hours: Hour[], from: string, to: string, key: 'snowIn' | 'omSnowIn' = 'snowIn') {
	const a = parseLocal(from);
	const b = parseLocal(to);
	let s = 0;
	let n = 0;
	for (const h of hours) {
		const x = parseLocal(h.t);
		if (x >= a && x < b) {
			s += h[key];
			if (h.src) n++;
		}
	}
	return { sum: s, covered: n, expected: Math.round((b - a) / 3600_000) };
}

export const round1 = (x: number) => Math.round(x * 10) / 10;

export function chairLevel(inches: number): 0 | 1 | 2 | 3 {
	if (inches < 0.2) return 0;
	if (inches < 1) return 1;
	if (inches < 2.5) return 2;
	return 3;
}

/** 12 chairs × 6 h, starting at the current 6-hour block. */
export function buildChairs(hours: Hour[], nowHour: string): Chair[] {
	const h = Number(nowHour.slice(11, 13));
	return chairsFrom(hours, `${nowHour.slice(0, 11)}${String(Math.floor(h / 6) * 6).padStart(2, '0')}:00`);
}

/**
 * The coming weekend as 12 six-hour chairs: Friday 00:00 to Sunday midnight, so Friday-night
 * snow (what you ski Saturday) shows too. Empty when the forecast doesn't reach the weekend.
 */
export function buildWeekendChairs(hours: Hour[], nowHour: string, days: { date: string }[]): Chair[] {
	const wk = weekendDates(nowHour, days);
	if (!wk.length) return [];
	const sat = dow(wk[0]) === 6 ? wk[0] : addDays(wk[0], -1);
	return chairsFrom(hours, `${addDays(sat, -1)}T00:00`);
}

function chairsFrom(hours: Hour[], start: string): Chair[] {
	const chairs: Chair[] = [];
	for (let i = 0; i < 12; i++) {
		const s = addHours(start, i * 6);
		const snow = sumWindow(hours, s, addHours(s, 6)).sum;
		chairs.push({ start: s, snow: round1(snow), level: chairLevel(snow) });
	}
	return chairs;
}

/** Window ids shared by the ensemble processing and the summary. */
export function windowBounds(id: string, nowHour: string): [string, string] {
	if (id.startsWith('h')) {
		const n = Number(id.slice(1));
		return [nowHour, addHours(nowHour, n)];
	}
	const [kind, date] = id.split(':');
	if (kind === 'd') return [`${date}T00:00`, `${addDays(date, 1)}T00:00`];
	if (kind === 'on') return [`${addDays(date, -1)}T16:00`, `${date}T06:00`];
	return [`${date}T06:00`, `${date}T16:00`]; // day
}

interface RangeCtx {
	hours: Hour[];
	ens: EnsembleBlob | null;
	nowHour: string;
	globalFactor: number;
	/** per-model hours for spread fallback */
	modelHours: Partial<Record<ModelKey, Hour[]>>;
}

/**
 * Headline = consensus: the median of each model that covers the window
 * (HRRR, ECMWF, GFS) and the ensemble median. Models often disagree a lot
 * (HRRR loves Front Range upslope), so no single model sets the number.
 * Range = ensemble 10th–90th percentile, widened to cover every model, so a
 * wide range honestly means "models disagree — wait a day".
 * Ensemble members use Open-Meteo's 7:1 ratio; they're rescaled by our
 * temperature-based ratio for the same window (ECMWF temps, since it's the
 * ECMWF ensemble).
 */
function rangeFor(id: string, ctx: RangeCtx, ensId = id): Range {
	const [from, to] = windowBounds(id, ctx.nowHour);
	const blendMid = sumWindow(ctx.hours, from, to).sum;
	const ref = ctx.modelHours.ecmwf ?? ctx.hours;
	const refSnow = sumWindow(ref, from, to).sum;
	const refOm = sumWindow(ref, from, to, 'omSnowIn').sum;
	const factor = refOm >= 0.1 ? refSnow / refOm : ctx.globalFactor;

	const candidates: number[] = [];
	const covering = new Map<ModelKey, number>();
	for (const [k, mh] of Object.entries(ctx.modelHours) as [ModelKey, Hour[]][]) {
		const w = sumWindow(mh, from, to);
		if (w.covered >= w.expected * 0.9) covering.set(k, w.sum);
	}
	// GFS-seamless *is* HRRR for the first ~48 h over the US: one vote, not two.
	if (covering.has('hrrr')) covering.delete('gfs');
	candidates.push(...covering.values());
	const e = ctx.ens?.windows[ensId];
	if (e) candidates.push(e.p50 * factor);
	if (!candidates.length) candidates.push(blendMid);
	const sorted = [...candidates].sort((a, b) => a - b);
	const mid = candidates.length >= 2 ? percentile(sorted, 0.5) : blendMid;

	let lo = sorted[0];
	let hi = sorted[sorted.length - 1];
	if (e) {
		lo = Math.min(lo, e.p10 * factor);
		hi = Math.max(hi, e.p90 * factor);
	} else if (candidates.length < 2) {
		lo = mid * 0.6;
		hi = mid * 1.5;
	}
	return { mid: round1(mid), lo: round1(Math.min(lo, mid)), hi: round1(Math.max(hi, mid)) };
}

const roundOrNull = (x: number | null, step = 1) => (x === null ? null : Math.round(x / step) * step);
const maxOf = (xs: number[]) => (xs.length ? Math.max(...xs) : null);
const minOf = (xs: number[]) => (xs.length ? Math.min(...xs) : null);
const present = (xs: (number | null)[]) => xs.filter((x): x is number => x !== null);

/** Snow-weighted temperature while it snowed, in °F (null if it didn't). */
function snowTempOf(window: Hour[]): number | null {
	const snowing = window.filter((h) => h.snowIn > 0.05 && h.tempF !== null);
	const w = snowing.reduce((s, h) => s + h.snowIn, 0);
	return w > 0 ? snowing.reduce((s, h) => s + h.tempF! * h.snowIn, 0) / w : null;
}

/** Rain at the base: the snow level (≈ freezing level − 1,000 ft) above the base, or warm at the base, while it's wet. */
function rainRiskOf(wet: Hour[], resort: Pick<Resort, 'base_ft' | 'forecast_ft'>): boolean {
	const lapse = (resort.forecast_ft - resort.base_ft) * 0.0035; // ~3.5°F per 1000 ft
	const snowLevelAboveBase = (h: Hour) => h.fzlFt !== null && h.fzlFt - 1000 > resort.base_ft;
	const warmAtBase = (h: Hour) => h.tempF !== null && h.tempF + lapse > 34;
	return wet.some((h) => h.precipIn > 0.02 && (snowLevelAboveBase(h) || warmAtBase(h)));
}

/** One model's name if a single model covers the day, 'mix' if several, null if none. */
function sourceOf(dayHours: Hour[]): ModelKey | 'mix' | null {
	const srcs = new Set(dayHours.map((h) => h.src).filter(Boolean));
	if (srcs.size === 1) return [...srcs][0] as ModelKey;
	return srcs.size ? 'mix' : null;
}

function buildDay(
	date: string,
	i: number,
	dayHours: Hour[],
	ctx: RangeCtx,
	resort: Pick<Resort, 'base_ft' | 'forecast_ft'>
): DaySummary {
	const d = rangeFor(`d:${date}`, ctx);
	const on = rangeFor(`on:${date}`, ctx);
	const dy = rangeFor(`day:${date}`, ctx);
	const temps = present(dayHours.map((h) => h.tempF));
	// The ski day's snow falls from 4 pm the day before to 4 pm.
	const [wFrom, wTo] = [`${addDays(date, -1)}T16:00`, `${date}T16:00`];
	const window = ctx.hours.filter((h) => h.t >= wFrom && h.t < wTo);
	const skiHours = dayHours.filter((h) => h.t.slice(11) >= '06:00' && h.t.slice(11) < '16:00');
	const wet = window.filter((h) => h.precipIn > 0.01);
	const fzl = maxOf(present(wet.map((h) => h.fzlFt)));
	const hasEns = !!ctx.ens?.windows[`d:${date}`];
	return {
		date,
		snow: d.mid,
		lo: d.lo,
		hi: d.hi,
		overnight: on.mid,
		onLo: on.lo,
		onHi: on.hi,
		day: dy.mid,
		dayLo: dy.lo,
		dayHi: dy.hi,
		hiF: roundOrNull(maxOf(temps)),
		loF: roundOrNull(minOf(temps)),
		snowTempF: roundOrNull(snowTempOf(window)),
		gustMph: roundOrNull(maxOf(present(skiHours.map((h) => h.gustMph)))),
		// Snow level sits roughly 1,000 ft below the freezing level.
		fzlFt: roundOrNull(fzl === null ? null : fzl - 1000, 100),
		rainRisk: rainRiskOf(wet, resort),
		src: sourceOf(dayHours),
		lowConfidence: i >= 7 || (!hasEns && i >= 5 && d.hi - d.lo > Math.max(4, d.mid))
	};
}

export function buildSummary(
	blob: ForecastBlob,
	ens: EnsembleBlob | null,
	resort: Pick<Resort, 'ratio_adj' | 'base_ft' | 'forecast_ft'>,
	nowHour: string,
	builtAt = new Date().toISOString()
): Summary {
	const hours = buildHours(blob, resort, nowHour);
	const modelHours: Partial<Record<ModelKey, Hour[]>> = {};
	for (const k of Object.keys(blob.models) as ModelKey[]) {
		modelHours[k] = buildHours(blob, resort, nowHour, k);
	}
	const totalSnow = hours.reduce((s, h) => s + h.snowIn, 0);
	const totalOm = hours.reduce((s, h) => s + h.omSnowIn, 0);
	const globalFactor = totalOm >= 0.5 ? totalSnow / totalOm : 2;
	const ctx: RangeCtx = { hours, ens, nowHour, globalFactor, modelHours };

	const today = nowHour.slice(0, 10);
	const days: DaySummary[] = [];
	const lastHour = hours.length ? hours[hours.length - 1].t : nowHour;
	for (let i = 0; i < 16; i++) {
		const date = addDays(today, i);
		if (`${date}T23:00` > lastHour) break;
		const dayHours = hours.filter((h) => h.t.startsWith(date));
		if (!dayHours.some((h) => h.src)) break;
		days.push(buildDay(date, i, dayHours, ctx, resort));
	}

	const models72: Partial<Record<ModelKey, number>> = {};
	for (const [k, mh] of Object.entries(modelHours) as [ModelKey, Hour[]][]) {
		const w = sumWindow(mh, nowHour, addHours(nowHour, 72));
		if (w.covered >= w.expected * 0.9) models72[k] = round1(w.sum);
	}
	const nowIdx = hours.findIndex((h) => h.t === nowHour);

	return {
		v: 1,
		builtAt,
		fetchedAt: blob.fetchedAt,
		ensembleAt: ens?.fetchedAt ?? null,
		tz: blob.tz,
		nowHour,
		days,
		chairs: buildChairs(hours, nowHour),
		weekendChairs: buildWeekendChairs(hours, nowHour, days),
		next24: rangeFor('h24', ctx),
		next48: rangeFor('h48', ctx),
		next72: rangeFor('h72', ctx),
		models72,
		snowingNow: nowIdx >= 0 && hours.slice(nowIdx, nowIdx + 2).some((h) => h.snowIn >= 0.1)
	};
}

// ---- ensemble windows ----------------------------------------------------

export function percentile(sorted: number[], p: number): number {
	if (!sorted.length) return 0;
	const idx = (sorted.length - 1) * p;
	const lo = Math.floor(idx);
	const hi = Math.ceil(idx);
	return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function pct(values: number[]) {
	const s = [...values].sort((a, b) => a - b);
	return {
		p10: round1(percentile(s, 0.1)),
		p50: round1(percentile(s, 0.5)),
		p90: round1(percentile(s, 0.9))
	};
}

/**
 * Collapse ensemble members into percentile windows (inches, 7:1 basis).
 * hourly: member arrays of snowfall cm starting at `start`.
 * daily: member arrays of daily snowfall_sum cm keyed by `dates`.
 */
export function ensembleWindows(input: {
	start: string;
	hourlyMembers: (number | null)[][];
	dates: string[];
	dailyMembers: (number | null)[][];
	nowHour: string;
	model: string;
	fetchedAt?: string;
}): EnsembleBlob {
	const { start, hourlyMembers, dates, dailyMembers, nowHour } = input;
	const windows: EnsembleBlob['windows'] = {};
	const hourlyLen = hourlyMembers[0]?.length ?? 0;
	const lastHourly = addHours(start, hourlyLen);

	const sumMember = (m: (number | null)[], from: string, to: string) => {
		const a = hoursBetween(start, from);
		const b = hoursBetween(start, to);
		let s = 0;
		for (let i = Math.max(0, a); i < Math.min(m.length, b); i++) s += m[i] ?? 0;
		return cmToIn(s);
	};
	const hourlyWindow = (id: string) => {
		const [from, to] = windowBounds(id, nowHour);
		if (from < start || to > lastHourly) return;
		const vals = hourlyMembers.map((m) => sumMember(m, from, to));
		windows[id] = pct(vals);
	};

	for (const id of ['h24', 'h48', 'h72']) hourlyWindow(id);
	const today = nowHour.slice(0, 10);
	for (let i = 0; i < 4; i++) {
		const date = addDays(today, i);
		hourlyWindow(`on:${date}`);
		hourlyWindow(`day:${date}`);
		hourlyWindow(`d:${date}`);
	}
	dates.forEach((date, di) => {
		if (date < today || windows[`d:${date}`]) return;
		const vals = dailyMembers.map((m) => cmToIn(m[di] ?? 0));
		windows[`d:${date}`] = pct(vals);
	});

	return {
		v: 1,
		fetchedAt: input.fetchedAt ?? new Date().toISOString(),
		model: input.model,
		members: hourlyMembers.length || dailyMembers.length,
		windows,
		start
	};
}

/** Format inches the way the cards do: whole inches, or a decimal under 1. */
export function fmtIn(x: number | null | undefined, unit = '″'): string {
	if (x === null || x === undefined) return '–';
	if (x > 0 && x < 0.95) return `${x.toFixed(1).replace(/^0/, '')}${unit}`;
	return `${Math.round(x)}${unit}`;
}

export function fmtRange(r: { lo: number | null; hi: number | null }, unit = ' in'): string {
	if (r.lo === null || r.hi === null) return '';
	return `${Math.round(r.lo)}–${Math.round(r.hi)}${unit}`;
}
