import { error, fail, redirect } from '@sveltejs/kit';
import { getGroups, getResorts, updateFriendPrefs } from '#lib/server/db.ts';
import { AUTH_COOKIE } from '#lib/server/auth.ts';
import type { PassRule } from '#lib/core/passes.ts';

// A friend's own settings: their pinned resorts and passes. Only friends reach this (access.ts).
export async function load({ locals }) {
	const f = locals.friend;
	if (!f) error(403, 'This page is for friends signed in with their own code.');
	const [resorts, groups] = await Promise.all([getResorts(), getGroups()]);
	return {
		me: { name: f.name, pins: f.pins, passes: f.passes, ticketIn: f.ticketIn },
		resorts: resorts.map((r) => ({ id: r.id, name: r.name, region: r.region })),
		groups
	};
}

const num = (v: FormDataEntryValue | null, min: number, max: number, dflt: number) => {
	const n = Number(v);
	return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};

export const actions = {
	// One resort, from the star on a card or a resort page.
	pin: async ({ request, locals }) => {
		const f = locals.friend;
		if (!f) return fail(403);
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		if (!(await getResorts()).some((r) => r.id === id)) return fail(400, { error: 'Unknown resort' });
		const pins = f.pins.filter((p) => p !== id);
		if (form.get('pinned') === '1') pins.push(id);
		await updateFriendPrefs(f.id, { pins });
		return { ok: true };
	},
	save: async ({ request, locals }) => {
		const f = locals.friend;
		if (!f) return fail(403);
		const form = await request.formData();
		const known = new Set((await getResorts()).map((r) => r.id));
		// Keep the existing order for resorts still pinned; new ones go to the end.
		const checked = new Set(form.getAll('pin').map(String).filter((id) => known.has(id)));
		const pins = [...f.pins.filter((p) => checked.has(p)), ...[...checked].filter((p) => !f.pins.includes(p))];
		const passes = (await getGroups()).flatMap((g): PassRule[] => {
			const kind = String(form.get(`pass_${g.id}`) ?? '');
			if (kind === 'unlimited') return [{ group: g.id, days: null }];
			if (kind === 'days') return [{ group: g.id, days: Math.round(num(form.get(`passDays_${g.id}`), 1, 365, 3)) }];
			return [];
		});
		await updateFriendPrefs(f.id, { pins, passes, ticketIn: num(form.get('ticketIn'), 0, 30, 4) });
		return { saved: true };
	},
	signout: async ({ cookies }) => {
		cookies.delete(AUTH_COOKIE, { path: '/' });
		redirect(303, '/login');
	}
};
