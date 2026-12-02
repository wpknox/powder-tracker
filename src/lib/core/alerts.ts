// Push alert rules. Pure: decides what to send; the server sends and records it.
import type { ObsSummary, Resort, Settings, Summary } from './types';
import { addDays, monthDay, relDay } from './time';
import { fmtIn } from './snow';

export interface AlertMsg {
	key: string; // dedupe key stored in alerts_sent
	title: string;
	body: string;
	value: number;
	tags: string[];
	priority: 3 | 4 | 5;
	resortId?: string;
}

export interface SentRecord {
	key: string;
	sent_at: string;
	value: number | null;
}

export interface TripWatch {
	id: number;
	resort_id: string;
	start_date: string;
	end_date: string;
	title: string | null;
}

/** First date in the next 48 h with real snow — names the storm for dedupe. */
function stormDate(s: Summary): string {
	const d = s.days.find((x) => x.date >= s.nowHour.slice(0, 10) && x.snow >= 1);
	return d?.date ?? s.nowHour.slice(0, 10);
}

export function evaluateAlerts(input: {
	resorts: Pick<Resort, 'id' | 'name' | 'pinned'>[];
	summaries: Record<string, Summary | null>;
	obs: Record<string, ObsSummary | null>;
	settings: Settings;
	sent: SentRecord[];
	trips: TripWatch[];
	localHour: string; // home tz, "YYYY-MM-DDTHH:00"
	lastDigest: Record<string, number> | null;
}): { messages: AlertMsg[]; digestState: Record<string, number> | null } {
	const { resorts, summaries, obs, settings, sent, trips, localHour, lastDigest } = input;
	const messages: AlertMsg[] = [];
	const sentBy = new Map(sent.map((s) => [s.key, s]));
	const today = localHour.slice(0, 10);
	const hour = Number(localHour.slice(11, 13));
	const pinned = resorts.filter((r) => r.pinned);

	// 1. Favorite forecast ≥ N in next 48 h with the low end ≥ M.
	for (const r of pinned) {
		const s = summaries[r.id];
		if (!s) continue;
		const n48 = s.next48;
		if (n48.mid >= settings.alertForecastIn && n48.lo >= settings.alertForecastLowIn) {
			const key = `fc:${r.id}:${stormDate(s)}`;
			const prev = sentBy.get(key);
			// Re-alert the same storm only if it grew by 3″ or more.
			if (!prev || (prev.value !== null && n48.mid >= prev.value + 3)) {
				messages.push({
					key,
					title: `${r.name}: ${fmtIn(n48.mid)} in the next 48 h`,
					body: `Likely ${Math.round(n48.lo)}–${Math.round(n48.hi)}″. ${prev ? 'Forecast is up since the last alert.' : 'Storm incoming.'}`,
					value: n48.mid,
					tags: ['snowflake'],
					priority: n48.mid >= settings.alertForecastIn * 2 ? 5 : 4,
					resortId: r.id
				});
			}
		}
	}

	// 2. Measured overnight ≥ N at the resort's SNOTEL — a real powder morning (5–9 am).
	if (hour >= 5 && hour <= 9) {
		for (const r of pinned) {
			const o = obs[r.id];
			if (!o || o.overnight === null || !o.latestHour?.startsWith(today)) continue;
			if (o.overnight >= settings.alertObsIn) {
				const key = `obs:${r.id}:${today}`;
				if (!sentBy.has(key)) {
					messages.push({
						key,
						title: `${r.name}: ${fmtIn(o.overnight)} measured overnight`,
						body: `SNOTEL ${o.station.split(':')[0]} shows ${fmtIn(o.overnight)} since 4 pm. Depth ${fmtIn(o.depthIn)}.`,
						value: o.overnight,
						tags: ['skier', 'snowflake'],
						priority: 5,
						resortId: r.id
					});
				}
			}
		}
	}

	// 3. 6 am digest — only when something changed meaningfully (≥ 2″ on any favorite's 72 h).
	let digestState: Record<string, number> | null = null;
	if (settings.digest && hour === 6 && !sentBy.has(`digest:${today}`)) {
		const now: Record<string, number> = {};
		const lines: string[] = [];
		let changed = !lastDigest;
		for (const r of pinned) {
			const s = summaries[r.id];
			if (!s) continue;
			now[r.id] = s.next72.mid;
			const before = lastDigest?.[r.id];
			if (before === undefined || Math.abs(s.next72.mid - before) >= 2) changed = true;
			const delta = before === undefined ? '' : s.next72.mid - before >= 1 ? ` (+${Math.round(s.next72.mid - before)})` : s.next72.mid - before <= -1 ? ` (${Math.round(s.next72.mid - before)})` : '';
			lines.push(`${r.name}: ${fmtIn(s.next72.mid)}${delta} · ${Math.round(s.next72.lo)}–${Math.round(s.next72.hi)}″`);
		}
		for (const t of trips) {
			const s = summaries[t.resort_id];
			const r = resorts.find((x) => x.id === t.resort_id);
			if (!s || !r || t.end_date < today || t.start_date > addDays(today, 15)) continue;
			const inTrip = s.days.filter((d) => d.date >= addDays(t.start_date, -1) && d.date <= t.end_date);
			const total = inTrip.reduce((a, d) => a + d.snow, 0);
			lines.push(`Trip ${r.name} ${monthDay(t.start_date)}: ${fmtIn(total)} forecast`);
		}
		if (changed && lines.length && Object.values(now).some((x) => x >= 1)) {
			messages.push({
				key: `digest:${today}`,
				title: `Powder report · ${relDay(today, today)}`,
				body: lines.join('\n'),
				value: 0,
				tags: ['mountain_snow'],
				priority: 3
			});
		}
		digestState = now;
	}

	return { messages, digestState };
}
