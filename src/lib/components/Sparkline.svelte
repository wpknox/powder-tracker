<script lang="ts">
	let { points, label }: { points: { t: string; d: number | null }[]; label: string } = $props();
	const vals = $derived(points.map((p) => p.d).filter((x): x is number => x !== null));
	const min = $derived(vals.length ? Math.min(...vals) - 1 : 0);
	const max = $derived(vals.length ? Math.max(...vals) + 1 : 1);
	const path = $derived(
		points
			.map((p, i) =>
				p.d === null ? null : `${((i / Math.max(1, points.length - 1)) * 100).toFixed(1)},${(30 - ((p.d - min) / (max - min)) * 28).toFixed(1)}`
			)
			.filter(Boolean)
			.join(' ')
	);
</script>

<svg viewBox="0 0 100 32" preserveAspectRatio="none" role="img" aria-label={label}>
	<polyline points={path} fill="none" stroke="var(--orange)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" />
</svg>

<style>
	svg {
		width: 100%;
		height: 36px;
		display: block;
	}
</style>
