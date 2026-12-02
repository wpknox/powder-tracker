// Scoring v2: the "Ski day" rating. The powder score (recommend.ts) asks "is there fresh snow worth
// the drive?" and often says Skip. A weekend skier is going anyway and wants "where's best?", so Ski
// day adds what the powder score leaves out and always ranks every resort:
//   - snow from the 1–3 days before, still soft (so Sat's snow helps Sunday),
//   - the last week of snow and base depth from SNOTEL (thin early-season cover is a penalty, never
//     a hard no: the owner's call), and how the base compares with the other resorts,
//   - and it keeps the drive and crowd costs even on days with no new snow.
// SNOTEL sits near, not at, the resorts, so depth is used to compare resorts, not as the resort's base.
import type { DaySummary } from './types';
import type { DayScore, ScorePart } from './recommend';
import { round1 } from './snow';
import { addDays, dayName } from './time';

export interface ResortConditions {
	/** SNOTEL snow depth now, inches. */
	depthIn: number | null;
	/** SNOTEL new snow over the last 7 days, inches. */
	recent7: number | null;
	/** Measured new snow per past date (SNOTEL daily), for carryover from days already gone. */
	measured: Record<string, number>;
}

export interface SkiDay {
	/** 0–100, never flat zero: a day with no new snow still ranks by base, drive and crowds. */
	score: number;
	/** The parts summed, in inches of "good snow". */
	inches: number;
	parts: ScorePart[];
	/** Early-season thin cover at the SNOTEL station. */
	thin: boolean;
}

/** How much of the snow from 1, 2 and 3 days before is still good skiing. */
export const CARRY = [0.5, 0.25, 0.1];
/** Below this SNOTEL depth, cover is thin: rocks, closed terrain. */
export const THIN_IN = 24;

/** Snow that fell on `date`: the forecast for today on, SNOTEL for days already gone. */
function snowOn(date: string, today: string, days: DaySummary[], measured: Record<string, number>): number | null {
	if (date >= today) {
		const d = days.find((x) => x.date === date);
		return d ? d.overnight + d.day : null;
	}
	return measured[date] ?? null;
}

/** Recent snow still soft on `date`, weighted by how long ago it fell. */
export function carryover(date: string, today: string, days: DaySummary[], measured: Record<string, number>): number {
	let total = 0;
	CARRY.forEach((w, i) => {
		total += w * (snowOn(addDays(date, -(i + 1)), today, days, measured) ?? 0);
	});
	return round1(total);
}

const median = (xs: number[]): number | null => {
	if (!xs.length) return null;
	const s = [...xs].sort((a, b) => a - b);
	const m = Math.floor(s.length / 2);
	return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Median SNOTEL depth across resorts, the yardstick for "deeper base than most". */
export const medianDepth = (conds: (ResortConditions | undefined | null)[]) =>
	median(conds.map((c) => c?.depthIn).filter((d): d is number => d !== null && d !== undefined));

/** Logistic: 2″ of good snow ≈ 50, 8″ ≈ 88, nothing and a long drive ≈ 15. */
export const skiScore = (inches: number) => Math.round(100 / (1 + Math.exp(-(inches - 2) / 3)));

function baseParts(c: ResortConditions, med: number | null, parts: ScorePart[]): boolean {
	if (c.recent7 !== null && c.recent7 >= 1) {
		parts.push({ label: `Last 7 days: ${Math.round(c.recent7)}″ (SNOTEL)`, inches: round1(Math.min(3, c.recent7 * 0.15)) });
	}
	if (c.depthIn === null) return false;
	let thin = false;
	if (c.depthIn < THIN_IN) {
		thin = true;
		parts.push({ label: `Thin cover (${Math.round(c.depthIn)}″ at SNOTEL)`, inches: round1(-Math.min(8, (THIN_IN - c.depthIn) / 3)) });
	}
	if (med !== null) {
		const rel = Math.max(-2, Math.min(2, (c.depthIn - med) / 12));
		if (Math.abs(rel) >= 0.3) parts.push({ label: rel > 0 ? 'Deeper base than most' : 'Shallower base than most', inches: round1(rel) });
	}
	return thin;
}

/**
 * Ski day for one resort and date, built on its powder score. The powder parts are summed
 * unclipped, so drive and crowd costs still count on a day with no new snow.
 */
export function skiDay(
	powder: DayScore,
	ctx: { today: string; days: DaySummary[]; cond: ResortConditions | null | undefined; medianDepth: number | null }
): SkiDay {
	const parts: ScorePart[] = [...powder.parts];
	const carry = carryover(powder.date, ctx.today, ctx.days, ctx.cond?.measured ?? {});
	if (carry >= 0.1) {
		const prev = dayName(addDays(powder.date, -1)).slice(0, 3);
		parts.push({ label: `Recent snow, still soft (to ${prev})`, inches: carry });
	}
	const thin = ctx.cond ? baseParts(ctx.cond, ctx.medianDepth, parts) : false;
	const inches = round1(parts.reduce((s, p) => s + p.inches, 0));
	return { score: skiScore(inches), inches, parts, thin };
}
