-- Powder Tracker schema. Forecast runs are stored as one JSON blob per resort
-- per run (not one row per hour) to stay far under D1's free write limit.

CREATE TABLE resorts (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	region TEXT NOT NULL DEFAULT '',
	lat REAL NOT NULL,
	lon REAL NOT NULL,
	base_ft INTEGER NOT NULL,
	summit_ft INTEGER NOT NULL,
	forecast_ft INTEGER NOT NULL,
	snotel TEXT NOT NULL DEFAULT '[]',
	drive_min INTEGER NOT NULL DEFAULT 120,
	acres INTEGER NOT NULL DEFAULT 2000,
	crowd REAL NOT NULL DEFAULT 0.5,
	ratio_adj REAL NOT NULL DEFAULT 1.0,
	pinned INTEGER NOT NULL DEFAULT 0,
	sort_order INTEGER NOT NULL DEFAULT 0,
	report_url TEXT,
	cams_url TEXT,
	caic_url TEXT,
	nws_grid TEXT,
	custom INTEGER NOT NULL DEFAULT 0,
	tz TEXT NOT NULL DEFAULT 'America/Denver',
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE groups (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	name TEXT NOT NULL,
	sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE resort_groups (
	resort_id TEXT NOT NULL REFERENCES resorts(id) ON DELETE CASCADE,
	group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
	PRIMARY KEY (resort_id, group_id)
);

-- Deterministic model runs (HRRR / ECMWF / GFS), one blob per resort per run.
CREATE TABLE forecast_runs (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	resort_id TEXT NOT NULL,
	fetched_at TEXT NOT NULL,
	payload TEXT NOT NULL
);
CREATE INDEX idx_forecast_runs ON forecast_runs (resort_id, fetched_at DESC);

-- Latest ensemble percentiles per resort.
CREATE TABLE ensemble_runs (
	resort_id TEXT PRIMARY KEY,
	fetched_at TEXT NOT NULL,
	payload TEXT NOT NULL
);

-- What the app reads: precomputed summary, NWS second opinion, SNOTEL obs.
CREATE TABLE resort_state (
	resort_id TEXT PRIMARY KEY,
	summary TEXT,
	nws TEXT,
	obs TEXT,
	updated_at TEXT
);

-- Measured snow per SNOTEL station per ski day (new snow 6 am → 6 am).
CREATE TABLE obs_daily (
	station TEXT NOT NULL,
	date TEXT NOT NULL,
	new_in REAL,
	depth_in REAL,
	swe_in REAL,
	PRIMARY KEY (station, date)
);

-- What each forecast said about each day, captured at 6 am, for forecast vs reality.
CREATE TABLE forecast_daily (
	resort_id TEXT NOT NULL,
	date TEXT NOT NULL,
	lead_days INTEGER NOT NULL,
	snow_in REAL,
	overnight_in REAL,
	lo_in REAL,
	hi_in REAL,
	PRIMARY KEY (resort_id, date, lead_days)
);

CREATE TABLE alerts_sent (
	key TEXT PRIMARY KEY,
	sent_at TEXT NOT NULL,
	title TEXT,
	body TEXT,
	value REAL,
	ok INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE settings (
	key TEXT PRIMARY KEY,
	value TEXT NOT NULL
);

-- Saved things: forecast snapshots ('snapshot') and trip watches ('trip').
CREATE TABLE saved (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	kind TEXT NOT NULL,
	resort_id TEXT,
	title TEXT,
	note TEXT,
	start_date TEXT,
	end_date TEXT,
	payload TEXT,
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE ski_days (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	date TEXT NOT NULL,
	resort_id TEXT,
	rating INTEGER,
	note TEXT,
	vertical_ft INTEGER,
	runs INTEGER,
	lifts INTEGER,
	top_mph REAL,
	distance_mi REAL,
	duration_min INTEGER,
	conditions TEXT,
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE ski_segments (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	day_id INTEGER NOT NULL REFERENCES ski_days(id) ON DELETE CASCADE,
	kind TEXT NOT NULL,
	start TEXT,
	end TEXT,
	vertical_ft INTEGER,
	top_mph REAL,
	distance_mi REAL
);
CREATE INDEX idx_ski_segments ON ski_segments (day_id);
