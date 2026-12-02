import { describe, expect, it } from 'vitest';
import { carryover, medianDepth, skiScore, type ResortConditions } from './skiday';
import { bestPerResort, makePick } from './recommend';
import { addDays } from './time';
import { daytimeSky, isBluebird, passGustByDate, snowLine, windLevel, windTag } from './mountain';
import type { DaySummary, Summary } from './types';

const day = (date: string, overnight: number, dayIn = 0): DaySummary => ({
	date,
	snow: overnight + dayIn,
	lo: overnight + dayIn,
	hi: overnight + dayIn,
	overnight,
	onLo: overnight,
	onHi: overnight,
	day: dayIn,
	dayLo: dayIn,
	dayHi: dayIn,
	hiF: 25,
	loF: 10,
	snowTempF: 22,
	gustMph: 20,
	fzlFt: 8000,
	rainRisk: false,
	src: 'ecmwf',
	lowConfidence: false
});

const summary = (days: DaySummary[]): Summary => ({
	v: 1,
	builtAt: '',
	fetchedAt: '',
	ensembleAt: null,
	tz: 'America/Denver',
	nowHour: `${days[0].date}T07:00`,
	days,
	chairs: [],
	next24: { mid: 0, lo: 0, hi: 0 },
	next48: { mid: 0, lo: 0, hi: 0 },
	next72: { mid: 0, lo: 0, hi: 0 },
	models72: {},
	snowingNow: false
});

const cond = (depthIn: number | null, recent7: number | null = null, measured: Record<string, number> = {}): ResortConditions => ({
	depthIn,
	recent7,
	measured
});

const settings = { inchesPerDriveHour: 2, arriveBy: '08:30' };
// Wed Jan 13 2027; the weekend is Sat 16 – Sun 17.
const WED = '2027-01-13';
const week = (snow: Record<string, [number, number?]>) =>
	Array.from({ length: 7 }, (_, i) => {
		const d = addDays(WED, i);
		const [o, dd] = snow[d] ?? [0, 0];
		return day(d, o, dd ?? 0);
	});

describe('carryover', () => {
	it('weights the last three days, from the forecast or SNOTEL', () => {
		const days = week({ '2027-01-15': [4, 6] }); // Fri: 10″
		expect(carryover('2027-01-16', WED, days, {})).toBe(5); // Sat gets half of Fri
		expect(carryover('2027-01-17', WED, days, {})).toBe(2.5); // Sun a quarter
		// Days already gone come from SNOTEL.
		expect(carryover(WED, WED, days, { '2027-01-12': 8, '2027-01-10': 10 })).toBe(5);
	});
	it('scores on a curve that never flattens to zero', () => {
		expect(skiScore(2)).toBe(50);
		expect(skiScore(-6)).toBeGreaterThan(0);
		expect(skiScore(12)).toBeGreaterThan(skiScore(8));
		expect(medianDepth([cond(10), cond(30), cond(null), undefined, cond(50)])).toBe(30);
	});
});

describe('Ski day in weekend mode', () => {
	const vail = { id: 'vail', name: 'Vail', drive_min: 120, crowd: 0.4, acres: 5300 };
	const loveland = { id: 'loveland', name: 'Loveland', drive_min: 60, crowd: 0.9, acres: 1800 };

	it("ranks the owner's example: Vail with 12″ Fri–Sat beats a dry close resort", () => {
		const summaries = {
			vail: summary(week({ '2027-01-15': [2, 4], '2027-01-16': [6] })),
			loveland: summary(week({}))
		};
		const best = bestPerResort([vail, loveland], summaries, settings, `${WED}T07:00`, 'weekend', {
			conds: { vail: cond(40), loveland: cond(40) }
		});
		expect(best.vail?.ski?.score).toBeGreaterThan(best.loveland?.ski?.score ?? 100);
		const pick = makePick(best, [vail, loveland], WED, 'weekend');
		expect(pick?.best.resortId).toBe('vail');
		expect(pick?.window).toBe('weekend');
	});

	it('always names a best bet on a dry weekend, by base, drive and crowds', () => {
		const summaries = { vail: summary(week({})), loveland: summary(week({})) };
		const best = bestPerResort([vail, loveland], summaries, settings, `${WED}T07:00`, 'weekend', {
			conds: { vail: cond(30), loveland: cond(30) }
		});
		const pick = makePick(best, [vail, loveland], WED, 'weekend');
		expect(pick?.best.resortId).toBe('loveland'); // same base, shorter drive
		expect(pick?.headline).toMatch(/Loveland is your best bet/);
	});

	it('thin cover is a penalty, not a veto', () => {
		const summaries = {
			vail: summary(week({ '2027-01-16': [14] })), // big storm on a thin base
			loveland: summary(week({}))
		};
		const best = bestPerResort([vail, loveland], summaries, settings, `${WED}T07:00`, 'weekend', {
			conds: { vail: cond(12), loveland: cond(36) }
		});
		const v = best.vail?.ski;
		expect(v?.thin).toBe(true);
		expect(v?.parts.some((p) => p.label.startsWith('Thin cover') && p.inches < 0)).toBe(true);
		expect(makePick(best, [vail, loveland], WED, 'weekend')?.best.resortId).toBe('vail');
	});

	it('leaves the next-3-days pick on powder alone', () => {
		const summaries = { vail: summary(week({ '2027-01-14': [5] })), loveland: summary(week({ '2027-01-14': [5] })) };
		const best = bestPerResort([vail, loveland], summaries, settings, `${WED}T07:00`, 'soon', {
			conds: { vail: cond(80), loveland: cond(10) }
		});
		// Deep base at Vail doesn't change the powder ranking: same snow, shorter drive wins.
		expect(makePick(best, [vail, loveland], WED, 'soon')?.best.resortId).toBe('loveland');
	});
});

describe('mountain reads', () => {
	it('rates wind for lift holds', () => {
		expect(windLevel(null)).toBeNull();
		expect(windLevel(20)).toBe('calm');
		expect(windLevel(42)).toBe('windy');
		expect(windTag(60)).toMatch(/holds/);
		expect(windTag(30)).toBeNull();
	});
	it('places the snow line on the mountain', () => {
		expect(snowLine({ fzlFt: 9000, snow: 4 }, 9600, 12500)).toBe('Snow to the base');
		expect(snowLine({ fzlFt: 10_540, snow: 4 }, 9600, 12500)).toBe('Rain or mix below 10,500 ft');
		expect(snowLine({ fzlFt: 13_000, snow: 2 }, 9600, 12500)).toMatch(/summit/);
		expect(snowLine({ fzlFt: 9000, snow: 0 }, 9600, 12500)).toBeNull();
	});
});

describe('bluebird', () => {
	it('averages sky cover over the ski day only', () => {
		const hours = Array.from({ length: 24 }, (_, h) => ({ t: `2027-01-17T${String(h).padStart(2, '0')}:00`, pct: h < 9 ? 100 : 10 }));
		expect(daytimeSky(hours)).toEqual({ '2027-01-17': 10 });
	});
	it('needs fresh snow and a clear sky', () => {
		expect(isBluebird(10, 6)).toBe(true);
		expect(isBluebird(60, 6)).toBe(false);
		expect(isBluebird(10, 1)).toBe(false);
		expect(isBluebird(undefined, 8)).toBe(false);
	});
});

describe('passGustByDate', () => {
	it('splits morning and afternoon peaks', () => {
		const times = ['2027-01-16T04:00', '2027-01-16T07:00', '2027-01-16T09:00', '2027-01-16T15:00', '2027-01-16T21:00'];
		expect(passGustByDate(times, [90, 40, 55, 30, 99])).toEqual({ '2027-01-16': { am: 55, pm: 30 } });
	});
});
