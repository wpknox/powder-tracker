<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { onMount } from 'svelte';

	let { auto = false, label = 'Refresh now', compact = false }: { auto?: boolean; label?: string; compact?: boolean } = $props();
	let running = $state(false);
	let progress = $state(0);
	let failed = $state<string[]>([]);

	export async function run() {
		if (running) return;
		running = true;
		progress = 0;
		failed = [];
		try {
			const { plan } = (await (await fetch('/api/refresh')).json()) as { plan: { stage: string; batch: number }[] };
			let done = 0;
			// Forecasts first so cards fill in quickly; the rest in small parallel waves.
			for (let i = 0; i < plan.length; i += 3) {
				const wave = plan.slice(i, i + 3);
				await Promise.all(
					wave.map(async (step) => {
						const res = await fetch('/api/refresh', {
							method: 'POST',
							headers: { 'Content-Type': 'application/json' },
							body: JSON.stringify(step)
						}).catch(() => null);
						if (!res || !res.ok) failed.push(step.stage);
						done++;
						progress = done / plan.length;
					})
				);
				if (i === 0) await invalidateAll();
			}
			await invalidateAll();
		} finally {
			running = false;
		}
	}

	onMount(() => {
		if (auto) run();
	});
</script>

{#if compact}
	<button class="icon-btn" onclick={run} disabled={running} aria-label={running ? 'Refreshing' : label} title={label}>
		<svg class:spin={running} width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
			<path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" />
		</svg>
	</button>
{:else}
	<button class="btn secondary small" onclick={run} disabled={running}>
		{running ? `Refreshing… ${Math.round(progress * 100)}%` : label}
	</button>
{/if}
{#if running}
	<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(progress * 100)}>
		<div style:width={`${progress * 100}%`}></div>
	</div>
{/if}
{#if !running && failed.length}
	<p class="err" role="status">Some sources didn't respond ({[...new Set(failed)].join(', ')}). Showing what came back.</p>
{/if}

<style>
	.spin {
		animation: spin 1s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	.bar {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		height: 3px;
		z-index: 50;
		background: rgba(27, 42, 74, 0.1);
	}
	.bar div {
		height: 100%;
		background: var(--orange);
		transition: width 0.3s;
	}
	.err {
		font-size: 12px;
		color: var(--danger);
		margin: 4px 0 0;
	}
</style>
