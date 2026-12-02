// Shared shapes used by the server (ingest) and the UI.

export interface Resort {
	id: string;
	name: string;
	region: string;
	lat: number;
	lon: number;
	base_ft: number;
	summit_ft: number;
	/** Elevation the forecast is requested at (about 2/3 of the way up). */
	forecast_ft: number;
	/** SNOTEL station triplets, e.g. "602:CO:SNTL". The first is the primary station. */
	snotel: string[];
	/** Drive time from home, minutes. */
	drive_min: number;
	acres: number;
	/** 0..1 — how hard this resort gets hit by Front Range crowds on a powder day. */
	crowd: number;
	/** Per-resort multiplier on the snow ratio, tuned against SNOTEL over time. */
	ratio_adj: number;
	pinned: boolean;
	sort_order: number;
	report_url: string | null;
	cams_url: string | null;
	caic_url: string | null;
	custom: boolean;
	/** Custom resorts: the route from Denver ("i70:195", "us40", "us285", "canyon"), see drive.ts. */
	route: string | null;
	tz: string;
	groups: number[];
}

export interface Group {
	id: number;
	name: string;
	sort_order: number;
}

/** One model's hourly series at a resort. Index 0 = blob.start (local time). */
export interface ModelSeries {
	/** Open-Meteo snowfall, cm (their fixed 7:1 ratio). */
	omSnowCm: (number | null)[];
	/** Liquid precipitation, mm. */
	precipMm: (number | null)[];
	tempC: (number | null)[];
	gustKmh: (number | null)[];
	/** Freezing level height, m. */
	fzlM: (number | null)[];
}

export type ModelKey = 'hrrr' | 'ecmwf' | 'gfs';

export interface ForecastBlob {
	v: 1;
	fetchedAt: string; // ISO UTC
	tz: string;
	/** Local ISO hour of index 0, "YYYY-MM-DDTHH:00". */
	start: string;
	models: Partial<Record<ModelKey, ModelSeries>>;
}

/** Percentiles (inches, Open-Meteo 7:1 basis) of each ensemble window. */
export interface EnsembleBlob {
	v: 1;
	fetchedAt: string;
	model: string;
	members: number;
	/** keyed by window id: "d:2026-12-02", "on:2026-12-02", "day:2026-12-02", "h72", "h48" */
	windows: Record<string, { p10: number; p50: number; p90: number }>;
	/** start hour of rolling windows (local) */
	start: string;
}

/** One processed hour (our snow ratio applied, blended across models). */
export interface Hour {
	t: string; // local "YYYY-MM-DDTHH:00"
	snowIn: number;
	omSnowIn: number;
	tempF: number | null;
	gustMph: number | null;
	fzlFt: number | null;
	precipIn: number;
	src: ModelKey | null;
}

export interface DaySummary {
	date: string; // YYYY-MM-DD
	snow: number; // calendar-day total, inches
	lo: number | null;
	hi: number | null;
	/** Overnight before this date (4 pm prior day – 6 am): what you ski at first chair. */
	overnight: number;
	onLo: number | null;
	onHi: number | null;
	/** Daytime 6 am – 4 pm: refills while you ski. */
	day: number;
	dayLo: number | null;
	dayHi: number | null;
	hiF: number | null;
	loF: number | null;
	/** Mean temperature while snowing (F), for snow quality. */
	snowTempF: number | null;
	gustMph: number | null;
	/** Highest snow level during precip (≈ freezing level − 1,000 ft), ft. */
	fzlFt: number | null;
	rainRisk: boolean;
	src: ModelKey | 'mix' | null;
	/** Beyond ~day 7 single-model numbers are noise. */
	lowConfidence: boolean;
}

export interface Chair {
	start: string; // local hour
	snow: number;
	level: 0 | 1 | 2 | 3;
}

export interface Range {
	mid: number;
	lo: number;
	hi: number;
}

export interface Summary {
	v: 1;
	builtAt: string;
	fetchedAt: string;
	ensembleAt: string | null;
	tz: string;
	nowHour: string;
	days: DaySummary[];
	chairs: Chair[];
	/** Fri–Sun of the coming weekend, 12 six-hour chairs. Missing in summaries built before 2026-12-01. */
	weekendChairs?: Chair[];
	next24: Range;
	next48: Range;
	next72: Range;
	/** Model spread for the 72 h total (for the comparison toggle). */
	models72: Partial<Record<ModelKey, number>>;
	snowingNow: boolean;
}

export interface NwsSummary {
	fetchedAt: string;
	gridUrl: string;
	/** inches per local date */
	days: Record<string, number>;
	next72: number;
	elevationFt: number | null;
	/** NWS daytime (9 am–3 pm) mean sky cover per local date, %. Missing in summaries from before 2026-12-02. */
	sky?: Record<string, number>;
}

export interface ObsSummary {
	fetchedAt: string;
	station: string;
	latestHour: string | null;
	depthIn: number | null;
	sweIn: number | null;
	tempF: number | null;
	new24: number | null;
	new72: number | null;
	/** 4 pm–6 am new snow ending this morning. */
	overnight: number | null;
	/** hourly depth for the last ~72h, for the sparkline */
	depthSeries: { t: string; d: number | null }[];
}

export interface Settings {
	homeLabel: string;
	/** How many inches an extra hour of driving costs you. */
	inchesPerDriveHour: number;
	/** When you want to arrive at the resort, local "HH:MM". Leave times are worked back from it. */
	arriveBy: string;
	/** When you usually leave the resort, local "HH:MM", for the drive home. */
	leaveResortAt: string;
	/** Your passes: Organize groups that are a pass, each unlimited (days null) or N days. Empty = ignore passes. */
	passes: { group: number; days: number | null }[];
	/** What a lift ticket costs you, in inches of snow (off-pass resorts are ranked lower by this). */
	ticketIn: number;
	ntfyTopic: string;
	ntfyServer: string;
	alertForecastIn: number;
	alertForecastLowIn: number;
	alertObsIn: number;
	digest: boolean;
	alertsEnabled: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
	homeLabel: 'Home',
	inchesPerDriveHour: 2,
	arriveBy: '08:30',
	leaveResortAt: '15:30',
	passes: [],
	ticketIn: 4,
	ntfyTopic: '',
	ntfyServer: 'https://ntfy.sh',
	alertForecastIn: 6,
	alertForecastLowIn: 3,
	alertObsIn: 4,
	digest: true,
	alertsEnabled: true
};
