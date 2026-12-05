import { fail } from '@sveltejs/kit';
import { db, getConditions, getGroups, getPassAccess, getPassWind, withFriendPins, getResorts, getRoadSnaps, getSettings, getStates } from '#lib/server/db.ts';
import { corridorIssues, liveEvents, roadsFetchedAt } from '#lib/core/roads.ts';
import { bluebirdDates } from '#lib/core/mountain.ts';
import { routeRoads } from '#lib/core/drive.ts';
import { accessTag, type Access } from '#lib/core/passes.ts';
import { bestPerResort, weekendDates, weekendPicks, windowSnow } from '#lib/core/recommend.ts';
import { nowLocalHour, nowLocalMinutes, weekendDays } from '#lib/core/time.ts';

const HOME_TZ = 'America/Denver';

export async function load({ locals }) {
	const [allResorts, groups, states, settings, roadSnaps] = await Promise.all([getResorts(), getGroups(), getStates(), getSettings(), getRoadSnaps()]);
	// A friend sees their own pins and gets picks for their own passes.
	const friend = locals.friend;
	const resorts = friend ? withFriendPins(allResorts, friend.pins) : allResorts;
	const nowHour = nowLocalHour(HOME_TZ);
	const summaries = Object.fromEntries(resorts.map((r) => [r.id, states[r.id]?.summary ?? null]));
	const live = liveEvents(roadSnaps, Date.now());
	// Custom resorts carry their route choice, so look segments up by the resort, not just its id.
	const byId = new Map(resorts.map((r) => [r.id, r]));
	const segsFor = (id: string) => routeRoads(byId.get(id) ?? id);
	const conds = await getConditions(resorts, states, nowHour.slice(0, 10));
	// Passes are personal (they show days skied): the owner's picks count theirs, a friend's their own, viewers none.
	const owner = locals.role === 'owner';
	let access: Record<string, Access | null> = {};
	if (owner) access = await getPassAccess(resorts, settings.passes, nowHour.slice(0, 10));
	else if (friend) access = await getPassAccess(resorts, friend.passes, nowHour.slice(0, 10), false);
	const ticketIn = friend ? friend.ticketIn : settings.ticketIn;
	const groupName = (id: number) => groups.find((g) => g.id === id)?.name ?? 'pass';
	const extra = { live, conds, access, ticketIn, groupName, wind: await getPassWind(), nowMin: nowLocalMinutes(HOME_TZ) };
	const best = bestPerResort(resorts, summaries, settings, nowHour, 'soon', extra);
	// The weekend over both days, and each day on its own (Sat / Sun chips).
	const { both: bestWeekend, byDay: bestByDay } = weekendPicks(resorts, summaries, settings, nowHour, extra);
	// Bluebird: NWS says mostly clear on a day with fresh snow.
	for (const r of resorts) {
		const s = summaries[r.id];
		const blue = s ? bluebirdDates(s.days, states[r.id]?.nws?.sky) : [];
		const picks = [best[r.id], bestWeekend[r.id], ...Object.values(bestByDay).map((d) => d[r.id])];
		for (const b of picks) if (b) b.bluebird = blue.includes(b.date);
	}
	const anyDays = Object.values(summaries).find((s) => s?.days.length)?.days ?? [];
	const weekend = weekendDates(nowHour, anyDays);
	const weekendDayList = weekendDays(nowHour, anyDays);
	const fetched = Object.values(summaries)
		.map((s) => s?.fetchedAt)
		.filter((x): x is string => !!x)
		.sort((a, b) => a.localeCompare(b));
	return {
		resorts,
		groups,
		// Only what the cards need; the detail page loads the full forecast.
		cards: Object.fromEntries(
			resorts.map((r) => {
				const s = summaries[r.id];
				const o = states[r.id]?.obs;
				return [
					r.id,
					{
						summary: s ? { chairs: s.chairs, weekendChairs: s.weekendChairs ?? null, next72: s.next72, next48: s.next48, snowingNow: s.snowingNow } : null,
						weekendSnow: s ? windowSnow(s.days, weekend) : null,
						// One weekend day at a time, for the Sat / Sun chips.
						daySnow: Object.fromEntries(weekendDayList.map((d) => [d, s ? windowSnow(s.days, [d]) : null])),
						obs: o ? { new24: o.new24, new72: o.new72 } : null,
						// Dump board: forecast snow over the next 7 days.
						next7: s ? Math.round(s.days.slice(0, 7).reduce((a, d) => a + d.snow, 0) * 10) / 10 : null,
						pass: accessTag(access[r.id], groupName)
					}
				];
			})
		),
		best,
		bestWeekend,
		bestByDay,
		weekend,
		weekendDays: weekendDayList,
		nowHour,
		oldestFetch: fetched[0] ?? null,
		newestFetch: fetched[fetched.length - 1] ?? null,
		hasData: fetched.length > 0,
		roads: {
			fetchedAt: roadsFetchedAt(roadSnaps),
			// Road conditions (icy, snow packed) are long lists; the banner shows only the rest.
			issues: corridorIssues(
				resorts.map((r) => r.id),
				segsFor,
				live.filter((e) => e.kind !== 'condition')
			).slice(0, 12),
			conditions: corridorIssues(
				resorts.map((r) => r.id),
				segsFor,
				live.filter((e) => e.kind === 'condition')
			).slice(0, 12)
		}
	};
}

export const actions = {
	pin: async ({ request }) => {
		const f = await request.formData();
		const id = String(f.get('id') ?? '');
		const pinned = f.get('pinned') === '1';
		if (!id) return fail(400, { error: 'Missing resort' });
		if (pinned) {
			// New pins go to the bottom of the pinned list.
			await db()
				.prepare('UPDATE resorts SET pinned = 1, sort_order = (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM resorts WHERE pinned = 1) WHERE id = ?')
				.bind(id)
				.run();
		} else {
			await db().prepare('UPDATE resorts SET pinned = 0 WHERE id = ?').bind(id).run();
		}
		return { ok: true };
	}
};
