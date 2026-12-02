import { getResorts, getRoadLog, getRoadSnaps } from '#lib/server/db.ts';
import { seasonStart } from '#lib/core/passes.ts';
import { corridorIssues, liveEvents, roadHistory, roadsFetchedAt, ROAD_FEEDS } from '#lib/core/roads.ts';
import { routeRoads } from '#lib/core/drive.ts';

export async function load() {
	const since = seasonStart(new Date().toISOString().slice(0, 10));
	const [resorts, snaps, log] = await Promise.all([getResorts(), getRoadSnaps(), getRoadLog(since)]);
	const ids = resorts.map((r) => r.id);
	const byId = new Map(resorts.map((r) => [r.id, r]));
	return {
		fetchedAt: roadsFetchedAt(snaps),
		feeds: ROAD_FEEDS.map((f, i) => ({ feed: f, fetchedAt: snaps[i]?.fetchedAt ?? null })),
		issues: corridorIssues(ids, (id) => routeRoads(byId.get(id) ?? id), liveEvents(snaps, Date.now())),
		history: roadHistory(log),
		names: Object.fromEntries(resorts.map((r) => [r.id, r.name]))
	};
}
