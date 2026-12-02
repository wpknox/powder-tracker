import { fail, redirect } from '@sveltejs/kit';
import { roleFor } from '#lib/core/access.ts';
import { AUTH_COOKIE, ownerCode, roleToken, viewerCode } from '#lib/server/auth.ts';
import { friendCookie, hashInvite, looksLikeInvite } from '#lib/core/friends.ts';
import { friendByCode } from '#lib/server/db.ts';

export function load({ locals }) {
	if (locals.role !== 'none') redirect(303, '/');
}

export const actions = {
	default: async ({ request, cookies, url }) => {
		const f = await request.formData();
		const entered = String(f.get('passcode') ?? '').trim();
		const role = roleFor(entered, ownerCode(), viewerCode());
		// A friend's invite code, if it isn't the owner or viewer passcode.
		const friend = role === 'none' && looksLikeInvite(entered) ? await friendByCode(await hashInvite(entered)) : null;
		if (role === 'none' && !friend) {
			// Slow down guessing. This is wall time, not CPU, so it's free on Workers.
			await new Promise((r) => setTimeout(r, 1500));
			return fail(401, { error: 'Wrong passcode' });
		}
		const token = friend ? await friendCookie(friend.id, friend.codeHash) : await roleToken(role as 'owner' | 'viewer', entered);
		cookies.set(AUTH_COOKIE, token, {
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
