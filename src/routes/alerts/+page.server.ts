import { fail } from '@sveltejs/kit';
import type { PassRule } from '#lib/core/passes.ts';
import { db, getGroups, getKV, getSettings, setKV, setSettings } from '#lib/server/db.ts';
import { sendNtfy } from '#lib/server/sources.ts';
import { runStage } from '#lib/server/ingest.ts';

export async function load({ url }) {
	const [settings, history, origin, groups] = await Promise.all([
		getSettings(),
		db().prepare('SELECT key, sent_at, title, body, ok FROM alerts_sent ORDER BY sent_at DESC LIMIT 30').all<{
			key: string;
			sent_at: string;
			title: string | null;
			body: string | null;
			ok: number;
		}>(),
		getKV<string>('_origin'),
		getGroups()
	]);
	// Remember the app's URL so cron-sent alerts can link back to it.
	if (origin !== url.origin && !url.hostname.match(/^(localhost|127\.)/)) await setKV('_origin', url.origin);
	return { settings, history: history.results, groups };
}

const num = (v: FormDataEntryValue | null, min: number, max: number, dflt: number) => {
	const n = Number(v);
	return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};

export const actions = {
	save: async ({ request }) => {
		const f = await request.formData();
		const topic = String(f.get('ntfyTopic') ?? '').trim();
		if (topic && !/^[A-Za-z0-9_-]{1,64}$/.test(topic)) return fail(400, { error: 'Topic: letters, numbers, - and _ only (max 64).' });
		const server = String(f.get('ntfyServer') ?? '').trim() || 'https://ntfy.sh';
		if (!/^https:\/\//.test(server)) return fail(400, { error: 'ntfy server must start with https://' });
		// Passes: each group is "" (not a pass), "unlimited", or "days" with a day count.
		const passes = (await getGroups()).flatMap((g): PassRule[] => {
			const kind = String(f.get(`pass_${g.id}`) ?? '');
			if (kind === 'unlimited') return [{ group: g.id, days: null }];
			if (kind === 'days') return [{ group: g.id, days: Math.round(num(f.get(`passDays_${g.id}`), 1, 365, 3)) }];
			return [];
		});
		await setSettings({
			passes,
			ticketIn: num(f.get('ticketIn'), 0, 30, 4),
			ntfyTopic: topic,
			ntfyServer: server,
			alertsEnabled: f.get('alertsEnabled') === 'on',
			digest: f.get('digest') === 'on',
			alertForecastIn: num(f.get('alertForecastIn'), 1, 48, 6),
			alertForecastLowIn: num(f.get('alertForecastLowIn'), 0, 48, 3),
			alertObsIn: num(f.get('alertObsIn'), 1, 48, 4),
			inchesPerDriveHour: num(f.get('inchesPerDriveHour'), 0, 20, 2),
			homeLabel: String(f.get('homeLabel') ?? 'Home').slice(0, 40) || 'Home',
			arriveBy: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(f.get('arriveBy'))) ? String(f.get('arriveBy')) : '08:30',
			leaveResortAt: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(f.get('leaveResortAt'))) ? String(f.get('leaveResortAt')) : '15:30'
		});
		return { saved: true };
	},
	test: async ({ url }) => {
		const s = await getSettings();
		if (!s.ntfyTopic) return fail(400, { error: 'Add a topic first.' });
		const ok = await sendNtfy(s.ntfyServer, s.ntfyTopic, {
			title: 'Powder Tracker test',
			body: 'Alerts are wired up. Think snow.',
			tags: ['snowflake'],
			priority: 3,
			click: url.origin
		}).catch(() => false);
		return ok ? { tested: true } : fail(502, { error: `Couldn't reach ${s.ntfyServer}.` });
	},
	check: async ({ url }) => {
		const r = await runStage('alerts', 0, url.origin);
		return r.ok ? { checked: r.sent ?? 0 } : fail(502, { error: r.error ?? 'Alert check failed' });
	}
};
