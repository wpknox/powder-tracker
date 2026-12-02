<script lang="ts">
	import type { Chair } from '#lib/core/types.ts';
	import { dayName } from '#lib/core/time.ts';

	let { chairs, animate = true, span = 'Next 72 hours' }: { chairs: Chair[]; animate?: boolean; span?: string } = $props();
	const FILLS = ['transparent', 'var(--sand)', 'var(--gold)', 'var(--orange)'];
	const label = $derived(
		chairs.map((c, i) => (i === 0 || c.start.slice(11, 13) === '00' ? dayName(c.start.slice(0, 10)) : ''))
	);
	const desc = $derived(
		chairs
			.filter((c) => c.snow >= 0.2)
			.map((c) => `${dayName(c.start.slice(0, 10))} ${c.start.slice(11, 13)}h: ${c.snow.toFixed(1)} in`)
			.join(', ') || `No snow: ${span.toLowerCase()}`
	);
</script>

<div class="lift" role="img" aria-label={`${span}, each chair is 6 hours. ${desc}`}>
	<div class="cable"></div>
	<div class="chairs">
		{#each chairs as c, i (c.start)}
			<div class="chair" class:animate style:animation-delay={`${i * 45}ms`}>
				<div class="grip"></div>
				<div class="hanger"></div>
				<div class="seat" style:background={FILLS[c.level]}></div>
			</div>
		{/each}
	</div>
	<div class="labels" aria-hidden="true">
		{#each label as l, i (i)}
			<span>{l}</span>
		{/each}
	</div>
</div>

<style>
	.lift {
		position: relative;
		width: 100%;
		max-width: 240px;
	}
	.cable {
		position: absolute;
		left: 0;
		right: 0;
		top: 3px;
		border-top: 1.5px solid var(--ink);
	}
	.chairs,
	.labels {
		position: relative;
		display: grid;
		grid-template-columns: repeat(12, minmax(0, 1fr));
		gap: 3px;
	}
	.chair {
		display: flex;
		flex-direction: column;
		align-items: center;
	}
	.chair.animate {
		animation: glide 0.6s cubic-bezier(0.2, 0.8, 0.2, 1) both;
	}
	.grip {
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background: var(--ink);
	}
	.hanger {
		width: 1.5px;
		height: 8px;
		background: var(--ink);
	}
	.seat {
		width: 100%;
		max-width: 13px;
		height: 9px;
		border-radius: 2px;
		border: 1.5px solid var(--ink);
	}
	.labels {
		margin-top: 4px;
		font-size: 10.5px;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--muted);
	}
	.labels span {
		white-space: nowrap;
		overflow: visible;
	}
</style>
