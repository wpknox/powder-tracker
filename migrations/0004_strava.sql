-- Ski days imported from Strava carry the activity id, so a re-sync never duplicates them.
ALTER TABLE ski_days ADD COLUMN strava_id TEXT;
CREATE UNIQUE INDEX idx_ski_days_strava ON ski_days (strava_id) WHERE strava_id IS NOT NULL;
