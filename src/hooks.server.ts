import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { AUTH_COOKIE, passcode, passcodeToken } from '#lib/server/auth.ts';

const OPEN = ['/login', '/manifest.webmanifest', '/api/cron'];

export const handle: Handle = async ({ event, resolve }) => {
	const code = passcode();
	event.locals.authed = !code;
	if (code) {
		const cookie = event.cookies.get(AUTH_COOKIE);
		event.locals.authed = !!cookie && cookie === (await passcodeToken(code));
		const path = event.url.pathname;
		if (!event.locals.authed && !OPEN.some((p) => path === p || path.startsWith(p + '/'))) {
			if (path.startsWith('/api/')) return new Response('Unauthorized', { status: 401 });
			redirect(303, `/login?next=${encodeURIComponent(path + event.url.search)}`);
		}
	}
	return resolve(event);
};
