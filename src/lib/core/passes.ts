// Pass-aware picks. Your passes are groups on Organize (Ikon, Epic, …): a group is either an
// unlimited pass or a pass with N days. A resort on an unlimited pass costs nothing extra; on a
// limited pass, each day spends one of N (a small cost, so the unlimited pass wins a tie); off
// every pass, or once the days are used up, it costs a lift ticket, in inches of snow.
import type { ScorePart } from './recommend';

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
