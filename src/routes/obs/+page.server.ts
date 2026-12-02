import { getResorts, getStates } from '#lib/server/db.ts';

export async function load() {
	const [resorts, states] = await Promise.all([getResorts(), getStates()]);
	return {
		rows: resorts.map((r) => ({ resort: r, obs: states[r.id]?.obs ?? null }))
	};
}
