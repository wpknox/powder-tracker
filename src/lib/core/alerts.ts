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

type AlertInput = {
	resorts: Pick<Resort, 'id' | 'name' | 'pinned'>[];
	summaries: Record<string, Summary | null>;
	obs: Record<string, ObsSummary | null>;
	settings: Settings;
	sent: SentRecord[];
	trips: TripWatch[];
	localHour: string; // home tz, "YYYY-MM-DDTHH:00"
	lastDigest: Record<string, number> | null;
};
type Pinned = AlertInput['resorts'];

/** 1. Favorite forecast ≥ N in next 48 h with the low end ≥ M. */
function forecastAlerts(pinned: Pinned, input: AlertInput, sentBy: Map<string, SentRecord>): AlertMsg[] {
	const { summaries, settings } = input;
	const out: AlertMsg[] = [];
	for (const r of pinned) {
		const s = summaries[r.id];
		if (!s) continue;
		const n48 = s.next48;
		if (n48.mid < settings.alertForecastIn || n48.lo < settings.alertForecastLowIn) continue;
		const key = `fc:${r.id}:${stormDate(s)}`;
		const prev = sentBy.get(key);
		// Re-alert the same storm only if it grew by 3″ or more.
		const grew = prev && prev.value !== null && n48.mid >= prev.value + 3;
		if (prev && !grew) continue;
		out.push({
			key,
			title: `${r.name}: ${fmtIn(n48.mid)} in the next 48 h`,
			body: `Likely ${Math.round(n48.lo)}–${Math.round(n48.hi)}″. ${prev ? 'Forecast is up since the last alert.' : 'Storm incoming.'}`,
			value: n48.mid,
			tags: ['snowflake'],
			priority: n48.mid >= settings.alertForecastIn * 2 ? 5 : 4,
			resortId: r.id
		});
	}
	return out;
}

/** 2. Measured overnight ≥ N at the resort's SNOTEL — a real powder morning (5–9 am). */
function obsAlerts(pinned: Pinned, input: AlertInput, sentBy: Map<string, SentRecord>, today: string): AlertMsg[] {
	const out: AlertMsg[] = [];
	for (const r of pinned) {
		const o = input.obs[r.id];
		if (!o || o.overnight === null || !o.latestHour?.startsWith(today)) continue;
		if (o.overnight < input.settings.alertObsIn) continue;
		const key = `obs:${r.id}:${today}`;
		if (sentBy.has(key)) continue;
		out.push({
			key,
			title: `${r.name}: ${fmtIn(o.overnight)} measured overnight`,
			body: `SNOTEL ${o.station.split(':')[0]} shows ${fmtIn(o.overnight)} since 4 pm. Depth ${fmtIn(o.depthIn)}.`,
			value: o.overnight,
			tags: ['skier', 'snowflake'],
			priority: 5,
			resortId: r.id
		});
	}
	return out;
}

/** " (+3)" / " (-2)" for a change of at least 1″ since the last digest, else "". */
export function deltaText(now: number, before: number | undefined): string {
	if (before === undefined) return '';
	const d = now - before;
	if (d >= 1) return ` (+${Math.round(d)})`;
	if (d <= -1) return ` (${Math.round(d)})`;
	return '';
}

function tripLines(input: AlertInput, today: string): string[] {
	const lines: string[] = [];
	for (const t of input.trips) {
		const s = input.summaries[t.resort_id];
		const r = input.resorts.find((x) => x.id === t.resort_id);
		if (!s || !r || t.end_date < today || t.start_date > addDays(today, 15)) continue;
		const inTrip = s.days.filter((d) => d.date >= addDays(t.start_date, -1) && d.date <= t.end_date);
		const total = inTrip.reduce((a, d) => a + d.snow, 0);
		lines.push(`Trip ${r.name} ${monthDay(t.start_date)}: ${fmtIn(total)} forecast`);
	}
	return lines;
}

/** 3. 6 am digest — only when something changed meaningfully (≥ 2″ on any favorite's 72 h). */
function digest(pinned: Pinned, input: AlertInput, today: string): { message: AlertMsg | null; state: Record<string, number> } {
	const { summaries, lastDigest } = input;
	const now: Record<string, number> = {};
	const lines: string[] = [];
	let changed = !lastDigest;
	for (const r of pinned) {
		const s = summaries[r.id];
		if (!s) continue;
		now[r.id] = s.next72.mid;
		const before = lastDigest?.[r.id];
		if (before === undefined || Math.abs(s.next72.mid - before) >= 2) changed = true;
		lines.push(`${r.name}: ${fmtIn(s.next72.mid)}${deltaText(s.next72.mid, before)} · ${Math.round(s.next72.lo)}–${Math.round(s.next72.hi)}″`);
	}
	lines.push(...tripLines(input, today));
	const worthSending = changed && lines.length > 0 && Object.values(now).some((x) => x >= 1);
	const message: AlertMsg | null = worthSending
		? {
				key: `digest:${today}`,
				title: `Powder report · ${relDay(today, today)}`,
				body: lines.join('\n'),
				value: 0,
				tags: ['mountain_snow'],
				priority: 3
			}
		: null;
	return { message, state: now };
}

export function evaluateAlerts(input: AlertInput): { messages: AlertMsg[]; digestState: Record<string, number> | null } {
	const sentBy = new Map(input.sent.map((s) => [s.key, s]));
	const today = input.localHour.slice(0, 10);
	const hour = Number(input.localHour.slice(11, 13));
	const pinned = input.resorts.filter((r) => r.pinned);

	const messages = forecastAlerts(pinned, input, sentBy);
	if (hour >= 5 && hour <= 9) messages.push(...obsAlerts(pinned, input, sentBy, today));

	let digestState: Record<string, number> | null = null;
	if (input.settings.digest && hour === 6 && !sentBy.has(`digest:${today}`)) {
		const d = digest(pinned, input, today);
		if (d.message) messages.push(d.message);
		digestState = d.state;
	}
	return { messages, digestState };
}
