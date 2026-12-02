import { error, redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { access } from '#lib/core/access.ts';
import { AUTH_COOKIE, isLocalHost, ownerCode, ownerCodeOk, sessionFromCookie } from '#lib/server/auth.ts';
import { touchFriend } from '#lib/server/db.ts';

export const handle: Handle = async ({ event, resolve }) => {
	const path = event.url.pathname;

	if (!ownerCode() && isLocalHost(event.url.hostname)) {
		// Local dev without a passcode: open, as the owner.
		event.locals.role = 'owner';
		event.locals.friend = null;
	} else if (!ownerCodeOk() && path !== '/api/cron') {
		// Deployed without a (long enough) passcode: fail closed rather than serve your data to anyone.
		return new Response(
			'Powder Tracker is locked: set a passcode of 12+ characters with `npx wrangler secret put APP_PASSCODE`.',
			{ status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } }
		);
	} else {
		const s = await sessionFromCookie(event.cookies.get(AUTH_COOKIE));
		event.locals.role = s.role;
		event.locals.friend = s.friend;
		if (s.friend) await touchFriend(s.friend);
	}

	const decision = access(path, event.request.method, event.locals.role);
	if (decision === 'login') redirect(303, `/login?next=${encodeURIComponent(path + event.url.search)}`);
	if (decision === 'unauthorized') return new Response('Unauthorized', { status: 401 });
	if (decision === 'forbidden') {
		if (path.startsWith('/api/') || event.request.method !== 'GET') return new Response('Forbidden', { status: 403 });
		error(403, 'This page is only for the owner.');
	}

	const response = await resolve(event);
	// Private app: keep it out of search engines and other sites' frames.
	response.headers.set('X-Robots-Tag', 'noindex, nofollow');
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('Referrer-Policy', 'same-origin');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	return response;
};
