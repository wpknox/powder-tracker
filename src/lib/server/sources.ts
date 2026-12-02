// External data sources. Each function does one small fetch + parse so the cron
// stages stay inside the Workers free plan's CPU budget.
import type { EnsembleBlob, ForecastBlob, ModelKey, ModelSeries, NwsSummary, Resort } from '#lib/core/types.ts';
import { ensembleWindows } from '#lib/core/snow.ts';
import { addHours, nowLocalHour, parseLocal } from '#lib/core/time.ts';
import type { ObsPoint } from '#lib/core/obs.ts';
import { snotelTime } from '#lib/core/obs.ts';
import { daytimeSky, passGustByDate } from '#lib/core/mountain.ts';
import type { PassGust } from '#lib/core/drive.ts';
import { COTRIP_API, parseRoadFeed, type RoadFeed, type RoadSnapshot } from '#lib/core/roads.ts';

const UA = 'powder-tracker (personal snow forecast app)';
const FT_TO_M = 0.3048;

const OM_MODELS: Record<ModelKey, string> = { hrrr: 'gfs_hrrr', ecmwf: 'ecmwf_ifs', gfs: 'gfs_seamless' };
const OM_VARS = ['snowfall', 'precipitation', 'temperature_2m', 'wind_gusts_10m', 'freezing_level_height'] as const;
const FIELD: Record<(typeof OM_VARS)[number], keyof ModelSeries> = {
	snowfall: 'omSnowCm',
	precipitation: 'precipMm',
	temperature_2m: 'tempC',
	wind_gusts_10m: 'gustKmh',
	freezing_level_height: 'fzlM'
};

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
	const res = await fetch(url, { ...init, headers: { 'User-Agent': UA, Accept: 'application/json', ...(init?.headers ?? {}) } });
	if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url.split('?')[0]}`);
	return (await res.json()) as T;
}

const coords = (resorts: Resort[]) => ({
	latitude: resorts.map((r) => r.lat.toFixed(4)).join(','),
	longitude: resorts.map((r) => r.lon.toFixed(4)).join(','),
	elevation: resorts.map((r) => Math.round(r.forecast_ft * FT_TO_M)).join(',')
});

const r2 = (x: number | null | undefined) => (x === null || x === undefined ? null : Math.round(x * 100) / 100);

interface OmLocation {
	timezone: string;
	hourly: Record<string, (number | null)[] | string[]>;
}

/** HRRR + ECMWF IFS + GFS for a batch of resorts in one request. */
export async function fetchForecasts(resorts: Resort[]): Promise<Record<string, ForecastBlob>> {
	const params = new URLSearchParams({
		...coords(resorts),
		hourly: OM_VARS.join(','),
		models: Object.values(OM_MODELS).join(','),
		past_days: '1',
		forecast_days: '16',
		timezone: 'auto'
	});
	const raw = await getJson<OmLocation | OmLocation[]>(`https://api.open-meteo.com/v1/forecast?${params}`);
	const locs = Array.isArray(raw) ? raw : [raw];
	const fetchedAt = new Date().toISOString();
	const out: Record<string, ForecastBlob> = {};
	resorts.forEach((r, i) => {
		const loc = locs[i];
		if (!loc) return;
		const time = loc.hourly.time as string[];
		const models: ForecastBlob['models'] = {};
		for (const [key, om] of Object.entries(OM_MODELS) as [ModelKey, string][]) {
			const s = {} as ModelSeries;
			let any = false;
			for (const v of OM_VARS) {
				const arr = (loc.hourly[`${v}_${om}`] as (number | null)[] | undefined) ?? [];
				s[FIELD[v]] = arr.map(r2);
				if (v === 'precipitation') any = arr.some((x) => x !== null);
			}
			// Trim trailing hours where this model has no data.
			let last = s.precipMm.length - 1;
			while (last >= 0 && s.precipMm[last] === null) last--;
			for (const k of Object.keys(s) as (keyof ModelSeries)[]) s[k] = s[k].slice(0, last + 1);
			if (any) models[key] = s;
		}
		out[r.id] = { v: 1, fetchedAt, tz: loc.timezone, start: time[0], models };
	});
	return out;
}

/** ECMWF ensemble (51 members): hourly for the next ~4 days, daily totals to 15 days. */
export async function fetchEnsembles(resorts: Resort[]): Promise<Record<string, EnsembleBlob>> {
	const base = { ...coords(resorts), models: 'ecmwf_ifs025', timezone: 'auto' };
	const [hourlyRaw, dailyRaw] = await Promise.all([
		getJson<OmLocation | OmLocation[]>(
			`https://ensemble-api.open-meteo.com/v1/ensemble?${new URLSearchParams({ ...base, hourly: 'snowfall', past_days: '1', forecast_days: '4' })}`
		),
		getJson<{ timezone: string; daily: Record<string, (number | null)[] | string[]> } | { timezone: string; daily: Record<string, (number | null)[] | string[]> }[]>(
			`https://ensemble-api.open-meteo.com/v1/ensemble?${new URLSearchParams({ ...base, daily: 'snowfall_sum', forecast_days: '15' })}`
		)
	]);
	const hourly = Array.isArray(hourlyRaw) ? hourlyRaw : [hourlyRaw];
	const daily = Array.isArray(dailyRaw) ? dailyRaw : [dailyRaw];
	const out: Record<string, EnsembleBlob> = {};
	resorts.forEach((r, i) => {
		const h = hourly[i];
		const d = daily[i];
		if (!h) return;
		const hMembers = Object.entries(h.hourly)
			.filter(([k]) => k.startsWith('snowfall'))
			.map(([, v]) => v as (number | null)[]);
		const dMembers = d
			? Object.entries(d.daily)
					.filter(([k]) => k.startsWith('snowfall_sum'))
					.map(([, v]) => v as (number | null)[])
			: [];
		out[r.id] = ensembleWindows({
			start: (h.hourly.time as string[])[0],
			hourlyMembers: hMembers,
			dates: (d?.daily.time as string[]) ?? [],
			dailyMembers: dMembers,
			nowHour: nowLocalHour(h.timezone),
			model: 'ECMWF ENS'
		});
	});
	return out;
}

// ---- NWS -----------------------------------------------------------------

export async function nwsGridUrl(r: Resort): Promise<string> {
	const p = await getJson<{ properties: { forecastGridData: string } }>(
		`https://api.weather.gov/points/${r.lat.toFixed(4)},${r.lon.toFixed(4)}`,
		{ headers: { Accept: 'application/geo+json' } }
	);
	return p.properties.forecastGridData;
}

/** "2026-12-01T12:00:00+00:00/PT6H" → [startMs, hours] */
function interval(validTime: string): [number, number] {
	const [start, dur] = validTime.split('/');
	const m = /P(?:(\d+)D)?T?(?:(\d+)H)?/.exec(dur);
	const hours = (Number(m?.[1] ?? 0) * 24 + Number(m?.[2] ?? 0)) || 1;
	return [Date.parse(start), hours];
}

/** Forecaster-edited snowfall amounts from the NWS grid. */
/** NWS sky cover intervals → hourly local points (format once per interval, then step by string). */
function skyHours(values: { validTime: string; value: number | null }[], tz: string): { t: string; pct: number }[] {
	const out: { t: string; pct: number }[] = [];
	for (const v of values) {
		if (v.value === null) continue;
		const [start, hours] = interval(v.validTime);
		const first = nowLocalHour(tz, new Date(start));
		for (let h = 0; h < hours; h++) out.push({ t: addHours(first, h), pct: v.value });
	}
	return out;
}

export async function fetchNws(r: Resort, gridUrl: string): Promise<NwsSummary> {
	const g = await getJson<{
		properties: {
			elevation?: { value: number | null };
			snowfallAmount?: { values: { validTime: string; value: number | null }[] };
			skyCover?: { values: { validTime: string; value: number | null }[] };
		};
	}>(gridUrl, { headers: { Accept: 'application/geo+json' } });
	const days: Record<string, number> = {};
	const nowMs = Date.now();
	let next72 = 0;
	for (const v of g.properties.snowfallAmount?.values ?? []) {
		if (!v.value) continue;
		const [start, hours] = interval(v.validTime);
		const perHourIn = v.value / 25.4 / hours;
		for (let h = 0; h < hours; h++) {
			const ms = start + h * 3600_000;
			const date = nowLocalHour(r.tz, new Date(ms)).slice(0, 10);
			days[date] = (days[date] ?? 0) + perHourIn;
			if (ms >= nowMs - 3600_000 && ms < nowMs + 72 * 3600_000) next72 += perHourIn;
		}
	}
	for (const k of Object.keys(days)) days[k] = Math.round(days[k] * 10) / 10;
	const elevM = g.properties.elevation?.value;
	return {
		fetchedAt: new Date().toISOString(),
		gridUrl,
		days,
		next72: Math.round(next72 * 10) / 10,
		elevationFt: elevM ? Math.round(elevM / FT_TO_M) : null,
		sky: daytimeSky(skyHours(g.properties.skyCover?.values ?? [], r.tz))
	};
}

// ---- SNOTEL (NRCS AWDB REST) ------------------------------------------

export async function fetchSnotel(stations: string[], tz = 'America/Denver'): Promise<Record<string, ObsPoint[]>> {
	if (!stations.length) return {};
	const now = nowLocalHour(tz);
	const begin = addHours(now, -24 * 4).replace('T', ' ');
	const end = addHours(now, 2).replace('T', ' ');
	const params = new URLSearchParams({
		stationTriplets: stations.join(','),
		elements: 'SNWD,WTEQ,TOBS',
		duration: 'HOURLY',
		beginDate: begin,
		endDate: end
	});
	const data = await getJson<
		{ stationTriplet: string; data: { stationElement: { elementCode: string }; values: { date: string; value: number | null }[] }[] }[]
	>(`https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data?${params}`);
	const out: Record<string, ObsPoint[]> = {};
	for (const st of data) out[st.stationTriplet] = snotelPoints(st.data);
	return out;
}

type SnotelElement = { stationElement: { elementCode: string }; values: { date: string; value: number | null }[] };

/** Which ObsPoint field each SNOTEL element fills. */
const SNOTEL_FIELD: Record<string, 'depth' | 'swe' | 'temp'> = { SNWD: 'depth', WTEQ: 'swe', TOBS: 'temp' };

/** Merge one station's element series into hourly points, oldest first. */
function snotelPoints(elements: SnotelElement[]): ObsPoint[] {
	const byT = new Map<string, ObsPoint>();
	for (const el of elements) {
		const field = SNOTEL_FIELD[el.stationElement.elementCode];
		if (!field) continue;
		for (const v of el.values) {
			const t = snotelTime(v.date);
			const p = byT.get(t) ?? { t, depth: null, swe: null, temp: null };
			// Snow depth sensors report spurious negatives on glitches; keep them as null.
			p[field] = field === 'depth' && v.value !== null && v.value < 0 ? null : v.value;
			byT.set(t, p);
		}
	}
	return [...byT.values()].sort((a, b) => parseLocal(a.t) - parseLocal(b.t));
}

// ---- Geocoding (add a resort) -----------------------------------------

export interface GeoResult {
	name: string;
	admin1: string | null;
	country: string | null;
	lat: number;
	lon: number;
	elevationFt: number | null;
	tz: string;
}

/** Kenosha Pass summit on US 285: the 285 route's open, windy stretch. */
const KENOSHA = { lat: 39.4136, lon: -105.7578 };

/** Peak gusts on Kenosha Pass per date (morning and afternoon), next 7 days. */
export async function fetchPassWind(): Promise<{ fetchedAt: string; byDate: Record<string, PassGust> }> {
	const params = new URLSearchParams({
		latitude: String(KENOSHA.lat),
		longitude: String(KENOSHA.lon),
		hourly: 'wind_gusts_10m',
		wind_speed_unit: 'mph',
		timezone: 'America/Denver',
		forecast_days: '7'
	});
	const r = await getJson<{ hourly: { time: string[]; wind_gusts_10m: (number | null)[] } }>(`https://api.open-meteo.com/v1/forecast?${params}`);
	return { fetchedAt: new Date().toISOString(), byDate: passGustByDate(r.hourly.time, r.hourly.wind_gusts_10m) };
}

export async function geocode(q: string): Promise<GeoResult[]> {
	const params = new URLSearchParams({ name: q, count: '8', language: 'en', format: 'json' });
	const r = await getJson<{
		results?: { name: string; admin1?: string; country?: string; latitude: number; longitude: number; elevation?: number; timezone: string }[];
	}>(`https://geocoding-api.open-meteo.com/v1/search?${params}`);
	return (r.results ?? []).map((x) => ({
		name: x.name,
		admin1: x.admin1 ?? null,
		country: x.country ?? null,
		lat: x.latitude,
		lon: x.longitude,
		elevationFt: x.elevation ? Math.round(x.elevation / FT_TO_M) : null,
		tz: x.timezone
	}));
}

// ---- ntfy ------------------------------------------------------------------

export async function sendNtfy(
	server: string,
	topic: string,
	msg: { title: string; body: string; tags?: string[]; priority?: number; click?: string }
): Promise<boolean> {
	if (!topic) return false;
	// JSON publishing: headers can't carry characters like ″, the JSON body can.
	const res = await fetch(server.replace(/\/$/, '') + '/', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			topic,
			title: msg.title,
			message: msg.body,
			tags: msg.tags ?? [],
			priority: msg.priority ?? 3,
			...(msg.click ? { click: msg.click } : {})
		})
	});
	return res.ok;
}

/** Closest active SNOTEL station to a point (for newly added resorts). */
export async function nearestSnotel(lat: number, lon: number): Promise<{ triplet: string; name: string; km: number } | null> {
	const params = new URLSearchParams({
		stationTriplets: '*:*:SNTL',
		returnForecastPointMetadata: 'false',
		returnReservoirMetadata: 'false',
		returnStationElements: 'false',
		activeOnly: 'true'
	});
	const list = await getJson<{ stationTriplet: string; name: string; latitude: number; longitude: number }[]>(
		`https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/stations?${params}`
	);
	const toRad = (x: number) => (x * Math.PI) / 180;
	let best: { triplet: string; name: string; km: number } | null = null;
	for (const s of list) {
		const dLat = toRad(s.latitude - lat);
		const dLon = toRad(s.longitude - lon);
		const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat)) * Math.cos(toRad(s.latitude)) * Math.sin(dLon / 2) ** 2;
		const km = 2 * 6371 * Math.asin(Math.sqrt(h));
		if (!best || km < best.km) best = { triplet: s.stationTriplet, name: s.name, km: Math.round(km) };
	}
	return best && best.km <= 30 ? best : null;
}

/**
 * One COtrip event feed, reduced to the events on our routes. Read as text and scanned, not
 * JSON-parsed whole: the winter-roads feed is ~1.7 MB of map geometry (see roads.ts).
 */
export async function fetchRoadFeed(feed: RoadFeed): Promise<RoadSnapshot> {
	const res = await fetch(COTRIP_API + feed, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
	if (!res.ok) throw new Error(`${res.status} ${res.statusText} for COtrip ${feed}`);
	return { feed, fetchedAt: new Date().toISOString(), events: parseRoadFeed(await res.text(), feed) };
}
