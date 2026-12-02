<script lang="ts">
	import { dayName, hourLabel } from '#lib/core/time.ts';

	let { hours }: { hours: { t: string; snowIn: number; tempF: number | null }[] } = $props();

	const W = 360;
	const H = 140;
	const top = 14;
	const bottom = 22;
	const plotH = H - top - bottom;
	const step = $derived(W / Math.max(1, hours.length));
	const maxSnow = $derived(Math.max(0.5, ...hours.map((h) => h.snowIn)));
	const temps = $derived(hours.map((h) => h.tempF).filter((x): x is number => x !== null));
	const tMin = $derived(temps.length ? Math.min(...temps) - 3 : 0);
	const tMax = $derived(temps.length ? Math.max(...temps) + 3 : 40);
	const ty = (t: number) => top + plotH - ((t - tMin) / Math.max(1, tMax - tMin)) * plotH;
	const line = $derived(
		hours
			.map((h, i) => (h.tempF === null ? null : `${(i + 0.5) * step},${ty(h.tempF).toFixed(1)}`))
			.filter(Boolean)
			.join(' ')
	);
	const total = $derived(hours.reduce((a, h) => a + h.snowIn, 0));
	function color(x: number) {
		if (x >= 0.5) return 'var(--orange)';
		if (x >= 0.2) return 'var(--gold)';
		return 'var(--sand)';
	}
	const freezeY = $derived(32 >= tMin && 32 <= tMax ? ty(32) : null);
</script>

<figure>
	<svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Hourly snowfall for the next ${hours.length} hours, ${total.toFixed(1)} inches total, with temperature`}>
		{#each hours as h, i (h.t)}
			{#if h.t.slice(11, 13) === '00' && i > 0}
				<line x1={i * step} x2={i * step} y1={top - 6} y2={H - bottom} stroke="var(--dash)" stroke-dasharray="2 3" />
				<text x={i * step + 3} y={top - 4} class="day">{dayName(h.t.slice(0, 10))}</text>
			{/if}
			{#if h.snowIn > 0.01}
				<rect
					x={i * step + 0.5}
					width={Math.max(1, step - 1)}
					y={top + plotH - (h.snowIn / maxSnow) * plotH}
					height={(h.snowIn / maxSnow) * plotH}
					fill={color(h.snowIn)}
					rx="1"
				/>
			{/if}
			{#if Number(h.t.slice(11, 13)) % 6 === 0}
				<text x={(i + 0.5) * step} y={H - 8} class="tick" text-anchor="middle">{hourLabel(h.t)}</text>
			{/if}
		{/each}
		{#if freezeY !== null}
			<line x1="0" x2={W} y1={freezeY} y2={freezeY} stroke="var(--ink)" stroke-opacity="0.2" stroke-dasharray="4 3" />
			<text x={W - 2} y={freezeY - 3} class="tick" text-anchor="end">32°F</text>
		{/if}
		<polyline points={line} fill="none" stroke="var(--ink)" stroke-width="1.6" stroke-linejoin="round" />
		<line x1="0" x2={W} y1={H - bottom} y2={H - bottom} stroke="var(--ink)" stroke-width="1.5" />
		<text x="2" y={top + 8} class="tick">{maxSnow.toFixed(1)}″/h</text>
	</svg>
	<figcaption>
		<span><i class="sw" style:background="var(--orange)"></i>Snow per hour</span>
		<span><i class="ln"></i>Temp at forecast elevation</span>
	</figcaption>
</figure>

<style>
	figure {
		margin: 0;
	}
	svg {
		width: 100%;
		height: auto;
		display: block;
		overflow: visible;
	}
	.tick {
		font-size: 9.5px;
		fill: var(--muted);
		font-family: var(--mono);
	}
	.day {
		font-size: 10px;
		font-weight: 700;
		fill: var(--ink-2);
		text-transform: uppercase;
	}
	figcaption {
		display: flex;
		gap: 14px;
		font-size: 11.5px;
		color: var(--ink-2);
		font-weight: 600;
		margin-top: 4px;
	}
	figcaption span {
		display: flex;
		align-items: center;
		gap: 5px;
	}
	.sw {
		width: 10px;
		height: 10px;
		border-radius: 2px;
	}
	.ln {
		width: 14px;
		height: 2px;
		background: var(--ink);
	}
</style>
