import { describe, expect, it } from 'vitest';
import { friendCookie, friendIdFrom, hashInvite, looksLikeInvite, newInviteCode, normalizeCode } from './friends';

describe('invite codes', () => {
	it('are 16 readable characters in groups of four', () => {
		const c = newInviteCode();
		expect(c).toMatch(/^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){3}$/);
		expect(newInviteCode()).not.toBe(c);
	});
	it('ignore case, spaces and dashes when typed', async () => {
		expect(normalizeCode(' abcd-efgh jkmn-pqrs ')).toBe('ABCDEFGHJKMNPQRS');
		expect(await hashInvite('abcd-efgh-jkmn-pqrs')).toBe(await hashInvite('ABCDEFGHJKMNPQRS'));
		expect(looksLikeInvite('abcd efgh jkmn pqrs')).toBe(true);
		expect(looksLikeInvite('correct-horse-battery')).toBe(false);
	});
	it('make a cookie bound to the row and code', async () => {
		const h = await hashInvite('ABCDEFGHJKMNPQRS');
		const c = await friendCookie(7, h);
		expect(friendIdFrom(c)).toBe(7);
		expect(c).not.toBe(await friendCookie(7, await hashInvite('ABCDEFGHJKMNPQRT')));
		expect(c).not.toBe(await friendCookie(8, h));
		expect(friendIdFrom('f.7.nothex')).toBeNull();
		expect(friendIdFrom('abc')).toBeNull();
	});
});
