import { describe, expect, it } from 'vitest';
import { accessFor, accessPart, accessTag, blackoutNote, maybeBlackout, seasonStart } from './passes';
import { bestPerResort, makePick } from './recommend';
import type { DaySummary, Summary } from './types';

const IKON = 1;
const EPIC = 2;
const rules = [
	{ group: IKON, days: null },
	{ group: EPIC, days: 3 }
];
const names = (id: number) => (id === IKON ? 'Ikon' : 'Epic');

describe('accessFor', () => {
	it('does nothing until passes are set up', () => {
		expect(accessFor([EPIC], [], {})).toBeNull();
	});
	it('unlimited pass, limited days, then a ticket', () => {
		expect(accessFor([IKON], rules, {})).toEqual({ kind: 'pass' });
		expect(accessFor([EPIC], rules, { [EPIC]: 1 })).toEqual({ kind: 'limited', group: EPIC, days: 3, left: 2 });
		expect(accessFor([EPIC], rules, { [EPIC]: 3 })).toEqual({ kind: 'ticket', usedUp: true });
		expect(accessFor([], rules, {})).toEqual({ kind: 'ticket', usedUp: false });
		// On both: the unlimited pass wins.
		expect(accessFor([IKON, EPIC], rules, {})).toEqual({ kind: 'pass' });
	});
	it('labels and costs', () => {
		expect(accessPart({ kind: 'pass' }, 4, names)).toBeNull();
		expect(accessPart({ kind: 'limited', group: EPIC, days: 3, left: 2 }, 4, names)).toEqual({ label: 'Uses an Epic day (2 of 3 left)', inches: -1 });
		expect(accessPart({ kind: 'ticket', usedUp: false }, 4, names)?.inches).toBe(-4);
		expect(accessTag({ kind: 'limited', group: EPIC, days: 3, left: 1 }, names)).toBe('Epic · 1 left');
		expect(seasonStart('2027-01-15')).toBe('2026-08-01');
		expect(seasonStart('2026-12-02')).toBe('2026-08-01');
	});
});

const day = (date: string, overnight: number): DaySummary => ({
	date, snow: overnight, lo: overnight, hi: overnight, overnight, onLo: overnight, onHi: overnight,
	day: 0, dayLo: 0, dayHi: 0, hiF: 25, loF: 10, snowTempF: 22, gustMph: 20, fzlFt: 8000,
	rainRisk: false, src: 'ecmwf', lowConfidence: false
});
const summary = (o: number): Summary => ({
	v: 1, builtAt: '', fetchedAt: '', ensembleAt: null, tz: 'America/Denver', nowHour: '2027-01-14T07:00',
	days: [day('2027-01-14', o)], chairs: [], next24: { mid: 0, lo: 0, hi: 0 }, next48: { mid: 0, lo: 0, hi: 0 },
	next72: { mid: 0, lo: 0, hi: 0 }, models72: {}, snowingNow: false
});

describe('pass-aware pick', () => {
	const copper = { id: 'copper', name: 'Copper', drive_min: 100, crowd: 0.5, acres: 2500, groups: [IKON] };
	const breck = { id: 'breck', name: 'Breck', drive_min: 100, crowd: 0.5, acres: 2500, groups: [EPIC] };
	const settings = { inchesPerDriveHour: 2, arriveBy: '08:30' };
	it('a slightly bigger day off-pass loses to the pass; a much bigger one wins', () => {
		const run = (b: number, used: number) => {
			const best = bestPerResort([copper, breck], { copper: summary(8), breck: summary(b) }, settings, '2027-01-14T07:00', 'soon', {
				access: { copper: accessFor(copper.groups, rules, {}), breck: accessFor(breck.groups, rules, { [EPIC]: used }) },
				ticketIn: 4,
				groupName: names
			});
			return makePick(best, '2027-01-14', 'soon')?.best.resortId;
		};
		expect(run(10, 3)).toBe('copper'); // Epic days used up: +2″ isn't worth a ticket
		expect(run(18, 3)).toBe('breck'); // +10″ is
		expect(run(10, 0)).toBe('breck'); // an Epic day left: small cost only
	});
});

describe('maybeBlackout', () => {
	it('flags the usual holiday restrictions only', () => {
		expect(maybeBlackout('2026-12-27')).toBe(true);
		expect(maybeBlackout('2027-01-03')).toBe(true);
		expect(maybeBlackout('2027-01-09')).toBe(false);
		// MLK 2027 is Mon Jan 18: Sat 16, Sun 17, Mon 18.
		expect(['2027-01-15', '2027-01-16', '2027-01-17', '2027-01-18'].map(maybeBlackout)).toEqual([false, true, true, true]);
		// Presidents' Day 2027 is Mon Feb 15.
		expect(maybeBlackout('2027-02-13')).toBe(true);
		// Thanksgiving 2026 is Thu Nov 26: Thursday no, Friday yes.
		expect(maybeBlackout('2026-11-26')).toBe(false);
		expect(maybeBlackout('2026-11-27')).toBe(true);
		expect(maybeBlackout('2026-11-28')).toBe(true);
		expect(maybeBlackout('2026-11-29')).toBe(false);
		expect(maybeBlackout('2026-12-22')).toBe(false);
	});
	it('only notes it for a limited pass', () => {
		expect(blackoutNote({ kind: 'pass' }, '2026-12-27', names)).toBeNull();
		expect(blackoutNote({ kind: 'limited', group: EPIC, days: 3, left: 3 }, '2026-12-27', names)).toMatch(/check your Epic pass/);
	});
});
