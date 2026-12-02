import { fail, redirect } from '@sveltejs/kit';
import { roleFor } from '#lib/core/access.ts';
import { AUTH_COOKIE, ownerCode, roleToken, viewerCode } from '#lib/server/auth.ts';

export function load({ locals }) {
	if (locals.role !== 'none') redirect(303, '/');
}

export const actions = {
	default: async ({ request, cookies, url }) => {
		const f = await request.formData();
		const entered = String(f.get('passcode') ?? '').trim();
		const role = roleFor(entered, ownerCode(), viewerCode());
		if (role === 'none') {
			// Slow down guessing. This is wall time, not CPU, so it's free on Workers.
			await new Promise((r) => setTimeout(r, 1500));
			return fail(401, { error: 'Wrong passcode' });
		}
		cookies.set(AUTH_COOKIE, await roleToken(role, entered), {
			path: '/',
			httpOnly: true,
			secure: url.protocol === 'https:',
			sameSite: 'lax',
			maxAge: 60 * 60 * 24 * 365
		});
		const next = url.searchParams.get('next') ?? '/';
		redirect(303, next.startsWith('/') && !next.startsWith('//') ? next : '/');
	}
};
