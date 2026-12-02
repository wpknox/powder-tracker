import { fail } from '@sveltejs/kit';
import { db, getGroups, getResorts } from '#lib/server/db.ts';
import { geocode, nearestSnotel } from '#lib/server/sources.ts';
import { runStage, BATCHES } from '#lib/server/ingest.ts';

export async function load() {
	const [resorts, groups] = await Promise.all([getResorts(), getGroups()]);
	return { resorts, groups };
}

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const int = (f: FormData, k: string, min: number, max: number) => {
	const n = Math.round(Number(f.get(k)));
	return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

export const actions = {
	// The full pinned list in order. Pin, unpin and reorder all send it, so the latest save wins.
	order: async ({ request }) => {
		const ids = [...new Set((await request.formData()).getAll('id').map(String))];
		await db().batch([
			db().prepare('UPDATE resorts SET pinned = 0 WHERE pinned = 1'),
			...ids.map((id, i) => db().prepare('UPDATE resorts SET pinned = 1, sort_order = ? WHERE id = ?').bind(i + 1, id))
		]);
		return { ok: true };
	},
	update: async ({ request }) => {
		const f = await request.formData();
		const id = str(f, 'id');
		const base = int(f, 'base_ft', 0, 15000);
		const summit = int(f, 'summit_ft', 0, 16000);
		const fcst = int(f, 'forecast_ft', 0, 16000);
		const drive = int(f, 'drive_min', 0, 1440);
		if (base === null || summit === null || fcst === null || drive === null) return fail(400, { error: 'Check the elevations and drive time.' });
		const snotel = str(f, 'snotel')
			.split(/[\s,]+/)
			.filter((s) => /^\d+:[A-Z]{2}:SNTL$/.test(s));
		const crowd = Math.min(1, Math.max(0, Number(f.get('crowd')) || 0));
		const ratio = Math.min(2, Math.max(0.5, Number(f.get('ratio_adj')) || 1));
		const url = (k: string) => {
			const v = str(f, k);
			return /^https?:\/\//.test(v) ? v : null;
		};
		await db()
			.prepare(
				`UPDATE resorts SET name = ?, region = ?, base_ft = ?, summit_ft = ?, forecast_ft = ?, drive_min = ?, acres = ?, crowd = ?, ratio_adj = ?, snotel = ?, report_url = ?, cams_url = ? WHERE id = ?`
			)
			.bind(
				str(f, 'name') || id,
				str(f, 'region'),
				base,
				summit,
				fcst,
				drive,
				int(f, 'acres', 0, 20000) ?? 2000,
				crowd,
				ratio,
				JSON.stringify(snotel),
				url('report_url'),
				url('cams_url'),
				id
			)
			.run();
		const groups = f.getAll('group').map(Number).filter(Number.isFinite);
		await db().batch([
			db().prepare('DELETE FROM resort_groups WHERE resort_id = ?').bind(id),
			...groups.map((g) => db().prepare('INSERT OR IGNORE INTO resort_groups (resort_id, group_id) VALUES (?, ?)').bind(id, g))
		]);
		return { saved: id };
	},
	addGroup: async ({ request }) => {
		const name = str(await request.formData(), 'name').slice(0, 30);
		if (!name) return fail(400, { error: 'Name the group' });
		await db().prepare('INSERT INTO groups (name, sort_order) VALUES (?, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM groups))').bind(name).run();
		return { ok: true };
	},
	renameGroup: async ({ request }) => {
		const f = await request.formData();
		const name = str(f, 'name').slice(0, 30);
		if (!name) return fail(400, { error: 'Name the group' });
		await db().prepare('UPDATE groups SET name = ? WHERE id = ?').bind(name, Number(f.get('id'))).run();
		return { ok: true };
	},
	deleteGroup: async ({ request }) => {
		const id = Number((await request.formData()).get('id'));
		await db().batch([db().prepare('DELETE FROM resort_groups WHERE group_id = ?').bind(id), db().prepare('DELETE FROM groups WHERE id = ?').bind(id)]);
		return { ok: true };
	},
	search: async ({ request }) => {
		const q = str(await request.formData(), 'q');
		if (q.length < 2) return fail(400, { error: 'Type a resort or town name' });
		try {
			return { results: await geocode(q), q };
		} catch {
			return fail(502, { error: 'Search is unavailable right now' });
		}
	},
	add: async ({ request }) => {
		const f = await request.formData();
		const name = str(f, 'name');
		const lat = Number(f.get('lat'));
		const lon = Number(f.get('lon'));
		const base = int(f, 'base_ft', 0, 15000);
		const summit = int(f, 'summit_ft', 0, 16000);
		if (!name || !Number.isFinite(lat) || !Number.isFinite(lon) || base === null || summit === null || summit <= base) {
			return fail(400, { error: 'Need a name, location, and a summit above the base.' });
		}
		const id =
			name
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, '-')
				.replace(/^-|-$/g, '')
				.slice(0, 30) || 'resort';
		const exists = await db().prepare('SELECT 1 FROM resorts WHERE id = ?').bind(id).first();
		const finalId = exists ? `${id}-${Date.now().toString(36).slice(-4)}` : id;
		const fcst = Math.round(base + (summit - base) * (2 / 3));
		const station = await nearestSnotel(lat, lon).catch(() => null);
		await db()
			.prepare(
				`INSERT INTO resorts (id, name, region, lat, lon, base_ft, summit_ft, forecast_ft, snotel, drive_min, acres, crowd, pinned, sort_order, custom, tz, caic_url)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM resorts WHERE pinned = 1), 1, ?, ?)`
			)
			.bind(
				finalId,
				name,
				str(f, 'region'),
				lat,
				lon,
				base,
				summit,
				fcst,
				JSON.stringify(station ? [station.triplet] : []),
				int(f, 'drive_min', 0, 1440) ?? 180,
				int(f, 'acres', 0, 20000) ?? 2000,
				0.4,
				str(f, 'tz') || 'America/Denver',
				'https://avalanche.state.co.us/'
			)
			.run();
		// Fetch its forecast right away (its batch only).
		const all = (await getResorts()).sort((a, b) => a.id.localeCompare(b.id));
		const batch = all.findIndex((r) => r.id === finalId) % BATCHES;
		await runStage('forecast', batch);
		await runStage('ensemble', batch);
		return { added: finalId, station: station ? `${station.name} (${station.km} km)` : null };
	},
	remove: async ({ request }) => {
		const id = str(await request.formData(), 'id');
		await db().batch([
			db().prepare('DELETE FROM resort_groups WHERE resort_id = ?').bind(id),
			db().prepare('DELETE FROM resort_state WHERE resort_id = ?').bind(id),
			db().prepare('DELETE FROM forecast_runs WHERE resort_id = ?').bind(id),
			db().prepare('DELETE FROM ensemble_runs WHERE resort_id = ?').bind(id),
			db().prepare('DELETE FROM resorts WHERE id = ?').bind(id)
		]);
		return { removed: id };
	}
};
