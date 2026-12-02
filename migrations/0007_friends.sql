-- Friend accounts: each friend signs in with their own invite code (only its hash is stored) and keeps
-- their own pinned resorts and passes. Deleting a row signs that friend out everywhere.
CREATE TABLE friends (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	name TEXT NOT NULL,
	code_hash TEXT NOT NULL UNIQUE,
	pins TEXT NOT NULL DEFAULT '[]',
	passes TEXT NOT NULL DEFAULT '[]',
	ticket_in REAL NOT NULL DEFAULT 4,
	created_at TEXT NOT NULL DEFAULT (datetime('now')),
	last_seen TEXT
);
