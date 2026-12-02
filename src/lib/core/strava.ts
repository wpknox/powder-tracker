// Strava → My days. Slopes (and most ski trackers) can post each day to Strava; the app pulls the
// ski activities back and logs them as ski days. Pure mapping here; the API calls live in
// src/lib/server/strava.ts.

/** The fields of a Strava SummaryActivity we use. */
export interface StravaActivity {
	id: number;
	name: string;
	sport_type?: string;
	type?: string;
	/** Local time, ISO with a misleading "Z": "2027-01-16T09:12:00Z". */
	start_date_local: string;
	start_latlng?: [number, number] | [] | null;
	/** meters */
	distance?: number;
	/** seconds */
	elapsed_time?: number;
	moving_time?: number;
	/** meters; for downhill days this is roughly the lift-served vertical */
	total_elevation_gain?: number;
	/** m/s */
	max_speed?: number;
}

export const SKI_SPORTS = ['AlpineSki', 'Snowboard', 'BackcountrySki'];

export const isSkiActivity = (a: Pick<StravaActivity, 'sport_type' | 'type'>) => SKI_SPORTS.includes(a.sport_type ?? a.type ?? '');

/** Great-circle distance, km. */
export function km(aLat: number, aLon: number, bLat: number, bLon: number): number {
	const rad = Math.PI / 180;
	const dLat = (bLat - aLat) * rad;
	const dLon = (bLon - aLon) * rad;
	const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2;
	return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** The resort an activity started at, if one is within `maxKm` (base areas sit a few km from the point). */
export function nearestResort<R extends { id: string; lat: number; lon: number }>(
	latlng: StravaActivity['start_latlng'],
	resorts: R[],
	maxKm = 12
): R | null {
	if (!latlng || latlng.length !== 2) return null;
	let best: { r: R; d: number } | null = null;
	for (const r of resorts) {
		const d = km(latlng[0], latlng[1], r.lat, r.lon);
		if (d <= maxKm && (!best || d < best.d)) best = { r, d };
	}
	return best?.r ?? null;
}

export interface StravaDay {
	stravaId: string;
	date: string;
	resortId: string | null;
	note: string;
	verticalFt: number | null;
	distanceMi: number | null;
	durationMin: number | null;
	topMph: number | null;
}

const round = (n: number | undefined, f: number, dp = 0) => (n === undefined ? null : Math.round(n * f * 10 ** dp) / 10 ** dp);

export function activityToDay(a: StravaActivity, resorts: { id: string; lat: number; lon: number }[]): StravaDay {
	return {
		stravaId: String(a.id),
		date: a.start_date_local.slice(0, 10),
		resortId: nearestResort(a.start_latlng, resorts)?.id ?? null,
		note: a.name.slice(0, 200),
		verticalFt: round(a.total_elevation_gain, 3.28084),
		distanceMi: round(a.distance, 0.000621371, 1),
		durationMin: round(a.elapsed_time, 1 / 60),
		topMph: round(a.max_speed, 2.23694, 1)
	};
}

/** Activities per page, and the most pages one sync reads (Strava's limit is 200/page; 100 keeps responses small). */
export const STRAVA_PAGE = 100;
export const STRAVA_MAX_PAGES = 10;

/** Keep paging while a page comes back full, up to the cap. */
export const morePages = (pageLen: number, page: number) => pageLen === STRAVA_PAGE && page < STRAVA_MAX_PAGES;

/** Strava's `after` for the next sync: a couple of days before the last one (late uploads), or the season start. */
export function syncAfter(lastSyncIso: string | null, seasonStart: string): number {
	const season = Date.parse(`${seasonStart}T00:00:00Z`) / 1000;
	if (!lastSyncIso) return season;
	return Math.max(season, Math.floor(Date.parse(lastSyncIso) / 1000) - 3 * 86400);
}
