// Slopes GPX import (Logbook → ⋯ → Export As → GPX → Active Time (Lifts & Runs)).
// Each lift and run arrives as its own <trkseg>. Regex-based so it runs in the
// browser and in tests without a DOM; parsing happens on the phone, not the Worker.

export interface TrackPoint {
	lat: number;
	lon: number;
	ele: number | null; // m
	time: number | null; // epoch ms
}

export interface Segment {
	kind: 'lift' | 'run';
	start: string | null;
	end: string | null;
	verticalFt: number;
	topMph: number;
	distanceMi: number;
}

export interface GpxSummary {
	date: string | null; // local date of the first point
	start: string | null;
	end: string | null;
	durationMin: number;
	runs: number;
	lifts: number;
	verticalFt: number;
	topMph: number;
	distanceMi: number;
	segments: Segment[];
}

const M_TO_FT = 3.28084;

function attr(tag: string, name: string): string | null {
	const m = new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`).exec(tag);
	return m ? m[1] : null;
}

/** One <trkpt>: its attributes (`head`) and children (`body`). Null without a valid lat/lon. */
function parsePoint(head: string, body: string): TrackPoint | null {
	const lat = Number(attr(head, 'lat'));
	const lon = Number(attr(head, 'lon'));
	if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
	const ele = /<ele>([^<]+)<\/ele>/.exec(body);
	const time = /<time>([^<]+)<\/time>/.exec(body);
	const t = time ? Date.parse(time[1].trim()) : NaN;
	return { lat, lon, ele: ele ? Number(ele[1]) : null, time: Number.isFinite(t) ? t : null };
}

export function parsePoints(xml: string): TrackPoint[][] {
	const segs: TrackPoint[][] = [];
	const segRe = /<trkseg\b[^>]*>([\s\S]*?)<\/trkseg>/g;
	const ptRe = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>|<trkpt\b([^>]*)\/>/g;
	let sm: RegExpExecArray | null;
	while ((sm = segRe.exec(xml))) {
		const pts: TrackPoint[] = [];
		let pm: RegExpExecArray | null;
		ptRe.lastIndex = 0;
		while ((pm = ptRe.exec(sm[1]))) {
			const pt = parsePoint(pm[1] ?? pm[3] ?? '', pm[2] ?? '');
			if (pt) pts.push(pt);
		}
		if (pts.length >= 2) segs.push(pts);
	}
	return segs;
}

function haversineM(a: TrackPoint, b: TrackPoint): number {
	const R = 6371000;
	const toRad = (x: number) => (x * Math.PI) / 180;
	const dLat = toRad(b.lat - a.lat);
	const dLon = toRad(b.lon - a.lon);
	const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
	const flat = 2 * R * Math.asin(Math.sqrt(h));
	const dz = a.ele !== null && b.ele !== null ? b.ele - a.ele : 0;
	return Math.sqrt(flat * flat + dz * dz);
}

function smoothEle(pts: TrackPoint[], w = 2): number[] {
	// Centered moving average; the window shrinks symmetrically at the ends so
	// the first and last points (where vertical is measured) stay unbiased.
	return pts.map((_, i) => {
		const k = Math.min(w, i, pts.length - 1 - i);
		const win = pts.slice(i - k, i + k + 1).map((p) => p.ele).filter((x): x is number => x !== null);
		return win.length ? win.reduce((a, b) => a + b, 0) / win.length : 0;
	});
}

function segStats(pts: TrackPoint[]): Omit<Segment, 'kind'> & { netM: number } {
	const ele = smoothEle(pts);
	let desc = 0;
	let asc = 0;
	let dist = 0;
	const speeds: number[] = [];
	for (let i = 1; i < pts.length; i++) {
		const dz = ele[i] - ele[i - 1];
		if (dz < 0) desc -= dz;
		else asc += dz;
		const d = haversineM(pts[i - 1], pts[i]);
		dist += d;
		const a = pts[i - 1].time;
		const b = pts[i].time;
		if (a !== null && b !== null && b - a >= 1000) speeds.push(d / ((b - a) / 1000));
	}
	// Median of 3 to drop GPS spikes.
	let top = 0;
	for (let i = 1; i < speeds.length - 1; i++) {
		const m = [speeds[i - 1], speeds[i], speeds[i + 1]].sort((x, y) => x - y)[1];
		top = Math.max(top, m);
	}
	if (speeds.length && speeds.length < 3) top = Math.max(...speeds);
	const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString());
	return {
		start: iso(pts[0].time),
		end: iso(pts[pts.length - 1].time),
		verticalFt: Math.round((ele[ele.length - 1] - ele[0] < 0 ? desc : asc) * M_TO_FT),
		topMph: Math.min(90, Math.round(top * 2.23694 * 10) / 10),
		distanceMi: Math.round((dist / 1609.34) * 100) / 100,
		netM: ele[ele.length - 1] - ele[0]
	};
}

/** One long track (e.g. from Strava): split on climb/descent turns with 30 m hysteresis. */
export function splitByTrend(pts: TrackPoint[], hysteresisM = 30): TrackPoint[][] {
	const ele = smoothEle(pts, 3);
	const out: TrackPoint[][] = [];
	let start = 0;
	let extreme = 0;
	let dir: 1 | -1 | 0 = 0;
	for (let i = 1; i < pts.length; i++) {
		if (dir === 0) {
			// No trend yet: wait until we've moved far enough from the start to know which way.
			const moved = ele[i] - ele[start];
			if (Math.abs(moved) >= hysteresisM) [dir, extreme] = [Math.sign(moved) as 1 | -1, i];
			continue;
		}
		// Still climbing (or still descending): move the extreme along.
		if ((ele[i] - ele[extreme]) * dir >= 0) {
			extreme = i;
		} else if (Math.abs(ele[i] - ele[extreme]) >= hysteresisM) {
			out.push(pts.slice(start, extreme + 1));
			start = extreme;
			dir = dir === 1 ? -1 : 1;
			extreme = i;
		}
	}
	out.push(pts.slice(start));
	return out.filter((s) => s.length >= 2);
}

export function localDate(ms: number, tz: string): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
		new Date(ms)
	);
}

export function summarizeGpx(xml: string, tz = 'America/Denver'): GpxSummary {
	let segs = parsePoints(xml);
	if (segs.length === 1) segs = splitByTrend(segs[0]);
	const segments: Segment[] = segs.map((pts) => {
		const s = segStats(pts);
		return {
			kind: s.netM > 0 ? 'lift' : 'run',
			start: s.start,
			end: s.end,
			verticalFt: s.verticalFt,
			topMph: s.topMph,
			distanceMi: s.distanceMi
		};
	});
	const runs = segments.filter((s) => s.kind === 'run');
	const times = segs.flat().map((p) => p.time).filter((t): t is number => t !== null);
	const first = times.length ? Math.min(...times) : null;
	const last = times.length ? Math.max(...times) : null;
	return {
		date: first !== null ? localDate(first, tz) : null,
		start: first !== null ? new Date(first).toISOString() : null,
		end: last !== null ? new Date(last).toISOString() : null,
		durationMin: first !== null && last !== null ? Math.round((last - first) / 60000) : 0,
		runs: runs.length,
		lifts: segments.length - runs.length,
		verticalFt: runs.reduce((a, s) => a + s.verticalFt, 0),
		topMph: runs.reduce((a, s) => Math.max(a, s.topMph), 0),
		distanceMi: Math.round(runs.reduce((a, s) => a + s.distanceMi, 0) * 10) / 10,
		segments
	};
}
