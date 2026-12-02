import { fail } from '@sveltejs/kit';
import { db, getResorts, getStates } from '#lib/server/db.ts';
import { nowLocalHour } from '#lib/core/time.ts';
import type { DaySummary, Range } from '#lib/core/types.ts';

interface SavedRow {
	id: number;
	kind: 'snapshot' | 'trip';
	resort_id: string;
	title: string | null;
	note: string | null;
	start_date: string | null;
	end_date: string | null;
	payload: string | null;
	created_at: string;
}

export async function load() {
	const [rows, resorts, states] = await Promise.all([
		db().prepare('SELECT * FROM saved ORDER BY created_at DESC').all<SavedRow>(),
		getResorts(),
		getStates()
	]);
	const today = nowLocalHour('America/Denver').slice(0, 10);
	const stations = new Map(resorts.map((r) => [r.id, r.snotel[0] ?? null]));
	const obs = await db()
		.prepare('SELECT station, date, new_in FROM obs_daily WHERE date >= ?')
		.bind(rows.results.reduce((m, r) => (r.start_date && r.start_date < m ? r.start_date : m), today.slice(0, 8) + '01'))
		.all<{ station: string; date: string; new_in: number | null }>();
	const measured = (resortId: string) => {
		const st = stations.get(resortId);
		return Object.fromEntries(obs.results.filter((o) => o.station === st).map((o) => [o.date, o.new_in]));
	};
	const items = rows.results.map((r) => {
		const resort = resorts.find((x) => x.id === r.resort_id) ?? null;
		const now = states[r.resort_id]?.summary ?? null;
		let snapshot: { days: DaySummary[]; next72: Range; fetchedAt: string } | null = null;
		if (r.payload) {
			try {
				snapshot = JSON.parse(r.payload);
			} catch {
				snapshot = null;
			}
		}
		return {
			id: r.id,
			kind: r.kind,
			note: r.note,
			start: r.start_date,
			end: r.end_date,
			createdAt: r.created_at.replace(' ', 'T') + 'Z',
			resort: resort ? { id: resort.id, name: resort.name } : { id: r.resort_id, name: r.resort_id },
			nowDays: now?.days.map((d) => ({ date: d.date, snow: d.snow, overnight: d.overnight, day: d.day, lo: d.lo, hi: d.hi, lowConfidence: d.lowConfidence })) ?? [],
			snapshot: snapshot
				? { fetchedAt: snapshot.fetchedAt, next72: snapshot.next72, days: snapshot.days.map((d) => ({ date: d.date, snow: d.snow })) }
				: null,
			measured: measured(r.resort_id)
		};
	});
	return { items, today };
}

export const actions = {
	delete: async ({ request }) => {
		const id = Number((await request.formData()).get('id'));
		if (!id) return fail(400, { error: 'Missing id' });
		await db().prepare('DELETE FROM saved WHERE id = ?').bind(id).run();
		return { ok: true };
	},
	note: async ({ request }) => {
		const f = await request.formData();
		const id = Number(f.get('id'));
		const note = String(f.get('note') ?? '').slice(0, 500);
		await db().prepare('UPDATE saved SET note = ? WHERE id = ?').bind(note || null, id).run();
		return { ok: true };
	}
};
