<script lang="ts">
	// 1 flake per forecast inch (capped), falling behind the stub.
	let { count, color = 'var(--paper)' }: { count: number; color?: string } = $props();
	const flakes = $derived(
		Array.from({ length: Math.min(24, Math.max(0, Math.round(count))) }, (_, i) => ({
			left: `${6 + ((i * 37) % 88)}%`,
			delay: `${((i * 0.53) % 3).toFixed(2)}s`,
			dur: `${(2.2 + ((i * 0.31) % 1.4)).toFixed(2)}s`
		}))
	);
</script>

<div class="flakes" aria-hidden="true">
	{#each flakes as f, i (i)}
		<span style:left={f.left} style:animation-delay={f.delay} style:animation-duration={f.dur} style:background={color}></span>
	{/each}
</div>

<style>
	.flakes {
		position: absolute;
		inset: 0;
		pointer-events: none;
		overflow: hidden;
	}
	span {
		position: absolute;
		top: 0;
		width: 3px;
		height: 3px;
		border-radius: 50%;
		animation: fall linear infinite;
		opacity: 0;
	}
	@media (prefers-reduced-motion: reduce) {
		span {
			opacity: 0.4;
			top: 40%;
		}
	}
</style>
