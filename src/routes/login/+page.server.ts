import { fail, redirect } from '@sveltejs/kit';
import { AUTH_COOKIE, passcode, passcodeToken } from '#lib/server/auth.ts';

export function load() {
	if (!passcode()) redirect(303, '/');
}

export const actions = {
	default: async ({ request, cookies, url }) => {
		const code = passcode();
		const f = await request.formData();
		if (!code || String(f.get('passcode') ?? '') !== code) return fail(401, { error: 'Wrong passcode' });
		cookies.set(AUTH_COOKIE, await passcodeToken(code), {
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
