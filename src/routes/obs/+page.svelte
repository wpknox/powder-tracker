<script lang="ts">
	import { resolve } from '$app/paths';
	import Sparkline from '#lib/components/Sparkline.svelte';
	import { fmtIn } from '#lib/core/snow.ts';
	import { shortDate } from '#lib/core/time.ts';
	import { ago } from '#lib/format.ts';

	let { data } = $props();
	let sort = $state<'mine' | 'new24' | 'depth'>('mine');
	const rows = $derived.by(() => {
		const list = [...data.rows];
		if (sort === 'new24') list.sort((a, b) => (b.obs?.new24 ?? -1) - (a.obs?.new24 ?? -1));
		else if (sort === 'depth') list.sort((a, b) => (b.obs?.depthIn ?? -1) - (a.obs?.depthIn ?? -1));
		return list;
	});
	const fresh = $derived(
		[...data.rows].filter((r) => (r.obs?.overnight ?? 0) >= 1).sort((a, b) => (b.obs!.overnight ?? 0) - (a.obs!.overnight ?? 0))[0] ?? null
	);
	const fetched = $derived(data.rows.map((r) => r.obs?.fetchedAt).filter((x): x is string => !!x).sort().at(-1) ?? null);
</script>

<svelte:head><title>Snow obs · Powder Tracker</title></svelte:head>

<div class="page">
	<header class="page-head">
		<span class="eyebrow">Measured · SNOTEL{fetched ? ` · ${ago(fetched)}` : ''}</span>
		<h1>Snow obs</h1>
		<p class="lead">
			{#if fresh}
				{fresh.resort.name} picked up {fmtIn(fresh.obs!.overnight)} overnight.
			{:else}
				No measurable new snow overnight at your stations.
			{/if}
		</p>
	</header>

	<div class="toolbar" role="group" aria-label="Sort">
		<button class="chip" aria-pressed={sort === 'mine'} onclick={() => (sort = 'mine')}>My order</button>
		<button class="chip" aria-pressed={sort === 'new24'} onclick={() => (sort = 'new24')}>New 24 h</button>
		<button class="chip" aria-pressed={sort === 'depth'} onclick={() => (sort = 'depth')}>Depth</button>
	</div>

	<div class="stack">
		{#each rows as { resort, obs } (resort.id)}
			<a class="card obs" href={resolve('/resort/[id]', { id: resort.id })}>
				<div class="top">
					<div>
						<h2 class="display">{resort.pinned ? '★ ' : ''}{resort.name}</h2>
						<span class="muted small">
							{obs ? `SNOTEL ${obs.station.split(':')[0]}` : 'No station data'}{obs?.latestHour ? ` · ${shortDate(obs.latestHour.slice(0, 10))} ${obs.latestHour.slice(11)}` : ''}
						</span>
					</div>
					<div class="depth">
						<span class="display mono">{fmtIn(obs?.depthIn)}</span>
						<span class="muted small">depth</span>
					</div>
				</div>
				{#if obs}
					<div class="nums">
						<div><span class="lab">Overnight</span><span class="mono v" class:hot={(obs.overnight ?? 0) >= 4}>{fmtIn(obs.overnight)}</span></div>
						<div><span class="lab">24 h</span><span class="mono v">{fmtIn(obs.new24)}</span></div>
						<div><span class="lab">72 h</span><span class="mono v">{fmtIn(obs.new72)}</span></div>
						<div><span class="lab">SWE</span><span class="mono v">{obs.sweIn === null ? '–' : `${obs.sweIn.toFixed(1)}″`}</span></div>
					</div>
					<Sparkline points={obs.depthSeries} label={`${resort.name} snow depth, last 72 hours`} />
				{/if}
			</a>
		{/each}
	</div>
	<p class="credit">New snow = biggest rise in the (smoothed) depth sensor; settling and sensor noise make it approximate. Data: NRCS SNOTEL.</p>
</div>

<style>
	.lead {
		margin: 4px 0 0;
		font-size: 14px;
		font-weight: 500;
	}
	.toolbar {
		display: flex;
		gap: 6px;
		margin: 4px 0 10px;
	}
	.obs {
		display: block;
		color: inherit;
		text-decoration: none;
	}
	.top {
		display: flex;
		justify-content: space-between;
		gap: 10px;
	}
	h2 {
		font-size: 17px;
	}
	.small {
		font-size: 12px;
	}
	.depth {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
	}
	.depth .display {
		font-size: 26px;
	}
	.nums {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		margin: 10px 0 6px;
	}
	.nums div {
		display: flex;
		flex-direction: column;
	}
	.lab {
		font-size: 10.5px;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--muted);
	}
	.v {
		font-size: 17px;
		font-weight: 700;
	}
	.hot {
		color: var(--go);
	}
</style>
