// Who may do what. The app has one owner and, optionally, read-only viewers (friends).
// - owner: everything. Signs in with APP_PASSCODE.
// - viewer: reads forecasts only. Signs in with VIEWER_PASSCODE. Never sees personal pages
//   (Saved, My days, Alerts with the ntfy topic, Organize) and can't change anything.
// - friend: a viewer with their own invite code, who may also change their own pins and passes (/me).
// - none: not signed in. Only the login page and the cron hook.

export type Role = 'owner' | 'viewer' | 'friend' | 'none';
export type Decision = 'allow' | 'login' | 'unauthorized' | 'forbidden';

/** Passcodes shorter than this are refused, so the login can't be guessed quickly. */
export const MIN_PASSCODE = 12;

/** Reachable without signing in. /api/cron has its own per-isolate token. */
const PUBLIC = ['/login', '/manifest.webmanifest', '/robots.txt', '/api/cron'];
/** What a viewer may read (GET only). */
const VIEWER = ['/resort', '/obs', '/help', '/roads', '/glance'];

const under = (path: string, base: string) => path === base || path.startsWith(base + '/');

/** Strip SvelteKit's data-request suffix so `/resort/x/__data.json` is judged as `/resort/x`. */
export function routePath(path: string): string {
	const p = path.replace(/\/__data\.json$/, '');
	return p === '' ? '/' : p;
}

export function access(rawPath: string, method: string, role: Role): Decision {
	const path = routePath(rawPath);
	if (PUBLIC.some((p) => under(path, p))) return 'allow';
	if (role === 'owner') return 'allow';
	const api = path.startsWith('/api/');
	if (role === 'none') return api ? 'unauthorized' : 'login';
	// A friend's own settings page, the only place they can change anything.
	if (role === 'friend' && under(path, '/me')) return 'allow';
	// Viewer and friend: read-only, and only the forecast pages.
	const read = method === 'GET' || method === 'HEAD';
	if (read && (path === '/' || VIEWER.some((p) => under(path, p)))) return 'allow';
	return 'forbidden';
}

/**
 * Where to go after signing in: a path on this site, else "/". Refuses "//host" and "/\\host",
 * which browsers treat as another site.
 */
export function safeNext(next: string | null): string {
	if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '/';
	return next;
}

/** Which role a submitted passcode unlocks. Codes that are unset or too short unlock nothing. */
export function roleFor(entered: string, owner: string, viewer: string): Role {
	const ok = (code: string) => code.length >= MIN_PASSCODE && entered === code;
	if (ok(owner)) return 'owner';
	if (ok(viewer) && viewer !== owner) return 'viewer';
	return 'none';
}
