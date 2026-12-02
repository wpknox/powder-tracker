import { env } from 'cloudflare:workers';
import { MIN_PASSCODE, type Role } from '#lib/core/access.ts';

export const AUTH_COOKIE = 'pt_auth';

/** The cookie value for a role. It changes when that role's passcode changes, which signs everyone out. */
export async function roleToken(role: Exclude<Role, 'none'>, passcode: string): Promise<string> {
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

/** The role a request's cookie carries. */
export async function roleFromCookie(cookie: string | undefined): Promise<Role> {
	if (!cookie) return 'none';
	const owner = ownerCode();
	if (owner.length >= MIN_PASSCODE && cookie === (await roleToken('owner', owner))) return 'owner';
	const viewer = viewerCode();
	if (viewer.length >= MIN_PASSCODE && viewer !== owner && cookie === (await roleToken('viewer', viewer))) return 'viewer';
	return 'none';
}
