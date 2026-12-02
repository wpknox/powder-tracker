import { getResorts, getRoadSnaps } from '#lib/server/db.ts';
import { corridorIssues, liveEvents, roadsFetchedAt, ROAD_FEEDS } from '#lib/core/roads.ts';
import { routeRoads } from '#lib/core/drive.ts';

export async function load() {
	const [resorts, snaps] = await Promise.all([getResorts(), getRoadSnaps()]);
	const ids = resorts.map((r) => r.id);
	const byId = new Map(resorts.map((r) => [r.id, r]));
	return {
		fetchedAt: roadsFetchedAt(snaps),
		feeds: ROAD_FEEDS.map((f, i) => ({ feed: f, fetchedAt: snaps[i]?.fetchedAt ?? null })),
		issues: corridorIssues(ids, (id) => routeRoads(byId.get(id) ?? id), liveEvents(snaps, Date.now())),
		names: Object.fromEntries(resorts.map((r) => [r.id, r.name]))
	};
}
