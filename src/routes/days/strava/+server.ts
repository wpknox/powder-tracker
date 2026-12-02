// Strava OAuth for My days (owner-only, like the rest of /days).
//   ?connect=1          → off to Strava to approve read access to activities
//   ?code=…&state=…     → Strava sends you back here; store the tokens and run a first sync
import { redirect } from '@sveltejs/kit';
import { authorizeUrl, connectStrava, stravaConfigured, syncStrava } from '#lib/server/strava.ts';

const STATE_COOKIE = 'pt_strava_state';

export async function GET({ url, cookies }) {
	if (!stravaConfigured()) redirect(303, '/days?strava=unconfigured');
	if (url.searchParams.get('connect')) {
		const state = crypto.randomUUID();
		cookies.set(STATE_COOKIE, state, { path: '/days', httpOnly: true, sameSite: 'lax', secure: url.protocol === 'https:', maxAge: 600 });
		// Kit's redirect() refuses other sites, so answer the 303 directly.
		return new Response(null, { status: 303, headers: { location: authorizeUrl(url.origin, state) } });
	}
	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state');
	const expected = cookies.get(STATE_COOKIE);
	cookies.delete(STATE_COOKIE, { path: '/days' });
	if (url.searchParams.get('error') || !code || !state || state !== expected) redirect(303, '/days?strava=denied');
	let outcome = 'connected';
	try {
		await connectStrava(code);
		await syncStrava();
	} catch (e) {
		console.error('[strava] connect failed:', e instanceof Error ? e.message : e);
		outcome = 'failed';
	}
	redirect(303, `/days?strava=${outcome}`);
}
