import { fail } from '@sveltejs/kit';
import { createFriend, deleteFriend, getResorts, listFriends, setFriendCode } from '#lib/server/db.ts';
import { hashInvite, newInviteCode } from '#lib/core/friends.ts';

// Owner only (not in access.ts VIEWER). Invite codes are shown once, in the action result, and
// stored only as a hash.
export async function load() {
	const friends = await listFriends();
	return { friends: friends.map((f) => ({ id: f.id, name: f.name, pins: f.pins.length, createdAt: f.createdAt, lastSeen: f.lastSeen })) };
}

export const actions = {
	create: async ({ request }) => {
		const name = String((await request.formData()).get('name') ?? '')
			.trim()
			.slice(0, 40);
		if (!name) return fail(400, { error: 'Give your friend a name.' });
		const code = newInviteCode();
		// Start them with your pinned resorts; they can change theirs.
		const pins = (await getResorts()).filter((r) => r.pinned).map((r) => r.id);
		await createFriend(name, await hashInvite(code), pins);
		return { code, name };
	},
	reissue: async ({ request }) => {
		const f = await request.formData();
		const id = Number(f.get('id'));
		const code = newInviteCode();
		await setFriendCode(id, await hashInvite(code));
		return { code, name: String(f.get('name') ?? '') };
	},
	remove: async ({ request }) => {
		await deleteFriend(Number((await request.formData()).get('id')));
		return { removed: true };
	}
};
