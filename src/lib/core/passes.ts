// Pass-aware picks. Your passes are groups on Organize (Ikon, Epic, …): a group is either an
// unlimited pass or a pass with N days. A resort on an unlimited pass costs nothing extra; on a
// limited pass, each day spends one of N (a small cost, so the unlimited pass wins a tie); off
// every pass, or once the days are used up, it costs a lift ticket, in inches of snow.
import type { ScorePart } from './recommend';
import { addDays, dow, isHoliday } from './time';

export interface PassRule {
	/** A group id from Organize. */
	group: number;
	/** Days on the pass, or null for unlimited. */
	days: number | null;
}

export type Access =
	| { kind: 'pass' }
	| { kind: 'limited'; group: number; left: number; days: number }
	| { kind: 'ticket'; usedUp: boolean };

/** Spending one of a few limited days is worth a little snow: a tie goes to the unlimited pass. */
export const LIMITED_COST = 0.25;

/**
 * Access for a resort in these groups. `used` counts days already skied this season per
 * limited group. With no passes set up, returns null and nothing changes.
 */
export function accessFor(groups: number[], rules: PassRule[], used: Record<number, number>): Access | null {
	if (!rules.length) return null;
	const mine = rules.filter((p) => groups.includes(p.group));
	if (mine.some((p) => p.days === null)) return { kind: 'pass' };
	const open = mine
		.map((p) => ({ group: p.group, days: p.days!, left: Math.max(0, p.days! - (used[p.group] ?? 0)) }))
		.filter((p) => p.left > 0)
		.sort((a, b) => b.left - a.left)[0];
	if (open) return { kind: 'limited', ...open };
	return { kind: 'ticket', usedUp: mine.length > 0 };
}

/** The score part for this access, or null when it costs nothing. */
export function accessPart(a: Access | null | undefined, ticketIn: number, groupName: (id: number) => string): ScorePart | null {
	if (!a || a.kind === 'pass') return null;
	if (a.kind === 'limited') {
		return { label: `Uses an ${groupName(a.group)} day (${a.left} of ${a.days} left)`, inches: -Math.round(ticketIn * LIMITED_COST * 10) / 10 };
	}
	if (ticketIn <= 0) return null;
	return { label: a.usedUp ? 'Lift ticket (pass days used up)' : 'Lift ticket (not on your pass)', inches: -ticketIn };
}

/** Short tag for cards: "Epic · 2 left", "Ticket". */
export function accessTag(a: Access | null | undefined, groupName: (id: number) => string): string | null {
	if (!a || a.kind === 'pass') return null;
	if (a.kind === 'limited') return `${groupName(a.group)} · ${a.left} left`;
	return '🎟 ticket';
}

/** Season start (Aug 1) for counting pass days. */
export function seasonStart(today: string): string {
	const y = Number(today.slice(0, 4));
	return Number(today.slice(5, 7)) >= 8 ? `${y}-08-01` : `${y - 1}-08-01`;
}

/**
 * Dates a holiday-restricted Epic or Ikon pass may not cover: Thanksgiving Friday–Saturday, Dec 26 –
 * Jan 3, and the MLK and Presidents' Day weekends (Sat–Mon). The owner isn't sure which pass tier
 * they hold, so these are flagged "check your pass", never blocked.
 */
export function maybeBlackout(date: string): boolean {
	const md = date.slice(5);
	if (md >= '12-26' || md <= '01-03') return true;
	if (!isHoliday(date)) {
		const d = dow(date);
		// The Saturday after Thanksgiving.
		if (d === 6 && isHoliday(addDays(date, -2)) && dow(addDays(date, -2)) === 4) return true;
		// The Saturday and Sunday before a Monday holiday.
		if (d === 6) return isHoliday(addDays(date, 2)) && dow(addDays(date, 2)) === 1;
		if (d === 0) return isHoliday(addDays(date, 1)) && dow(addDays(date, 1)) === 1;
		return false;
	}
	// Thanksgiving Thursday itself is usually fine; Friday is not; Monday holidays are.
	return dow(date) !== 4 && md < '12-20';
}

/** "Holiday: check your Epic pass for blackout dates", for a limited pass on a maybe-blackout date. */
export function blackoutNote(a: Access | null | undefined, date: string, groupName: (id: number) => string): string | null {
	if (a?.kind !== 'limited' || !maybeBlackout(date)) return null;
	return `Holiday: check your ${groupName(a.group)} pass for blackout dates.`;
}
