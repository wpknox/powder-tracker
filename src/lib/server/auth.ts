import { env } from 'cloudflare:workers';
import { MIN_PASSCODE, type Role } from '#lib/core/access.ts';
import { friendCookie, friendIdFrom } from '#lib/core/friends.ts';
import { getFriendAuth, type Friend } from './db';

export const AUTH_COOKIE = 'pt_auth';

/** The cookie value for a role. It changes when that role's passcode changes, which signs everyone out. */
export async function roleToken(role: 'owner' | 'viewer', passcode: string): Promise<string> {
	const data = new TextEncoder().encode(`powder-tracker:${role}:${passcode}`);
	const hash = await crypto.subtle.digest('SHA-256', data);
	return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The owner's passcode (secret APP_PASSCODE). Required everywhere but localhost. */
export const ownerCode = () => (env.APP_PASSCODE ?? '').trim();
/** Optional read-only passcode for friends (secret VIEWER_PASSCODE). */
export const viewerCode = () => (env.VIEWER_PASSCODE ?? '').trim();

/** Local dev with no passcode set runs open; anywhere else it refuses to serve. */
export const isLocalHost = (hostname: string) => hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';

export const ownerCodeOk = () => ownerCode().length >= MIN_PASSCODE;

/** Who a request's cookie says it is: owner, viewer, a friend (with their row), or nobody. */
export async function sessionFromCookie(cookie: string | undefined): Promise<{ role: Role; friend: Friend | null }> {
	const friendId = cookie ? friendIdFrom(cookie) : null;
	if (cookie && friendId !== null) {
		const f = await getFriendAuth(friendId);
		if (f && cookie === (await friendCookie(friendId, f.codeHash))) return { role: 'friend', friend: f.friend };
		return { role: 'none', friend: null };
	}
	return { role: await roleFromCookie(cookie), friend: null };
}

/** The role a request's cookie carries (owner or viewer passcode cookies). */
export async function roleFromCookie(cookie: string | undefined): Promise<Role> {
	if (!cookie) return 'none';
	const owner = ownerCode();
	if (owner.length >= MIN_PASSCODE && cookie === (await roleToken('owner', owner))) return 'owner';
	const viewer = viewerCode();
	if (viewer.length >= MIN_PASSCODE && viewer !== owner && cookie === (await roleToken('viewer', viewer))) return 'viewer';
	return 'none';
}
