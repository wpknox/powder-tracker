// Live road conditions from CDOT's COtrip 511 feed (public, no key): chain and traction laws,
// closures, incidents and winter road conditions. Each feed lists every event in the state with
// its map geometry, which makes the winter-roads feed ~1.7 MB, so parsing the whole document would
// blow the free plan's 10 ms CPU budget. `parseRoadFeed` skips the geometry with indexOf and only
// JSON-parses the `properties` of events on the routes we drive.

export const ROAD_FEEDS = ['chainLaws', 'roadClosures', 'roadReports', 'winterDriving'] as const;
export type RoadFeed = (typeof ROAD_FEEDS)[number];

export const COTRIP_API = 'https://api-511x-co.carsprogram.org/events/map-features?eventClassifications=';
export const cotripEventUrl = (id: string) => `https://www.cotrip.org/events/${encodeURIComponent(id)}`;
export const COTRIP_MAP = 'https://www.cotrip.org/';

export type RoadKind = 'closure' | 'chain' | 'traction' | 'incident' | 'condition';
export type Dir = 'E' | 'W' | 'N' | 'S' | 'both';

export interface RoadEvent {
	id: string;
	feed: RoadFeed;
	kind: RoadKind;
	/** COtrip route name, e.g. "I-70", "US 40", "CO 9". */
	route: string;
	dir: Dir;
	/** "I-70 westbound: Passenger vehicle traction law." */
	title: string;
	/** Where, in words: "Between Exit 243 and Exit 248 (near Floyd Hill)". */
	where: string;
	/** Mile points covered (low, high), or null when the feed doesn't say. */
	mp: [number, number] | null;
	/** Epoch ms the event starts (future roadwork is listed as active too). */
	start: number | null;
	updated: number;
}

/** A stretch of road a drive uses, and which way you travel it on the way up. */
export interface RoadSeg {
	route: string;
	from: number;
	to: number;
	/** Direction of travel heading to the resort. */
	out: Dir;
}

/** Routes we care about; events elsewhere in the state are dropped while parsing. */
export const WATCHED_ROUTES = ['I-70', 'US 40', 'US 285', 'CO 9', 'US 6', 'CO 119'];

/** Index of the brace that closes the object opening at `start`, string-aware. -1 if unbalanced. */
export function closeBrace(s: string, start: number): number {
	let depth = 0;
	let inStr = false;
	for (let i = start; i < s.length; i++) {
		const c = s.charCodeAt(i);
		if (inStr) {
			if (c === 92) i++; // backslash: skip the escaped char
			else if (c === 34) inStr = false;
		} else if (c === 34) inStr = true;
		else if (c === 123) depth++;
		else if (c === 125 && --depth === 0) return i;
	}
	return -1;
}

/** Drop HTML tags (COtrip descriptions are small HTML fragments). */
function stripTags(s: string): string {
	let out = '';
	let inTag = false;
	for (const ch of s) {
		if (ch === '<') inTag = true;
		else if (ch === '>') {
			inTag = false;
			out += ' ';
		} else if (!inTag) out += ch;
	}
	return out;
}

const stripHtml = (s: string) =>
	stripTags(s)
		.replace(/&amp;/g, '&')
		.replace(/&#39;|&apos;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/\s+/g, ' ')
		.trim();

function dirOf(title: string): Dir {
	const t = title.toLowerCase();
	if (t.includes('both directions')) return 'both';
	if (t.includes('westbound')) return 'W';
	if (t.includes('eastbound')) return 'E';
	if (t.includes('northbound')) return 'N';
	if (t.includes('southbound')) return 'S';
	return 'both';
}

/** What an event means for a car, or null for ones that don't matter to us (truck chain law). */
export function kindOf(feed: RoadFeed, title: string): RoadKind | null {
	const t = title.toLowerCase();
	if (feed === 'chainLaws') {
		if (t.includes('commercial') && !t.includes('passenger')) return null;
		return t.includes('chain law') ? 'chain' : 'traction';
	}
	if (feed === 'roadClosures') return /closed|closure/.test(t) ? 'closure' : 'incident';
	if (feed === 'winterDriving') return 'condition';
	// roadReports: crashes, lane closures, maintenance. A full closure can show up here too.
	if (/road closed|full closure|all lanes closed/.test(t)) return 'closure';
	return 'incident';
}

/** "from Mile Point 244 to Mile Point 247" → [244, 247]. */
export function milePoints(text: string): [number, number] | null {
	const m = /Mile Point (\d+(?:\.\d+)?)(?: to Mile Point (\d+(?:\.\d+)?))?/i.exec(text);
	if (!m) return null;
	const a = Number(m[1]);
	const b = m[2] === undefined ? a : Number(m[2]);
	return [Math.min(a, b), Math.max(a, b)];
}

/** "Between Exit 243 and Exit 248 (near Floyd Hill)", from the first sentence of a description. */
function whereOf(desc: string): string {
	const start = desc.indexOf('Between ');
	if (start === -1) return '';
	const rest = desc.slice(start);
	const cut = [rest.indexOf(' from Mile Point'), rest.indexOf('. ')].filter((i) => i > 0);
	return (cut.length ? rest.slice(0, Math.min(...cut)) : rest).replace(/\.$/, '');
}

interface RawProps {
	id?: string;
	title?: string;
	tooltip?: string;
	description?: string;
	route?: string;
	updated?: number;
	startTime?: { time?: number };
	eventReport?: { eventDescription?: { descriptionHeader?: string; descriptionFull?: string } };
}

function toEvent(feed: RoadFeed, p: RawProps): RoadEvent | null {
	const title = (p.title || p.tooltip || p.eventReport?.eventDescription?.descriptionHeader || '').trim();
	const kind = kindOf(feed, title);
	if (!p.id || !p.route || !kind) return null;
	const desc = stripHtml(p.description || p.eventReport?.eventDescription?.descriptionFull || '');
	return {
		id: p.id,
		feed,
		kind,
		route: p.route,
		dir: dirOf(title),
		title,
		where: whereOf(desc),
		mp: milePoints(desc),
		start: p.startTime?.time ?? null,
		updated: p.updated ?? 0
	};
}

/**
 * Pull the events on `routes` out of a raw COtrip map-features document without parsing the
 * geometry. Works whether `properties` comes before or after `geometry` in each feature.
 */
export function parseRoadFeed(raw: string, feed: RoadFeed, routes: string[] = WATCHED_ROUTES): RoadEvent[] {
	const want = routes.map((r) => `"route":"${r}"`);
	const out: RoadEvent[] = [];
	const KEY = '"properties":';
	let at = raw.indexOf(KEY);
	while (at !== -1) {
		const open = raw.indexOf('{', at + KEY.length);
		const close = open === -1 ? -1 : closeBrace(raw, open);
		if (close === -1) break;
		const props = raw.slice(open, close + 1);
		if (want.some((w) => props.includes(w))) {
			try {
				const e = toEvent(feed, JSON.parse(props) as RawProps);
				if (e) out.push(e);
			} catch {
				// one malformed event shouldn't sink the feed
			}
		}
		at = raw.indexOf(KEY, close);
	}
	return out;
}

/** Stored per feed by the roads cron stage. */
export interface RoadSnapshot {
	feed: RoadFeed;
	fetchedAt: string;
	events: RoadEvent[];
}

/** A feed older than this is shown as stale and stops adding to leave times. */
export const ROAD_STALE_MS = 2 * 3600_000;

/** Events from every fresh snapshot that have started (scheduled roadwork waits until it begins). */
export function liveEvents(snaps: (RoadSnapshot | null)[], now: number): RoadEvent[] {
	const out: RoadEvent[] = [];
	for (const s of snaps) {
		if (!s || now - Date.parse(s.fetchedAt) > ROAD_STALE_MS) continue;
		for (const e of s.events) if (e.start === null || e.start <= now + 15 * 60_000) out.push(e);
	}
	return out;
}

const overlaps = (mp: [number, number] | null, seg: RoadSeg) =>
	mp === null || (mp[0] <= Math.max(seg.from, seg.to) && mp[1] >= Math.min(seg.from, seg.to));

export interface RouteIssue {
	event: RoadEvent;
	/** true: hits you on the way up; false: only the drive home. */
	outbound: boolean;
}

/** Worst first: how events are ordered in lists and banners. */
export const SEVERITY: Record<RoadKind, number> = { closure: 4, chain: 3, incident: 2, traction: 1, condition: 0 };

/** Events on a drive's road segments, split by whether they affect the drive up or the drive home. */
export function issuesOn(segs: RoadSeg[], events: RoadEvent[]): RouteIssue[] {
	const out: RouteIssue[] = [];
	const seen = new Set<string>();
	for (const e of events) {
		if (seen.has(e.id)) continue;
		const seg = segs.find((s) => s.route === e.route && overlaps(e.mp, s));
		if (!seg) continue;
		seen.add(e.id);
		out.push({ event: e, outbound: e.dir === 'both' || e.dir === seg.out });
	}
	return out.sort((a, b) => SEVERITY[b.event.kind] - SEVERITY[a.event.kind] || Number(b.outbound) - Number(a.outbound));
}

/**
 * Minutes a live event adds to the drive up. Rough: a closure means waiting it out or a long
 * detour; chain law slows everyone and backs up the chain stations; traction law and icy roads
 * mostly slow the passes. Road conditions are capped so a long list doesn't pile up.
 */
export const LIVE_DELAY: Record<RoadKind, number> = { closure: 60, chain: 25, incident: 10, traction: 8, condition: 5 };

export function liveDelay(
	segs: RoadSeg[],
	events: RoadEvent[],
	/** 'up': the drive to the resort; 'home': the other direction. Two-way events count for both. */
	leg: 'up' | 'home' = 'up'
): { minutes: number; closed: boolean; issues: RouteIssue[] } {
	const issues = issuesOn(segs, events).filter((i) => (leg === 'up' ? i.outbound : !i.outbound || i.event.dir === 'both'));
	let conditions = 0;
	let minutes = 0;
	for (const i of issues) {
		if (i.event.kind === 'condition') conditions += LIVE_DELAY.condition;
		else minutes += LIVE_DELAY[i.event.kind];
	}
	return { minutes: Math.min(120, minutes + Math.min(15, conditions)), closed: issues.some((i) => i.event.kind === 'closure'), issues };
}

const KIND_LABEL: Record<RoadKind, string> = {
	closure: 'Closed',
	chain: 'Chain law',
	traction: 'Traction law',
	incident: 'Incident',
	condition: 'Road conditions'
};
export const kindLabel = (k: RoadKind) => KIND_LABEL[k];

const DIR_WORD: Record<Dir, string> = { E: 'EB', W: 'WB', N: 'NB', S: 'SB', both: '' };

/** Short line for a banner: "I-70 WB · Traction law · MP 205–259". */
export function shortLine(e: RoadEvent): string {
	const parts = [DIR_WORD[e.dir] ? `${e.route} ${DIR_WORD[e.dir]}` : e.route, KIND_LABEL[e.kind]];
	if (e.mp) {
		const [a, b] = e.mp.map(Math.round);
		parts.push(a === b ? `MP ${a}` : `MP ${a}–${b}`);
	}
	return parts.join(' · ');
}

/** The condition words from a winter-roads title: "US 285: Icy spots." → "Icy spots". */
export function conditionText(e: RoadEvent): string {
	const t = e.title.replace(/^[^:]*:\s*/, '').replace(/\.$/, '');
	return t || KIND_LABEL[e.kind];
}

export interface RoadAlert {
	key: string;
	title: string;
	body: string;
	resortId: string;
}

/** Is this issue worth a push? Closures always; chain law only when no other route is clear. */
function pushWorthy(i: RouteIssue, routes: RoadSeg[][], events: RoadEvent[]): boolean {
	if (!i.outbound) return false;
	if (i.event.kind === 'closure') return true;
	if (i.event.kind !== 'chain') return false;
	return routes.every((other) => issuesOn(other, events).some((j) => j.outbound && j.event.kind === 'chain'));
}

/**
 * Push for a closure or chain law on the way up to a pinned resort, on a morning you'd likely
 * drive: weekends and holidays, or a day you've saved a trip for, from 4 to 10 am. One push per
 * COtrip event (keyed by its id), so an event that drags on doesn't repeat.
 */
export function roadAlerts(input: {
	pinned: { id: string; name: string }[];
	routes: (resortId: string) => RoadSeg[][];
	events: RoadEvent[];
	/** Home-time "YYYY-MM-DDTHH:00". */
	localHour: string;
	driveDay: boolean;
	sentKeys: Set<string>;
}): RoadAlert[] {
	const hour = Number(input.localHour.slice(11, 13));
	if (!input.driveDay || hour < 4 || hour >= 10) return [];
	const hits = new Map<string, { e: RoadEvent; resorts: { id: string; name: string }[] }>();
	for (const r of input.pinned) {
		const routes = input.routes(r.id);
		const worthy = routes.flatMap((route) => issuesOn(route, input.events)).filter((i) => pushWorthy(i, routes, input.events));
		for (const i of worthy) {
			const h = hits.get(i.event.id) ?? { e: i.event, resorts: [] };
			if (!h.resorts.some((x) => x.id === r.id)) h.resorts.push(r);
			hits.set(i.event.id, h);
		}
	}
	return [...hits.values()]
		.filter(({ e }) => !input.sentKeys.has(`road:${e.id}`))
		.map(({ e, resorts }) => ({
			key: `road:${e.id}`,
			title: `🚧 ${shortLine(e)}`,
			body: [e.title, e.where ? `${e.where}.` : '', `On the way to ${resorts.map((r) => r.name).join(', ')}.`].filter(Boolean).join(' '),
			resortId: resorts[0].id
		}));
}

export interface CorridorIssue {
	event: RoadEvent;
	/** Resorts whose drive this event touches (any of their routes). */
	resorts: string[];
	/** Hits the drive up (vs only the drive home). */
	outbound: boolean;
}

/** Live events on the drives to `resortIds`, each once, worst first. */
export function corridorIssues(resortIds: string[], segsFor: (id: string) => RoadSeg[], events: RoadEvent[]): CorridorIssue[] {
	const byId = new Map<string, CorridorIssue>();
	for (const id of resortIds) {
		for (const i of issuesOn(segsFor(id), events)) {
			const c = byId.get(i.event.id) ?? { event: i.event, resorts: [], outbound: false };
			c.resorts.push(id);
			c.outbound ||= i.outbound;
			byId.set(i.event.id, c);
		}
	}
	return [...byId.values()].sort(
		(a, b) => Number(b.outbound) - Number(a.outbound) || SEVERITY[b.event.kind] - SEVERITY[a.event.kind] || b.event.updated - a.event.updated
	);
}

/** Newest fetch time across snapshots that loaded, or null when road data has never arrived. */
export function roadsFetchedAt(snaps: (RoadSnapshot | null)[]): string | null {
	const t = snaps.map((s) => s?.fetchedAt).filter((x): x is string => !!x).sort((a, b) => a.localeCompare(b));
	return t[t.length - 1] ?? null;
}

// ---- History -------------------------------------------------------------

/** One row of road_log. */
export interface RoadLogRow {
	id: string;
	kind: RoadKind;
	route: string;
	dir: string | null;
	first_seen: string;
	last_seen: string;
}

/** Kinds worth keeping a record of (conditions change too often to mean much). */
export const LOGGED_KINDS: RoadKind[] = ['closure', 'chain', 'traction', 'incident'];

export interface RoadHistoryLine {
	route: string;
	kind: RoadKind;
	count: number;
	/** Total hours seen (first to last sighting; a single sighting counts as 15 min). */
	hours: number;
	/** How many started on a Saturday or Sunday (Denver time). */
	weekend: number;
}

const DENVER_DOW = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', weekday: 'short' });

/** Season summary by route and kind, most hours first. */
export function roadHistory(rows: RoadLogRow[]): RoadHistoryLine[] {
	const by = new Map<string, RoadHistoryLine>();
	for (const r of rows) {
		const key = `${r.route}|${r.kind}`;
		const line = by.get(key) ?? { route: r.route, kind: r.kind, count: 0, hours: 0, weekend: 0 };
		line.count++;
		line.hours += Math.max(0.25, (Date.parse(r.last_seen) - Date.parse(r.first_seen)) / 3_600_000);
		const dow = DENVER_DOW.format(new Date(r.first_seen));
		if (dow === 'Sat' || dow === 'Sun') line.weekend++;
		by.set(key, line);
	}
	return [...by.values()]
		.map((l) => ({ ...l, hours: Math.round(l.hours * 10) / 10 }))
		.sort((a, b) => b.hours - a.hours || b.count - a.count);
}
