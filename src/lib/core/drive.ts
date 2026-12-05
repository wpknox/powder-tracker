// When to leave: a rules model of ski-morning traffic, so each resort gets "leave by 6:55" for an
// arrive-by time, and the score uses the predicted drive instead of a fixed one.
// The delay numbers are estimates from CDOT's published weekend patterns (docs/research/drive-times.md),
// not measurements: Floyd Hill peaks on weekend mornings, the tunnel a little later, snow slows the passes.
import { dayType, dow, type DayType } from './time';
import { liveDelay, type RoadEvent, type RoadSeg, type RouteIssue } from './roads';

export type ChokeId = 'canyon' | 'floyd' | 'tunnel' | 'vailpass' | 'berthoud' | 'rabbitears' | 'kenosha' | 'hoosier';

interface RouteSpec {
	name: string;
	/** Extra free-flow minutes over the resort's normal drive (its usual route). */
	extra: number;
	/** Where along the free-flow drive (0–1) you reach each choke point. */
	chokes: { id: ChokeId; at: number }[];
	/** The roads it uses (COtrip route names and mile points), for live closures and chain law. */
	roads: RoadSeg[];
}

const I70 = 'I-70';
const VIA_285 = 'US-285';

// Mile points: I-70 exits are its mile points (C-470 259, Floyd Hill 244–248, Empire 232, tunnel 215,
// Silverthorne 205, Frisco 203, Copper 195, Vail Pass 181–195, Vail 176). US 40: Empire ~260,
// Berthoud Pass 236–249, Winter Park ~228, Rabbit Ears 142–157, Steamboat ~135. US 285: C-470 ~250,
// Kenosha 201–207, Fairplay 183. CO 9: Fairplay ~60, Hoosier 69–78, Breck ~85, Frisco ~97.
// US 6: Dillon ~94, Keystone ~100, A-Basin ~105, Loveland Pass 100–109. Approximate; see roads.ts.
const SEG = (route: string, from: number, to: number, out: RoadSeg['out']): RoadSeg => ({ route, from, to, out });
const I70_TO = (exit: number) => SEG(I70, exit, 260, 'W');
const VIA285_TO_FAIRPLAY = SEG('US 285', 183, 252, 'S');

/** Routes for the seeded resorts. Custom resorts get a plain drive with no choke points. */
export const ROUTES: Record<string, RouteSpec[]> = {
	eldora: [{ name: 'Boulder Canyon', extra: 0, chokes: [{ id: 'canyon', at: 0.6 }], roads: [SEG('CO 119', 20, 45, 'W')] }],
	winterpark: [
		{
			name: 'I-70 + Berthoud',
			extra: 0,
			chokes: [{ id: 'floyd', at: 0.3 }, { id: 'berthoud', at: 0.75 }],
			roads: [I70_TO(232), SEG('US 40', 226, 260, 'W')]
		}
	],
	loveland: [{ name: I70, extra: 0, chokes: [{ id: 'floyd', at: 0.4 }], roads: [I70_TO(216)] }],
	abasin: [{ name: I70, extra: 0, chokes: [{ id: 'floyd', at: 0.3 }, { id: 'tunnel', at: 0.75 }], roads: [I70_TO(205), SEG('US 6', 94, 106, 'E')] }],
	keystone: [
		{ name: I70, extra: 0, chokes: [{ id: 'floyd', at: 0.3 }, { id: 'tunnel', at: 0.7 }], roads: [I70_TO(205), SEG('US 6', 94, 101, 'E')] },
		{
			name: VIA_285,
			extra: 50,
			chokes: [{ id: 'kenosha', at: 0.4 }, { id: 'hoosier', at: 0.7 }],
			roads: [VIA285_TO_FAIRPLAY, SEG('CO 9', 60, 97, 'N'), SEG('US 6', 94, 101, 'E')]
		}
	],
	breck: [
		{ name: I70, extra: 0, chokes: [{ id: 'floyd', at: 0.3 }, { id: 'tunnel', at: 0.6 }], roads: [I70_TO(203), SEG('CO 9', 84, 97, 'S')] },
		{ name: VIA_285, extra: 35, chokes: [{ id: 'kenosha', at: 0.45 }, { id: 'hoosier', at: 0.8 }], roads: [VIA285_TO_FAIRPLAY, SEG('CO 9', 60, 86, 'N')] }
	],
	copper: [
		{ name: I70, extra: 0, chokes: [{ id: 'floyd', at: 0.3 }, { id: 'tunnel', at: 0.6 }], roads: [I70_TO(195)] },
		{
			name: VIA_285,
			extra: 45,
			chokes: [{ id: 'kenosha', at: 0.4 }, { id: 'hoosier', at: 0.7 }],
			roads: [VIA285_TO_FAIRPLAY, SEG('CO 9', 60, 97, 'N'), SEG('I-70', 195, 203, 'W')]
		}
	],
	vail: [
		{
			name: I70,
			extra: 0,
			chokes: [{ id: 'floyd', at: 0.2 }, { id: 'tunnel', at: 0.45 }, { id: 'vailpass', at: 0.8 }],
			roads: [I70_TO(176)]
		}
	],
	steamboat: [
		{
			name: I70,
			extra: 0,
			chokes: [{ id: 'floyd', at: 0.15 }, { id: 'tunnel', at: 0.35 }, { id: 'rabbitears', at: 0.85 }],
			roads: [I70_TO(232), SEG('US 40', 130, 260, 'W')]
		}
	]
};

// ---- Custom resorts ------------------------------------------------------
// A resort you add on Organize picks one of these, so it gets traffic, live roads and the drive
// home too. Keys: "i70:<exit>", "us40", "us285", "canyon".
export const ROUTE_CHOICES: { key: string; label: string }[] = [
	{ key: '', label: 'None' },
	{ key: 'i70', label: 'I-70' },
	{ key: 'us40', label: 'I-70 + Berthoud' },
	{ key: 'us285', label: 'US 285' },
	{ key: 'canyon', label: 'Boulder Canyon' }
];

/** Where along an I-70 drive to `exit` a mile point falls, leaving ~15% for the last roads off the highway. */
const alongI70 = (mp: number, exit: number) => Math.min(0.9, ((260 - mp) / (260 - exit)) * 0.85);

export function customRoutes(key: string | null | undefined): RouteSpec[] {
	if (!key) return [];
	if (key.startsWith('i70:')) {
		const exit = Math.min(259, Math.max(60, Number(key.slice(4)) || 0));
		if (!exit) return [];
		const chokes: RouteSpec['chokes'] = [{ id: 'floyd', at: alongI70(246, exit) }];
		if (exit < 214) chokes.push({ id: 'tunnel', at: alongI70(215, exit) });
		if (exit < 190) chokes.push({ id: 'vailpass', at: alongI70(188, exit) });
		return [{ name: I70, extra: 0, chokes, roads: [I70_TO(exit)] }];
	}
	if (key === 'us40') {
		return [{ name: 'I-70 + US 40', extra: 0, chokes: [{ id: 'floyd', at: 0.3 }, { id: 'berthoud', at: 0.6 }], roads: [I70_TO(232), SEG('US 40', 100, 260, 'W')] }];
	}
	if (key === 'us285') return [{ name: VIA_285, extra: 0, chokes: [{ id: 'kenosha', at: 0.4 }], roads: [SEG('US 285', 100, 252, 'S')] }];
	if (key === 'canyon') return [{ name: 'Boulder Canyon', extra: 0, chokes: [{ id: 'canyon', at: 0.6 }], roads: [SEG('CO 119', 20, 45, 'W')] }];
	return [];
}

/** The form's route kind + I-70 exit → a stored key, or null for "no traffic model". */
export function routeKey(kind: string, exit: unknown): string | null {
	if (kind === 'i70') {
		const n = Math.round(Number(exit));
		return Number.isFinite(n) && n >= 60 && n <= 259 ? `i70:${n}` : null;
	}
	return ['us40', 'us285', 'canyon'].includes(kind) ? kind : null;
}

/** A resort id, or a resort with its custom route choice. */
export type RouteRef = string | { id: string; route?: string | null };

/** The seeded routes for a resort, else its custom choice, else none. */
export function routesFor(ref: RouteRef): RouteSpec[] {
	if (typeof ref === 'string') return ROUTES[ref] ?? [];
	return ROUTES[ref.id] ?? customRoutes(ref.route);
}

/** Every road segment any route uses: what the roads banner watches. */
export const routeRoads = (ref: RouteRef): RoadSeg[] => routesFor(ref).flatMap((r) => r.roads);

/** Traffic delay (min) on a busy January weekend morning, by the hour you reach the choke point. */
const PEAK: Partial<Record<ChokeId, Record<number, number>>> = {
	floyd: { 5: 0, 6: 5, 7: 15, 8: 25, 9: 25, 10: 15, 11: 8, 12: 0 },
	tunnel: { 6: 0, 7: 5, 8: 10, 9: 10, 10: 5, 11: 0 },
	kenosha: { 6: 0, 7: 3, 8: 5, 9: 5, 10: 3, 11: 0 }
};

/** How much of the snow-on-the-road slowdown each choke point gets (passes get all of it). */
const ROAD: Record<ChokeId, number> = { canyon: 0.6, floyd: 0.4, tunnel: 1, vailpass: 1, berthoud: 1, rabbitears: 1, kenosha: 0.8, hoosier: 1 };

const DAY: Record<DayType, number> = { holiday: 1.3, weekend: 1, shoulder: 0.3, midweek: 0.1 };
// Jan–Feb weekends are the worst (CDOT); early and late season are lighter.
const MONTH = [1.1, 1.2, 1.0, 0.5, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.5, 0.8];

/** Linear interpolation over an hour → minutes table, at a minute of the day. */
function curve(table: Record<number, number>, minute: number): number {
	const h = Math.floor(minute / 60);
	const f = (minute % 60) / 60;
	const a = table[h] ?? 0;
	const b = table[h + 1] ?? 0;
	return a + (b - a) * f;
}

/** Minutes lost to snow on the road at a pass, from the overnight snow forecast. */
export function roadSnowDelay(overnightIn: number): number {
	if (overnightIn >= 10) return 20;
	if (overnightIn >= 6) return 12;
	if (overnightIn >= 2) return 5;
	return 0;
}

export interface Conditions {
	date: string;
	/** Overnight snow at the resort, a stand-in for snow on its passes. */
	overnightIn: number;
	/** Live COtrip events. Pass them only for today: they say nothing about another day. */
	live?: RoadEvent[];
	/** Peak gusts on Kenosha Pass that day, mph: 5–10 am (the drive up) and 1–7 pm (home). */
	passGust?: PassGust;
}

export interface PassGust {
	am: number | null;
	pm: number | null;
}

/** Gusts this strong on Kenosha (open, high, drifting) start to cost time. */
export const WIND_NOTE_MPH = 45;

/** Minutes lost to wind on Kenosha: blowing snow and slow trucks from 45 mph, worse from 65. */
export function windDelay(gust: number | null | undefined): number {
	if (!gust || gust < WIND_NOTE_MPH) return 0;
	if (gust < 55) return 5;
	if (gust < 65) return 10;
	return 20;
}

const usesKenosha = (route: RouteSpec) => route.chokes.some((k) => k.id === 'kenosha');
/** The gust worth mentioning on this route, or null. */
const notableGust = (route: RouteSpec, g: number | null | undefined) => (usesKenosha(route) && g && g >= WIND_NOTE_MPH ? Math.round(g) : null);

function trafficScale(c: Conditions): number {
	const month = Number(c.date.slice(5, 7)) - 1;
	const storm = 1 + 0.6 * Math.min(1, c.overnightIn / 10); // powder days pull more cars
	return DAY[dayType(c.date)] * MONTH[month] * storm;
}

/** Drive minutes on a route when leaving at `depart` (minutes after midnight). */
export function driveMinutes(base: number, route: RouteSpec, depart: number, c: Conditions, liveMin?: number): number {
	const free = base + route.extra;
	const scale = trafficScale(c);
	const road = roadSnowDelay(c.overnightIn);
	const live = liveMin ?? (c.live?.length ? liveDelay(route.roads, c.live).minutes : 0);
	let total = free + live + (usesKenosha(route) ? windDelay(c.passGust?.am) : 0);
	for (const k of route.chokes) {
		const reach = depart + k.at * free;
		const peak = PEAK[k.id];
		if (peak) total += curve(peak, reach) * scale;
		total += road * ROAD[k.id];
	}
	return Math.round(total);
}

export interface DrivePlan {
	route: string;
	/** Latest departure that arrives by the target, minutes after midnight. */
	leave: number;
	minutes: number;
	/** Free-flow drive on this route. */
	normal: number;
	/** Leaving up to an hour earlier that saves 15+ min in the car. */
	early: { leave: number; minutes: number } | null;
	/** Kenosha gust (mph) when it's 45+ and this route crosses it. */
	gust?: number | null;
	/** The other route, when there is one. */
	alt: { route: string; leave: number; minutes: number } | null;
	/** Live road issues on the picked route (today only): delay added, closed, and what. */
	live: { minutes: number; closed: boolean; issues: RouteIssue[] } | null;
}

const STEP = 5;
const EARLY_MAX = 60;

function planRoute(base: number, route: RouteSpec, arriveBy: number, c: Conditions) {
	const free = base + route.extra;
	const live = c.live?.length ? liveDelay(route.roads, c.live) : null;
	const minutesAt = (d: number) => driveMinutes(base, route, d, c, live?.minutes ?? 0);
	// Walk back from the free-flow departure until the drive fits.
	let leave = arriveBy - free;
	let minutes = minutesAt(leave);
	for (let d = leave; d >= arriveBy - free - 240; d -= STEP) {
		const m = minutesAt(d);
		if (d + m <= arriveBy) {
			leave = d;
			minutes = m;
			break;
		}
	}
	// Would leaving up to an hour earlier save 15+ min in the car? Take the latest such departure,
	// so the alarm goes off no earlier than it has to. (Not first chair: no 5 am alarms.)
	let early: DrivePlan['early'] = null;
	for (let d = leave - STEP; d >= leave - EARLY_MAX; d -= STEP) {
		const m = minutesAt(d);
		if (m <= minutes - 15) {
			early = { leave: d, minutes: m };
			break;
		}
	}
	return {
		route: route.name,
		leave,
		minutes,
		normal: free,
		early,
		live: live && live.issues.length ? live : null,
		gust: notableGust(route, c.passGust?.am)
	};
}

/** "6:55 am" for minutes after midnight; `short` drops "am" (morning is implied on a card). */
export function fmtClock(min: number, short = false): string {
	const m = ((Math.round(min) % 1440) + 1440) % 1440;
	const h = Math.floor(m / 60);
	const h12 = h % 12 || 12;
	const hm = `${h12}:${String(m % 60).padStart(2, '0')}`;
	if (h >= 12) return `${hm} pm`;
	return short ? hm : `${hm} am`;
}

export const parseClock = (hhmm: string): number => {
	const [h, m] = hhmm.split(':').map(Number);
	return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : 8 * 60 + 30;
};

/** A resort with no route model: a plain drive, no choke points. */
const PLAIN: RouteSpec[] = [{ name: '', extra: 0, chokes: [], roads: [] }];

/**
 * When to leave for a resort on a given day to arrive by `arriveBy` ("09:30").
 * With two routes it takes the one with less time in the car, but prefers US-285 when it's
 * within 10 minutes: a moving road beats a parking lot.
 */
export function planDrive(resort: RouteRef, baseMin: number, c: Conditions, arriveBy: string): DrivePlan {
	const target = parseClock(arriveBy);
	const found = routesFor(resort);
	const routes = found.length ? found : PLAIN;
	const [pick, rest] = chooseRoute(routes.map((r) => planRoute(baseMin, r, target, c)));
	return { ...pick, alt: rest ? { route: rest.route, leave: rest.leave, minutes: rest.minutes } : null };
}

/**
 * Of the main route and the other one: US-285 (the other) when it's within 10 minutes, and a
 * closed road loses outright, whatever the delay estimate says. Returns [picked, the rest].
 */
function chooseRoute<T extends { minutes: number; live: { closed: boolean } | null }>(plans: T[]): [T, T | undefined] {
	const [main, other] = plans;
	if (!other) return [main, undefined];
	const closed = (p: T) => p.live?.closed ?? false;
	let pick = other.minutes <= main.minutes + 10 ? other : main;
	let rest = pick === main ? other : main;
	if (closed(pick) && !closed(rest)) [pick, rest] = [rest, pick];
	return [pick, rest];
}

export interface NowPlan {
	route: string;
	/** Departure (now), minutes after midnight. */
	leave: number;
	minutes: number;
	arrive: number;
}

/**
 * Leaving right now, once the planned leave time has passed: the route to take and when you'd
 * get there. Same traffic model and route choice as `planDrive`.
 */
export function planNow(resort: RouteRef, baseMin: number, c: Conditions, now: number): NowPlan {
	const found = routesFor(resort);
	const routes = found.length ? found : PLAIN;
	const plans = routes.map((route) => {
		const live = c.live?.length ? liveDelay(route.roads, c.live) : null;
		return { route: route.name, minutes: driveMinutes(baseMin, route, now, c, live?.minutes ?? 0), live: live && live.issues.length ? live : null };
	});
	const [pick] = chooseRoute(plans);
	return { route: pick.route, leave: now, minutes: pick.minutes, arrive: now + pick.minutes };
}

// ---- The drive home ------------------------------------------------------
// Eastbound I-70 backs up from Silverthorne through the tunnel and again from Idaho Springs over Floyd
// Hill on weekend afternoons, worst on Sundays from about 2 to 6 pm (CDOT). Estimates, like PEAK above.

/** Eastbound delay (min) on a busy January Sunday, by the hour you reach the choke point. */
const PEAK_HOME: Partial<Record<ChokeId, Record<number, number>>> = {
	tunnel: { 12: 0, 13: 5, 14: 15, 15: 25, 16: 30, 17: 25, 18: 12, 19: 5, 20: 0 },
	floyd: { 12: 0, 13: 5, 14: 15, 15: 25, 16: 35, 17: 30, 18: 18, 19: 8, 20: 0 },
	kenosha: { 13: 0, 14: 3, 15: 5, 16: 5, 17: 3, 18: 0 },
	vailpass: { 14: 0, 15: 5, 16: 8, 17: 5, 18: 0 }
};

/** Sunday is the bad one; Saturday evenings are lighter; holiday Mondays are like Sundays. */
function homeScale(c: Conditions): number {
	const month = Number(c.date.slice(5, 7)) - 1;
	const t = dayType(c.date);
	let day: number;
	if (t === 'holiday') day = 1.3;
	else if (t === 'weekend') day = dow(c.date) === 0 ? 1.2 : 0.7;
	else day = DAY[t];
	const storm = 1 + 0.5 * Math.min(1, c.overnightIn / 10);
	return day * MONTH[month] * storm;
}

/** Minutes home on a route when leaving the resort at `depart` (minutes after midnight). */
export function homeMinutes(base: number, route: RouteSpec, depart: number, c: Conditions, liveMin = 0): number {
	const free = base + route.extra;
	const scale = homeScale(c);
	let total = free + liveMin + (usesKenosha(route) ? windDelay(c.passGust?.pm) : 0);
	for (const k of route.chokes) {
		const peak = PEAK_HOME[k.id];
		// Choke points come in reverse order on the way home.
		if (peak) total += curve(peak, depart + (1 - k.at) * free) * scale;
	}
	return Math.round(total);
}

export interface HomePlan {
	route: string;
	leave: number;
	minutes: number;
	/** Home by, minutes after midnight. */
	arrive: number;
	/** Waiting it out (après) or leaving earlier that saves 20+ min, within 1:30–7:30 pm. */
	better: { leave: number; minutes: number } | null;
	live: { minutes: number; closed: boolean } | null;
	/** Kenosha gust (mph) on the way home when it's 45+ and this route crosses it. */
	gust?: number | null;
}

/** The drive home when leaving the resort at `leaveAt` ("15:30"). Takes the quicker route. */
export function planHome(resort: RouteRef, baseMin: number, c: Conditions, leaveAt: string): HomePlan {
	const depart = parseClock(leaveAt);
	const found = routesFor(resort);
	const routes = found.length ? found : PLAIN;
	const plans = routes.map((route) => {
		const live = c.live?.length ? liveDelay(route.roads, c.live, 'home') : null;
		const liveMin = live?.minutes ?? 0;
		const minutes = homeMinutes(baseMin, route, depart, c, liveMin);
		let better: HomePlan['better'] = null;
		for (let d = 13 * 60 + 30; d <= 19 * 60 + 30; d += STEP) {
			const m = homeMinutes(baseMin, route, d, c, liveMin);
			if (m <= minutes - 20 && (!better || m < better.minutes)) better = { leave: d, minutes: m };
		}
		return {
			route: route.name,
			leave: depart,
			minutes,
			arrive: depart + minutes,
			better,
			live: live?.issues.length ? { minutes: live.minutes, closed: live.closed } : null,
			gust: notableGust(route, c.passGust?.pm)
		};
	});
	return plans.reduce((a, b) => (b.minutes < a.minutes ? b : a), plans[0]);
}
