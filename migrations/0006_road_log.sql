-- Every closure, chain law, traction law and incident COtrip reported on the watched routes, with when
-- we first and last saw it: the record for checking drive.ts's delay guesses, and the season summary on /roads.
CREATE TABLE road_log (
	id TEXT PRIMARY KEY,
	kind TEXT NOT NULL,
	route TEXT NOT NULL,
	dir TEXT,
	mp_lo REAL,
	mp_hi REAL,
	title TEXT,
	first_seen TEXT NOT NULL,
	last_seen TEXT NOT NULL
);
CREATE INDEX road_log_seen ON road_log (first_seen);
