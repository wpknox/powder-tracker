import { describe, expect, it } from 'vitest';
import { windDelay, customRoutes, fmtClock, parseClock, planDrive, planHome, planNow, roadSnowDelay, routeKey, routesFor } from './drive';
import { driveTip } from './recommend';
import type { RoadEvent } from './roads';

const TUE = '2027-01-12';
const SAT = '2027-01-16';
const MLK = '2027-01-18';

describe('when to leave', () => {
	it('formats and parses clock times', () => {
		expect(fmtClock(6 * 60 + 5)).toBe('6:05 am');
		expect(fmtClock(12 * 60 + 30)).toBe('12:30 pm');
		expect(parseClock('09:30')).toBe(570);
		expect(parseClock('junk')).toBe(510); // falls back to 8:30
	});
	it('a quiet Tuesday is close to the normal drive', () => {
		const p = planDrive('abasin', 85, { date: TUE, overnightIn: 0 }, '09:30');
		expect(p.minutes).toBeLessThanOrEqual(90);
		expect(p.leave + p.minutes).toBeLessThanOrEqual(570);
		expect(p.early).toBeNull();
	});
	it('always arrives by the target', () => {
		for (const [id, base] of [['abasin', 85], ['winterpark', 95], ['breck', 110], ['vail', 120], ['custom-x', 140]] as const) {
			for (const date of [TUE, SAT, MLK]) {
				for (const snow of [0, 4, 12]) {
					const p = planDrive(id, base, { date, overnightIn: snow }, '09:30');
					expect(p.leave + p.minutes).toBeLessThanOrEqual(570);
					expect(p.leave + p.minutes).toBeGreaterThan(570 - 10);
				}
			}
		}
	});
	it('weekends, powder and holidays each make it worse', () => {
		const m = (date: string, snow: number) => planDrive('abasin', 85, { date, overnightIn: snow }, '09:30').minutes;
		expect(m(SAT, 0)).toBeGreaterThan(m(TUE, 0) + 15);
		expect(m(SAT, 8)).toBeGreaterThan(m(SAT, 0));
		expect(m(MLK, 8)).toBeGreaterThan(m(SAT, 8));
	});
	it('skipping the tunnel pays off on a busy Saturday', () => {
		const extra = (id: string, base: number) => planDrive(id, base, { date: SAT, overnightIn: 8 }, '09:30').minutes - base;
		expect(extra('eldora', 60)).toBeLessThan(extra('winterpark', 95));
		expect(extra('winterpark', 95)).toBeLessThan(extra('abasin', 85));
	});
	it('offers leaving earlier, but never more than an hour earlier', () => {
		const p = planDrive('abasin', 85, { date: SAT, overnightIn: 8 }, '09:30');
		expect(p.early).not.toBeNull();
		expect(p.leave - p.early!.leave).toBeLessThanOrEqual(60);
		expect(p.minutes - p.early!.minutes).toBeGreaterThanOrEqual(15);
		expect(driveTip(p)).toMatch(/^Leave at \d/);
	});
	it('takes 285 to Breck when I-70 is jammed, and I-70 on a quiet day', () => {
		expect(planDrive('breck', 110, { date: TUE, overnightIn: 0 }, '09:30').route).toBe('I-70');
		const sat = planDrive('breck', 110, { date: MLK, overnightIn: 8 }, '09:30');
		expect(sat.route).toBe('US-285');
		expect(sat.alt?.route).toBe('I-70');
		expect(driveTip(sat)).toMatch(/^Take 285/);
	});
	it('slows passes by overnight snow', () => {
		expect([0, 3, 7, 12].map(roadSnowDelay)).toEqual([0, 5, 12, 20]);
	});
});

describe('drive home', () => {
	const SUN = '2027-01-17';
	const SAT = '2027-01-16';
	const TUE = '2027-01-19';
	it('Sunday afternoon eastbound is the slow one', () => {
		const sun = planHome('breck', 110, { date: SUN, overnightIn: 0 }, '15:30');
		const sat = planHome('breck', 110, { date: SAT, overnightIn: 0 }, '15:30');
		const tue = planHome('breck', 110, { date: TUE, overnightIn: 0 }, '15:30');
		expect(sun.minutes).toBeGreaterThan(sat.minutes);
		expect(sat.minutes).toBeGreaterThan(tue.minutes);
		expect(tue.minutes).toBeLessThanOrEqual(120);
		expect(sun.arrive).toBe(15 * 60 + 30 + sun.minutes);
	});
	it('suggests waiting it out when that saves 20+ minutes', () => {
		const sun = planHome('vail', 150, { date: SUN, overnightIn: 0 }, '15:30');
		expect(sun.better).not.toBeNull();
		expect(sun.better!.minutes).toBeLessThanOrEqual(sun.minutes - 20);
		expect(planHome('vail', 150, { date: TUE, overnightIn: 0 }, '15:30').better).toBeNull();
	});
	it('Eldora skips I-70 and barely changes', () => {
		const p = planHome('eldora', 60, { date: SUN, overnightIn: 0 }, '15:30');
		expect(p.minutes).toBe(60);
	});
});

describe('custom resort routes', () => {
	it('validates the form choice', () => {
		expect(routeKey('i70', '116')).toBe('i70:116');
		expect(routeKey('i70', '')).toBeNull();
		expect(routeKey('i70', '400')).toBeNull();
		expect(routeKey('us285', 'x')).toBe('us285');
		expect(routeKey('nope', 1)).toBeNull();
	});
	it('builds chokes for how far out the exit is', () => {
		expect(customRoutes('i70:240')[0].chokes.map((c) => c.id)).toEqual(['floyd']);
		expect(customRoutes('i70:116')[0].chokes.map((c) => c.id)).toEqual(['floyd', 'tunnel', 'vailpass']);
		expect(customRoutes(null)).toEqual([]);
	});
	it('seeded resorts keep their own routes', () => {
		expect(routesFor({ id: 'breck', route: 'us285' })).toHaveLength(2);
		expect(routesFor({ id: 'sunlight', route: 'i70:116' })[0].roads[0]).toMatchObject({ route: 'I-70', from: 116 });
	});
	it('a far I-70 resort gets weekend traffic', () => {
		const SAT = '2027-01-16';
		const plain = planDrive('sunlight', 180, { date: SAT, overnightIn: 0 }, '08:30');
		const routed = planDrive({ id: 'sunlight', route: 'i70:116' }, 180, { date: SAT, overnightIn: 0 }, '08:30');
		expect(routed.minutes).toBeGreaterThan(plain.minutes);
	});
});

describe('Kenosha wind', () => {
	const SAT = '2027-01-16';
	it('slows only routes over Kenosha, and is noted', () => {
		const calm = planDrive('breck', 110, { date: SAT, overnightIn: 0 }, '08:30');
		const windy = planDrive('breck', 110, { date: SAT, overnightIn: 0, passGust: { am: 70, pm: null } }, '08:30');
		// I-70 is the pick either way here; its time doesn't change.
		expect(windy.route).toBe(calm.route);
		expect(windy.alt!.minutes - calm.alt!.minutes).toBeGreaterThanOrEqual(15);
		expect(planDrive('copper', 100, { date: SAT, overnightIn: 0, passGust: { am: 70, pm: 70 } }, '08:30').gust).toBeNull();
		expect(windDelay(40)).toBe(0);
		expect(windDelay(50)).toBe(5);
	});
	it('the drive home uses the afternoon gust', () => {
		const p = planHome('eldora', 60, { date: SAT, overnightIn: 0, passGust: { am: null, pm: 80 } }, '15:30');
		expect(p.gust).toBeNull();
	});
});

describe('leaving now', () => {
	const SAT = '2027-01-16';
	it('leaving late on a Saturday gets you there later, and later still in the peak', () => {
		const plan = planDrive('abasin', 85, { date: SAT, overnightIn: 0 }, '08:30');
		const now = planNow('abasin', 85, { date: SAT, overnightIn: 0 }, plan.leave);
		// Leaving at the planned time is the planned drive.
		expect(now.minutes).toBe(plan.minutes);
		expect(now.arrive).toBe(plan.leave + plan.minutes);
		const later = planNow('abasin', 85, { date: SAT, overnightIn: 0 }, 9 * 60);
		expect(later.leave).toBe(9 * 60);
		expect(later.arrive).toBeGreaterThan(9 * 60 + 85);
	});
	it('a closed road loses, like the planned drive', () => {
		// The Eisenhower Tunnel, westbound (I-70 mile 214–216).
		const closure: RoadEvent = { id: 'x', feed: 'roadClosures', kind: 'closure', route: 'I-70', dir: 'W', title: 'Road closed.', where: '', mp: [214, 216], start: null, updated: 0 };
		const open = planNow('breck', 110, { date: SAT, overnightIn: 0 }, 9 * 60);
		const shut = planNow('breck', 110, { date: SAT, overnightIn: 0, live: [closure] }, 9 * 60);
		expect(open.route).toBe('I-70');
		expect(shut.route).toBe('US-285');
	});
});
