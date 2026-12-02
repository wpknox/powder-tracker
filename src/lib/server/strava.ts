// Strava OAuth and sync. Needs STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET on the Worker (see README).
// Tokens live in the settings table under `_strava`; only owner pages and the cron read them.
import { seasonStart } from '#lib/core/passes.ts';
import { env } from 'cloudflare:workers';
import { db, getKV, getResorts, setKV } from './db';
import { activityToDay, isSkiActivity, morePages, STRAVA_PAGE, syncAfter, type StravaActivity } from '#lib/core/strava.ts';

const API = 'https://www.strava.com/api/v3';
const KEY = '_strava';

export interface StravaAuth {
	athleteId: number | null;
	athleteName: string | null;
	accessToken: string;
	refreshToken: string;
	/** epoch seconds */
	expiresAt: number;
	lastSync: string | null;
	lastResult: string | null;
}

export const stravaConfigured = () => !!(env.STRAVA_CLIENT_ID && env.STRAVA_CLIENT_SECRET);
export const getStrava = () => getKV<StravaAuth>(KEY);

export function authorizeUrl(origin: string, state: string): string {
	const q = new URLSearchParams({
		client_id: env.STRAVA_CLIENT_ID ?? '',
		redirect_uri: `${origin}/days/strava`,
		response_type: 'code',
		approval_prompt: 'auto',
		scope: 'activity:read_all',
		state
	});
	return `https://www.strava.com/oauth/authorize?${q}`;
}

interface TokenResponse {
	access_token: string;
	refresh_token: string;
	expires_at: number;
	athlete?: { id: number; firstname?: string };
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
	const res = await fetch('https://www.strava.com/oauth/token', {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({ client_id: env.STRAVA_CLIENT_ID ?? '', client_secret: env.STRAVA_CLIENT_SECRET ?? '', ...params })
	});
	if (!res.ok) throw new Error(`Strava token ${res.status}`);
	return (await res.json()) as TokenResponse;
}

/** Finish the OAuth dance: swap the code for tokens and store them. */
export async function connectStrava(code: string): Promise<void> {
	const t = await tokenRequest({ code, grant_type: 'authorization_code' });
	await setKV(KEY, {
		athleteId: t.athlete?.id ?? null,
		athleteName: t.athlete?.firstname ?? null,
		accessToken: t.access_token,
		refreshToken: t.refresh_token,
		expiresAt: t.expires_at,
		lastSync: null,
		lastResult: null
	} satisfies StravaAuth);
}

async function freshToken(a: StravaAuth): Promise<StravaAuth> {
	if (a.expiresAt - 120 > Date.now() / 1000) return a;
	const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: a.refreshToken });
	const next = { ...a, accessToken: t.access_token, refreshToken: t.refresh_token, expiresAt: t.expires_at };
	await setKV(KEY, next);
	return next;
}

export async function disconnectStrava(): Promise<void> {
	const a = await getStrava();
	if (a) {
		// Revoke on Strava's side too; forget our copy either way.
		await fetch('https://www.strava.com/oauth/deauthorize', {
			method: 'POST',
			headers: { 'content-type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams({ access_token: a.accessToken })
		}).catch(() => null);
	}
	await db().prepare('DELETE FROM settings WHERE key = ?').bind(KEY).run();
}

/**
 * Pull ski activities since the last sync into ski_days. A day already logged by hand (GPX) for
 * the same date and resort gets the Strava stats it's missing instead of a duplicate.
 */
export async function syncStrava(): Promise<{ added: number; merged: number } | null> {
	const saved = await getStrava();
	if (!saved || !stravaConfigured()) return null;
	const a = await freshToken(saved);
	const after = syncAfter(a.lastSync, seasonStart(new Date().toISOString().slice(0, 10)));
	// Every activity type counts toward a page, so a busy fall of runs and rides can fill several.
	const acts: StravaActivity[] = [];
	for (let page = 1; ; page++) {
		const res = await fetch(`${API}/athlete/activities?after=${after}&per_page=${STRAVA_PAGE}&page=${page}`, {
			headers: { Authorization: `Bearer ${a.accessToken}` }
		});
		if (!res.ok) {
			await setKV(KEY, { ...a, lastResult: `Strava answered ${res.status}` });
			throw new Error(`Strava activities ${res.status}`);
		}
		const batch = (await res.json()) as StravaActivity[];
		acts.push(...batch.filter(isSkiActivity));
		if (!morePages(batch.length, page)) break;
	}
	const resorts = await getResorts();
	let added = 0;
	let merged = 0;
	for (const act of acts) {
		const d = activityToDay(act, resorts);
		const known = await db().prepare('SELECT id FROM ski_days WHERE strava_id = ?').bind(d.stravaId).first();
		if (known) continue;
		const manual = await db()
			.prepare('SELECT id FROM ski_days WHERE strava_id IS NULL AND date = ? AND (resort_id = ? OR resort_id IS NULL) LIMIT 1')
			.bind(d.date, d.resortId)
			.first<{ id: number }>();
		if (manual) {
			await db()
				.prepare(
					`UPDATE ski_days SET strava_id = ?, resort_id = COALESCE(resort_id, ?), vertical_ft = COALESCE(vertical_ft, ?),
					 distance_mi = COALESCE(distance_mi, ?), duration_min = COALESCE(duration_min, ?), top_mph = COALESCE(top_mph, ?) WHERE id = ?`
				)
				.bind(d.stravaId, d.resortId, d.verticalFt, d.distanceMi, d.durationMin, d.topMph, manual.id)
				.run();
			merged++;
		} else {
			await db()
				.prepare(
					'INSERT INTO ski_days (date, resort_id, note, vertical_ft, distance_mi, duration_min, top_mph, strava_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
				)
				.bind(d.date, d.resortId, d.note, d.verticalFt, d.distanceMi, d.durationMin, d.topMph, d.stravaId)
				.run();
			added++;
		}
	}
	const parts = [added ? `${added} new` : '', merged ? `${merged} matched` : ''].filter(Boolean);
	const summary = parts.length ? parts.join(', ') : 'No new ski days';
	await setKV(KEY, { ...a, lastSync: new Date().toISOString(), lastResult: summary });
	return { added, merged };
}
