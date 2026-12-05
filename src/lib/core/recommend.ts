// "Where to go": powder per person, not raw inches. v1 = rules you can read.
// Every pick explains itself, and every score shows its parts.
import { accessPart, blackoutNote, type Access } from './passes';
import type { DaySummary, Range, Resort, Settings, Summary } from './types';
import { dayName, dayType, fmtDrive, relDay, weekendDates, weekendDays, type DayType } from './time';

export { weekendDates };
import { round1 } from './snow';
import { fmtClock, planDrive, planHome, planNow, type DrivePlan, type HomePlan, type NowPlan, type PassGust } from './drive';
import { kindLabel, type RoadEvent } from './roads';
import { medianDepth, skiDay, type ResortConditions, type SkiDay } from './skiday';

export interface ScorePart {
	label: string;
	inches: number; // signed contribution, inches of "effective powder"
}

export interface DayScore {
	resortId: string;
	resortName: string;
	date: string;
	/** Raw headline snow for first chair (overnight + day). */
	rawIn: number;
	overnight: number;
	/** Effective inches after low-end, quality, crowds and drive. */
	effective: number;
	score: number; // 0–100
	parts: ScorePart[];
	crowdPct: number; // how much of the snow the crowd eats, 0–1
	dayType: DayType;
	/** When to leave to arrive by the owner's time, with predicted traffic. */
	drive: DrivePlan;
	/** Today, once that leave time has passed: leave now and get there at `arrive`. */
	goNow?: NowPlan;
	/** The drive home leaving at the owner's usual time (shown, not scored). */
	home?: HomePlan;
	/** "Holiday: check your Epic pass…" when a limited pass may not cover this date. */
	passNote?: string;
	/** Clear sky after fresh snow (set by the page loader from NWS sky cover). */
	bluebird?: boolean;
	/** Strongest gust in ski hours, for the wind-hold tag. */
	gustMph: number | null;
	/** Scoring v2: powder + recent snow + base − crowds − drive, ranked across resorts. */
	ski?: SkiDay;
}

/** What ranks a day in each window: powder for the next 3 days, Ski day for the weekend. */
export const rankValue = (s: DayScore, window: PickWindow) => (window === 'weekend' ? (s.ski?.inches ?? s.effective) : s.effective);

export type Tier = 'go' | 'good' | 'skip';

export const TIER_LABEL: Record<Tier, string> = { go: 'Go', good: 'Worth it', skip: 'Skip' };

export function tierFor(score: number): Tier {
	if (score >= 50) return 'go';
	if (score >= 25) return 'good';
	return 'skip';
}

const DAY_FACTOR: Record<DayType, number> = { holiday: 1, weekend: 1, shoulder: 0.6, midweek: 0.3 };

/** Diminishing returns: 2″→6″ matters more than 10″→14″. */
export const scoreFromInches = (p: number) => Math.round(100 * (1 - Math.exp(-Math.max(0, p) / 6)));

/** Quality multiplier for the snow (cold and light, wind, rain), adding each effect to `parts`. */
function snowQuality(day: DaySummary, base: number, parts: ScorePart[]): number {
	let quality = 1;
	if (day.snowTempF !== null && day.snowTempF < 20 && base >= 1) {
		quality *= 1.1;
		parts.push({ label: `Cold, light snow (${day.snowTempF}°F)`, inches: round1(base * 0.1) });
	}
	if (day.gustMph !== null && day.gustMph >= 45) {
		const f = day.gustMph >= 60 ? 0.65 : 0.85;
		parts.push({ label: `Wind gusts ${day.gustMph} mph`, inches: round1(-base * quality * (1 - f)) });
		quality *= f;
	}
	if (day.rainRisk) {
		parts.push({ label: 'Rain risk at the base', inches: round1(-base * quality * 0.4) });
		quality *= 0.6;
	}
	return quality;
}

export function scoreDay(
	resort: Pick<Resort, 'id' | 'name' | 'drive_min' | 'crowd' | 'acres'> & Partial<Pick<Resort, 'route'>>,
	day: DaySummary,
	settings: Pick<Settings, 'inchesPerDriveHour' | 'arriveBy'> & Partial<Pick<Settings, 'leaveResortAt'>>,
	/** Live road events; only pass them when `day` is today. */
	live?: RoadEvent[],
	/** Lift-ticket or pass-day cost for this resort (passes.ts), if any. */
	pass?: ScorePart | null,
	/** Kenosha Pass gusts for this date. */
	passGust?: PassGust
): DayScore {
	const parts: ScorePart[] = [];
	// 1. Snow value — leans on the low end of the range so an optimistic model
	// can't oversell a day: halfway between the low end and the headline.
	const conservative = (mid: number, lo: number | null) => (lo === null ? mid * 0.7 : (Math.min(lo, mid) + mid) / 2);
	const onLo = conservative(day.overnight, day.onLo);
	const dayLo = conservative(day.day, day.dayLo);
	parts.push({ label: 'Overnight (conservative)', inches: round1(onLo) });
	if (dayLo >= 0.1) parts.push({ label: 'Daytime refill (half credit)', inches: round1(dayLo * 0.5) });
	const base = onLo + dayLo * 0.5;

	const snow = base * snowQuality(day, base, parts);

	// 2. Crowd discount — closest resorts on weekends with a big storm get tracked out.
	const dt = dayType(day.date);
	const stormDraw = Math.min(1, snow / 8);
	const sizeFactor = Math.min(1, Math.max(0.4, 1.25 - resort.acres / 4000));
	const crowdPct = 0.6 * resort.crowd * DAY_FACTOR[dt] * stormDraw * sizeFactor;
	if (crowdPct >= 0.02) {
		const why = dt === 'midweek' || dt === 'holiday' ? dt : dayName(day.date);
		parts.push({ label: `Crowds (${why}${resort.crowd >= 0.75 ? ', close to Denver' : ''})`, inches: round1(-snow * crowdPct) });
	}
	const afterCrowd = snow * (1 - crowdPct);

	// 3. Drive cost, using the predicted drive for this day (traffic + snow on the road). First hour is free.
	const drive = planDrive(resort, resort.drive_min, { date: day.date, overnightIn: day.overnight, live, passGust }, settings.arriveBy);
	const driveH = drive.minutes / 60;
	const drivePenalty = Math.max(0, driveH - 1) * settings.inchesPerDriveHour;
	const worst = drive.live?.issues[0]?.event;
	const liveNote = worst ? `, ${kindLabel(worst.kind).toLowerCase()} on ${worst.route}` : '';
	const slow = drive.minutes - resort.drive_min >= 10 ? ` (usually ${fmtDrive(resort.drive_min)}${liveNote})` : '';
	if (drivePenalty >= 0.1) parts.push({ label: `Drive ${fmtDrive(drive.minutes)}${slow}`, inches: round1(-drivePenalty) });

	if (pass) parts.push(pass);
	const effective = Math.max(0, afterCrowd - drivePenalty + (pass?.inches ?? 0));
	return {
		resortId: resort.id,
		resortName: resort.name,
		date: day.date,
		rawIn: round1(day.overnight + day.day),
		overnight: day.overnight,
		effective: round1(effective),
		score: scoreFromInches(effective),
		parts,
		crowdPct,
		dayType: dt,
		drive,
		gustMph: day.gustMph,
		home: settings.leaveResortAt
			? planHome(resort, resort.drive_min, { date: day.date, overnightIn: day.overnight, live, passGust }, settings.leaveResortAt)
			: undefined
	};
}

export interface PowderPick {
	best: DayScore;
	runnerUp: DayScore | null;
	/** Resort with the most raw snow, if it isn't the pick: "Why not X?" */
	whyNot: { score: DayScore; reason: string } | null;
	headline: string;
	chips: string[];
	/** "Leave earlier and save 40 min" or "Take 285", when either applies. */
	driveTip: string | null;
	/** The drive home, when it's worth a mention (weekends, holidays, or a better time to leave). */
	homeTip: string | null;
	/** Pass blackout warning for the picked day, if any. */
	passNote: string | null;
	/** Which window it was picked for: the weekend pick ranks by Ski day. */
	window: PickWindow;
}

/** One line of drive advice for a plan, or null when there's nothing to add. */
export function driveTip(d: DrivePlan): string | null {
	const tips: string[] = [];
	if (d.route === 'US-285' && d.alt) {
		tips.push(
			d.alt.minutes > d.minutes
				? `Take 285: ${fmtDrive(d.minutes)} vs ${fmtDrive(d.alt.minutes)} on I-70.`
				: `Take 285: about the same time as I-70 (${fmtDrive(d.alt.minutes)}), and it keeps moving.`
		);
	}
	if (d.early) tips.push(`Leave at ${fmtClock(d.early.leave)} and it's ${fmtDrive(d.early.minutes)} in the car instead of ${fmtDrive(d.minutes)}.`);
	if (d.gust) tips.push(`Kenosha Pass gusts to ${d.gust} mph: expect blowing snow.`);
	return tips.join(' ') || null;
}

/** "Home by 6:05 pm (2 h 35 m). Wait till 6:15 pm and it's 1 h 50 m." */
export function homeTip(h: HomePlan | undefined): string | null {
	if (!h) return null;
	let tip = `Leaving at ${fmtClock(h.leave)}: home by ${fmtClock(h.arrive)} (${fmtDrive(h.minutes)}).`;
	if (h.better) {
		const when = h.better.leave > h.leave ? `Wait till ${fmtClock(h.better.leave)} (après?)` : `Leave by ${fmtClock(h.better.leave)}`;
		tip += ` ${when} and it's ${fmtDrive(h.better.minutes)}.`;
	}
	if (h.live?.closed) tip += ' A road on the way home is closed right now.';
	if (h.gust) tip += ` Kenosha gusts to ${h.gust} mph that afternoon.`;
	return tip;
}

/** Days worth considering: today until ~10 am, then the next two days. */
export function candidateDates(nowHour: string, days: DaySummary[]): string[] {
	const today = nowHour.slice(0, 10);
	const hour = Number(nowHour.slice(11, 13));
	return days
		.map((d) => d.date)
		.filter((d, i) => (d === today ? hour < 10 : true) && i < 4)
		.slice(0, 3);
}

/** Which days a pick looks at: the next three, or the coming weekend. */
export type PickWindow = 'soon' | 'weekend';

/**
 * Snow you'd ski over `dates`: each day's overnight (4 pm the day before to 6 am) plus its
 * daytime (6 am to 4 pm), so Sat + Sun runs Friday 4 pm to Sunday 4 pm. The range adds the
 * per-window ranges, which makes it a little wider than a true joint range.
 */
export function windowSnow(days: DaySummary[], dates: string[]): Range | null {
	const ds = days.filter((d) => dates.includes(d.date));
	if (!ds.length) return null;
	const sum = (f: (d: DaySummary) => number) => round1(ds.reduce((a, d) => a + f(d), 0));
	return {
		mid: sum((d) => d.overnight + d.day),
		lo: sum((d) => (d.onLo ?? d.overnight) + (d.dayLo ?? d.day)),
		hi: sum((d) => (d.onHi ?? d.overnight) + (d.dayHi ?? d.day))
	};
}

export const DATES_FOR: Record<PickWindow, (nowHour: string, days: DaySummary[]) => string[]> = {
	soon: candidateDates,
	weekend: weekendDates
};

type ScoredResort = Pick<Resort, 'id' | 'name' | 'drive_min' | 'crowd' | 'acres'> & Partial<Pick<Resort, 'route'>>;
type ScoreSettings = Pick<Settings, 'inchesPerDriveHour' | 'arriveBy'> & Partial<Pick<Settings, 'leaveResortAt'>>;
export interface ScoreExtra {
	live?: RoadEvent[];
	conds?: Record<string, ResortConditions>;
	/** Pass access per resort (passes.ts accessFor); missing = no pass cost. */
	access?: Record<string, Access | null>;
	ticketIn?: number;
	groupName?: (id: number) => string;
	/** Kenosha Pass gusts by date. */
	wind?: Record<string, PassGust>;
	/** Minutes after midnight now: today, past its leave time, gets a "leave now" plan. */
	nowMin?: number;
}

/** Each resort's days in `datesFor(days)`, scored (powder, then Ski day). No forecast: no scores. */
export function scoreDays(
	resorts: ScoredResort[],
	summaries: Record<string, Summary | null>,
	settings: ScoreSettings,
	nowHour: string,
	datesFor: (days: DaySummary[]) => string[],
	extra: ScoreExtra = {}
): Record<string, DayScore[]> {
	const out: Record<string, DayScore[]> = {};
	const today = nowHour.slice(0, 10);
	const { live, conds = {}, access = {}, ticketIn = 4, groupName = String, wind = {}, nowMin } = extra;
	const med = medianDepth(Object.values(conds));
	for (const r of resorts) {
		const s = summaries[r.id];
		if (!s) continue;
		const dates = datesFor(s.days);
		const pass = accessPart(access[r.id], ticketIn, groupName);
		out[r.id] = s.days
			.filter((d) => dates.includes(d.date))
			.map((d) => {
				const dayLive = d.date === today ? live : undefined;
				const sc = scoreDay(r, d, settings, dayLive, pass, wind[d.date]);
				sc.ski = skiDay(sc, { today, days: s.days, cond: conds[r.id], medianDepth: med });
				sc.passNote = blackoutNote(access[r.id], d.date, groupName) ?? undefined;
				if (d.date === today && nowMin !== undefined && nowMin > sc.drive.leave) {
					sc.goNow = planNow(r, r.drive_min, { date: d.date, overnightIn: d.overnight, live: dayLive, passGust: wind[d.date] }, nowMin);
				}
				return sc;
			});
	}
	return out;
}

/** The best of a resort's scored days for a window, or null. */
const topDay = (scores: DayScore[] | undefined, window: PickWindow): DayScore | null =>
	scores?.toSorted((a, b) => rankValue(b, window) - rankValue(a, window) || b.rawIn - a.rawIn)[0] ?? null;

export function bestPerResort(
	resorts: ScoredResort[],
	summaries: Record<string, Summary | null>,
	settings: ScoreSettings,
	nowHour: string,
	window: PickWindow = 'soon',
	extra: ScoreExtra = {}
): Record<string, DayScore | null> {
	const scores = scoreDays(resorts, summaries, settings, nowHour, (days) => DATES_FOR[window](nowHour, days), extra);
	return Object.fromEntries(resorts.map((r) => [r.id, topDay(scores[r.id], window)]));
}

/**
 * The weekend pick over both days (`weekendDates`), and the pick for each weekend day on its own
 * (`weekendDays`, which keeps a Saturday until noon). Each day is scored once for both.
 */
export function weekendPicks(
	resorts: ScoredResort[],
	summaries: Record<string, Summary | null>,
	settings: ScoreSettings,
	nowHour: string,
	extra: ScoreExtra = {}
): { both: Record<string, DayScore | null>; byDay: Record<string, Record<string, DayScore | null>> } {
	const scores = scoreDays(resorts, summaries, settings, nowHour, (days) => weekendDays(nowHour, days), extra);
	const both: Record<string, DayScore | null> = {};
	const byDay: Record<string, Record<string, DayScore | null>> = {};
	for (const r of resorts) {
		const s = summaries[r.id];
		const own = scores[r.id] ?? [];
		const pair = s ? weekendDates(nowHour, s.days) : [];
		both[r.id] = topDay(own.filter((x) => pair.includes(x.date)), 'weekend');
		for (const x of own) {
			byDay[x.date] ??= {};
			byDay[x.date][r.id] = x;
		}
	}
	// Every resort appears under every day, null where it has no forecast for it.
	for (const day of Object.values(byDay)) for (const r of resorts) day[r.id] ??= null;
	return { both, byDay };
}

function biggestPenalty(s: DayScore, window: PickWindow = 'soon'): ScorePart | null {
	const parts = window === 'weekend' && s.ski ? s.ski.parts : s.parts;
	const neg = parts.filter((p) => p.inches < 0).sort((a, b) => a.inches - b.inches);
	return neg[0] ?? null;
}

/** Why the resort with the most snow isn't the pick. */
/** "Thin cover (7″ at SNOTEL)" → "thin cover (7″ at SNOTEL)": lower-case the first letter only. */
const lcFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

function whyNotReason(mostSnow: DayScore, today: string, window: PickWindow): string {
	const pen = biggestPenalty(mostSnow, window);
	const more = `More snow (${Math.round(mostSnow.rawIn)}″)`;
	if (pen?.label.startsWith('Crowds')) {
		const when = mostSnow.dayType === 'midweek' ? 'busy' : relDay(mostSnow.date, today);
		return `${more}, but it's ${when} and close to Denver, so it'll be tracked out by 10 am.`;
	}
	if (pen?.label.startsWith('Drive')) return `${more}, but the ${lcFirst(pen.label)} costs more than the extra snow.`;
	if (pen) return `${more}, but ${lcFirst(pen.label)}.`;
	return `${more}, but less of it will be left by the time you get there.`;
}

function crowdChip(crowdPct: number): string {
	if (crowdPct < 0.12) return 'Lighter crowds';
	if (crowdPct < 0.3) return 'Some crowds';
	return 'Busy';
}

function headlineFor(top: DayScore, today: string, window: PickWindow): string {
	const when = relDay(top.date, today);
	// The weekend always has a best option: you're going anyway.
	if (window === 'weekend' && top.ski && top.score < 25) {
		return top.rawIn >= 1 ? `${when}: ${top.resortName}, the best of a quiet weekend.` : `${when}: ${top.resortName} is your best bet. No real new snow this weekend.`;
	}
	if (top.score >= 25) return top.goNow ? `${when}: ${top.resortName}, if you leave now.` : `${when}: ${top.resortName} first chair.`;
	if (top.rawIn >= 1) return `Small refresh at best. ${top.resortName} ${when === 'Today' ? 'today' : when} if you're itching.`;
	return window === 'weekend' ? 'No real snow for the weekend yet. Wax your skis.' : 'No real snow in the next three days. Wax your skis.';
}

export function makePick(
	best: Record<string, DayScore | null>,
	today: string,
	window: PickWindow = 'soon'
): PowderPick | null {
	const all = Object.values(best).filter((x): x is DayScore => !!x);
	if (!all.length) return null;
	const ranked = [...all].sort((a, b) => rankValue(b, window) - rankValue(a, window) || b.rawIn - a.rawIn);
	const top = ranked[0];
	const runnerUp = ranked[1] ?? null;
	const mostSnow = [...all].sort((a, b) => b.rawIn - a.rawIn)[0];
	const whyNot: PowderPick['whyNot'] =
		mostSnow.resortId !== top.resortId && mostSnow.rawIn >= top.rawIn + 1
			? { score: mostSnow, reason: whyNotReason(mostSnow, today, window) }
			: null;
	const chips: string[] = [];
	if (top.bluebird) chips.push('☀️ Bluebird');
	if (top.overnight >= 0.5) chips.push(`${Math.round(top.overnight)}″ overnight`);
	const go = top.goNow;
	const via = (go ?? top.drive).route === 'US-285' ? ' via 285' : '';
	if (go) chips.push(crowdChip(top.crowdPct), `Leave now, there ${fmtClock(go.arrive)}`, `${fmtDrive(go.minutes)} drive${via}`);
	else chips.push(crowdChip(top.crowdPct), `Leave ${fmtClock(top.drive.leave)}`, `${fmtDrive(top.drive.minutes)} drive${via}`);
	// Leave-earlier and route advice is for the planned departure; it no longer applies once you're going now.
	return { best: top, runnerUp, whyNot, headline: headlineFor(top, today, window), chips, driveTip: go ? null : driveTip(top.drive), homeTip: top.home && (top.home.better || top.dayType !== 'midweek') ? homeTip(top.home) : null, passNote: top.passNote ?? null, window };
}
