// Friend invite codes and session tokens. Codes are random, shown to the owner once, and stored
// only as a hash; a friend's cookie is derived from their row id and that hash, so deleting the
// row (or issuing a new code) signs them out.

/** No 0/O/1/I/L: easy to read out or type on a phone. 16 of these ≈ 80 bits. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const INVITE_LEN = 16;

export function newInviteCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
	const out: string[] = [];
	// Rejection sampling keeps every character equally likely.
	const limit = 256 - (256 % ALPHABET.length);
	while (out.length < INVITE_LEN) {
		for (const b of random(INVITE_LEN * 2)) {
			if (b < limit && out.length < INVITE_LEN) out.push(ALPHABET[b % ALPHABET.length]);
		}
	}
	return `${out.slice(0, 4).join('')}-${out.slice(4, 8).join('')}-${out.slice(8, 12).join('')}-${out.slice(12).join('')}`;
}

/** What a friend types, normalized: case, spaces and dashes don't matter. */
export const normalizeCode = (entered: string) => entered.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Looks like an invite code (so the login can skip the database for owner/viewer passcodes). */
export const looksLikeInvite = (entered: string) => normalizeCode(entered).length === INVITE_LEN;

/** Hex SHA-256 of a string (Web Crypto). Also used for the owner/viewer cookie tokens. */
export async function sha256(s: string): Promise<string> {
	const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
	return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const hashInvite = (code: string) => sha256(`powder-tracker:invite:${normalizeCode(code)}`);

/** Cookie value for a friend: "f.<id>.<token>". */
export async function friendCookie(id: number, codeHash: string): Promise<string> {
	const token = await sha256(`powder-tracker:friend:${id}:${codeHash}`);
	return `f.${id}.${token}`;
}

/** The friend id a cookie claims, or null if it isn't a friend cookie (check it with friendCookie). */
export function friendIdFrom(cookie: string): number | null {
	const m = /^f\.(\d{1,9})\.[0-9a-f]{64}$/.exec(cookie);
	return m ? Number(m[1]) : null;
}
