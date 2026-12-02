import { describe, expect, it } from 'vitest';
import { closeBrace, corridorIssues, issuesOn, kindOf, liveDelay, liveEvents, milePoints, parseRoadFeed, roadAlerts, roadHistory, shortLine, type RoadEvent, type RoadSnapshot } from './roads';
import { planDrive, routeRoads, ROUTES } from './drive';

/** A feature shaped like COtrip's map-features output, with a big geometry blob. */
function feature(p: { id: string; route: string; title: string; desc: string; start?: number }, geometryFirst = false) {
	const props = JSON.stringify({
		id: p.id,
		route: p.route,
		title: p.title,
		tooltip: p.title,
		updated: 1_700_000_000_000,
		...(p.start ? { startTime: { time: p.start } } : {}),
		description: `<div data-test-desc-type='x'><p> ${p.desc} </p></div>`,
		representation: { nested: { deep: { '}': 'brace in a key' } } }
	});
	const geom = JSON.stringify({ type: 'LineString', coordinates: Array.from({ length: 50 }, (_, i) => [-105 - i / 100, 39.7]) });
	return geometryFirst
		? `{"type":"Feature","geometry":${geom},"properties":${props}}`
		: `{"type":"Feature","properties":${props},"geometry":${geom}}`;
}
const doc = (...f: string[]) => `{"features":[${f.join(',')}]}`;

const ev = (o: Partial<RoadEvent>): RoadEvent => ({
	id: 'x',
	feed: 'roadClosures',
	kind: 'closure',
	route: 'I-70',
	dir: 'W',
	title: 'I-70 westbound: Road closed.',
	where: '',
	mp: [244, 247],
	start: null,
	updated: 0,
	...o
});

describe('parseRoadFeed', () => {
	it('keeps only events on watched routes and skips the geometry', () => {
		const raw = doc(
			feature({ id: 'a', route: 'I-70', title: 'I-70 westbound: Passenger vehicle traction law.', desc: 'Between Exit 205: Silverthorne and Exit 259 (Morrison) from Mile Point 205 to Mile Point 259. "Quoted {braces}".' }),
			feature({ id: 'b', route: 'US 550', title: 'US 550 northbound: Passenger vehicle traction law.', desc: 'from Mile Point 64 to Mile Point 70.' }),
			feature({ id: 'c', route: 'US 285', title: 'US 285 southbound: Commercial motor vehicle chain law.', desc: 'from Mile Point 200 to Mile Point 207.' }, true)
		);
		const out = parseRoadFeed(raw, 'chainLaws');
		expect(out.map((e) => e.id)).toEqual(['a']); // b: other route; c: trucks only
		expect(out[0]).toMatchObject({ kind: 'traction', dir: 'W', mp: [205, 259], where: 'Between Exit 205: Silverthorne and Exit 259 (Morrison)' });
	});

	it('handles properties after the geometry', () => {
		const raw = doc(feature({ id: 'g', route: 'CO 9', title: 'CO 9: Snow packed.', desc: 'from Mile Point 70 to Mile Point 78.' }, true));
		expect(parseRoadFeed(raw, 'winterDriving')).toMatchObject([{ id: 'g', kind: 'condition', dir: 'both', mp: [70, 78] }]);
	});

	it('survives garbage', () => {
		expect(parseRoadFeed('not json', 'roadReports')).toEqual([]);
		expect(parseRoadFeed('{"features":[{"properties":{"route":"I-70"', 'roadReports')).toEqual([]);
	});
});

describe('helpers', () => {
	it('closeBrace respects strings and escapes', () => {
		const s = '{"a":"}\\"}","b":{"c":1}} tail';
		expect(s.slice(0, closeBrace(s, 0) + 1)).toBe('{"a":"}\\"}","b":{"c":1}}');
	});
	it('reads mile points either way round', () => {
		expect(milePoints('from Mile Point 247 to Mile Point 244.5')).toEqual([244.5, 247]);
		expect(milePoints('at Mile Point 12')).toEqual([12, 12]);
		expect(milePoints('nowhere')).toBeNull();
	});
	it('classifies events', () => {
		expect(kindOf('chainLaws', 'I-70 westbound: Passenger vehicle chain law.')).toBe('chain');
		expect(kindOf('roadClosures', 'I-70 eastbound: Road closed.')).toBe('closure');
		expect(kindOf('roadReports', 'I-70 westbound: Right lane closed.')).toBe('incident');
		expect(shortLine(ev({}))).toBe('I-70 WB · Closed · MP 244–247');
	});
	it('drops stale feeds and future roadwork', () => {
		const now = Date.parse('2026-12-05T14:00:00Z');
		const fresh: RoadSnapshot = { feed: 'roadClosures', fetchedAt: '2026-12-05T13:50:00Z', events: [ev({ id: 'now' }), ev({ id: 'later', start: now + 6 * 3600_000 })] };
		const old: RoadSnapshot = { feed: 'chainLaws', fetchedAt: '2026-12-05T09:00:00Z', events: [ev({ id: 'old' })] };
		expect(liveEvents([fresh, old, null], now).map((e) => e.id)).toEqual(['now']);
	});
});

describe('route matching', () => {
	const breckI70 = ROUTES.breck[0].roads;
	it('matches by route, mile points and direction', () => {
		const events = [
			ev({ id: 'floyd-wb' }),
			ev({ id: 'floyd-eb', dir: 'E' }),
			ev({ id: 'glenwood', mp: [110, 116] }), // west of Frisco: not on the way to Breck
			ev({ id: 'hoosier', route: 'CO 9', mp: [69, 78] }) // CO 9 south of Breck: not on the I-70 route
		];
		const got = issuesOn(breckI70, events);
		expect(got.map((i) => [i.event.id, i.outbound])).toEqual([
			['floyd-wb', true],
			['floyd-eb', false]
		]);
	});
	it('adds live delay only for the way up, capping road conditions', () => {
		const conds = [1, 2, 3, 4, 5].map((n) => ev({ id: `c${n}`, kind: 'condition', dir: 'both', mp: [200 + n, 201 + n] }));
		expect(liveDelay(breckI70, [ev({ id: 'f', kind: 'chain' }), ev({ id: 'h', dir: 'E' }), ...conds])).toMatchObject({ minutes: 25 + 15, closed: false });
	});
	it('a closed I-70 sends Breck over 285', () => {
		const sat = '2027-01-16';
		const normal = planDrive('breck', 110, { date: sat, overnightIn: 0 }, '08:30');
		const closed = planDrive('breck', 110, { date: sat, overnightIn: 0, live: [ev({ mp: [214, 216] })] }, '08:30');
		expect(closed.route).toBe('US-285');
		expect(closed.live).toBeNull(); // nothing on 285
		expect(closed.alt?.route).toBe('I-70');
		expect(normal.live).toBeNull();
	});
	it('groups issues across resorts', () => {
		const c = corridorIssues(['loveland', 'vail', 'eldora'], routeRoads, [ev({ id: 'tunnel', mp: [215, 216] }), ev({ id: 'vp', mp: [185, 190], kind: 'chain' })]);
		expect(c.map((x) => [x.event.id, x.resorts])).toEqual([
			['tunnel', ['loveland', 'vail']],
			['vp', ['vail']]
		]);
	});
});

describe('roadAlerts', () => {
	const base = {
		pinned: [
			{ id: 'vail', name: 'Vail' },
			{ id: 'breck', name: 'Breckenridge' }
		],
		routes: (id: string) => (ROUTES[id] ?? []).map((r) => r.roads),
		localHour: '2027-01-16T06:00',
		driveDay: true,
		sentKeys: new Set<string>()
	};
	it('pushes a closure once, naming every pinned resort it blocks', () => {
		const out = roadAlerts({ ...base, events: [ev({ id: 'tun', mp: [214, 216] })] });
		expect(out).toHaveLength(1);
		expect(out[0].key).toBe('road:tun');
		expect(out[0].body).toContain('Vail, Breckenridge');
		expect(roadAlerts({ ...base, events: [ev({ id: 'tun', mp: [214, 216] })], sentKeys: new Set(['road:tun']) })).toEqual([]);
	});
	it('skips chain law when another route to the resort is clear', () => {
		const out = roadAlerts({ ...base, pinned: [{ id: 'breck', name: 'Breck' }], events: [ev({ id: 'ch', kind: 'chain', mp: [214, 216] })] });
		expect(out).toEqual([]);
	});
	it('stays quiet off drive days and outside the morning', () => {
		const events = [ev({ id: 'tun', mp: [214, 216] })];
		expect(roadAlerts({ ...base, events, driveDay: false })).toEqual([]);
		expect(roadAlerts({ ...base, events, localHour: '2027-01-16T13:00' })).toEqual([]);
	});
});

describe('roadHistory', () => {
	it('sums hours and weekend starts per route and kind', () => {
		const rows = [
			// Sat Jan 16 2027, 10 am Denver = 17:00Z; 3 h
			{ id: 'a', kind: 'closure' as const, route: 'I-70', dir: 'E', first_seen: '2027-01-16T17:00:00Z', last_seen: '2027-01-16T20:00:00Z' },
			// Tue, seen once
			{ id: 'b', kind: 'closure' as const, route: 'I-70', dir: 'W', first_seen: '2027-01-19T17:00:00Z', last_seen: '2027-01-19T17:00:00Z' },
			{ id: 'c', kind: 'chain' as const, route: 'US 40', dir: 'both', first_seen: '2027-01-17T15:00:00Z', last_seen: '2027-01-17T16:00:00Z' }
		];
		expect(roadHistory(rows)).toEqual([
			{ route: 'I-70', kind: 'closure', count: 2, hours: 3.3, weekend: 1 },
			{ route: 'US 40', kind: 'chain', count: 1, hours: 1, weekend: 1 }
		]);
	});
});
