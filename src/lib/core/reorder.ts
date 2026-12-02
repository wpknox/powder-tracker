// Pure list-reordering helpers for the Organize tab's drag handle and arrow keys.

/** Move `id` to index `to` (clamped). Returns a new array; unknown ids leave it unchanged. */
export function moveItem<T>(list: T[], id: T, to: number): T[] {
	const from = list.indexOf(id);
	if (from < 0) return list;
	const out = list.slice();
	out.splice(from, 1);
	out.splice(Math.max(0, Math.min(out.length, to)), 0, id);
	return out;
}

/**
 * One pointer-move step of a vertical drag. `dy` is how far the dragged row sits from its
 * resting slot. Each time it passes the midpoint of a neighbour the two swap, and the row's
 * resting slot shifts by the neighbour's height plus the gap, so `dy` shrinks by the same
 * amount and the row stays under the finger.
 */
export function dragStep(
	order: string[],
	id: string,
	dy: number,
	heights: Record<string, number>,
	gap: number
): { order: string[]; dy: number } {
	let i = order.indexOf(id);
	if (i < 0) return { order, dy };
	let out = order;
	for (;;) {
		// undefined off either end (guard i > 0: at(-1) would wrap to the last item).
		const next = out.at(i + 1);
		const prev = i > 0 ? out.at(i - 1) : undefined;
		if (next !== undefined && dy > ((heights[next] ?? 0) + gap) / 2) {
			dy -= (heights[next] ?? 0) + gap;
			out = moveItem(out, id, ++i);
		} else if (prev !== undefined && dy < -((heights[prev] ?? 0) + gap) / 2) {
			dy += (heights[prev] ?? 0) + gap;
			out = moveItem(out, id, --i);
		} else break;
	}
	return { order: out, dy };
}

export const sameOrder = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
