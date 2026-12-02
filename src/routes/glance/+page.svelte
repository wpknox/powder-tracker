<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { refreshAll } from '$app/navigation';
	import { makePick, type PickWindow } from '#lib/core/recommend.ts';
	import { fmtIn } from '#lib/core/snow.ts';
	import { kindLabel } from '#lib/core/roads.ts';
	import { ago } from '#lib/format.ts';

	let { data } = $props();

	const today = $derived(data.nowHour.slice(0, 10));
	const pinned = $derived(data.resorts.filter((r) => r.pinned).length ? data.resorts.filter((r) => r.pinned) : data.resorts);
	const pickFor = (w: PickWindow) =>
		makePick(Object.fromEntries(pinned.map((r) => [r.id, (w === 'weekend' ? data.bestWeekend : data.best)[r.id] ?? null])), pinned, today, w);
	const soon = $derived(pickFor('soon'));
	const weekend = $derived(pickFor('weekend'));
	const top = $derived(
		pinned
			.map((r) => ({ r, n72: data.cards[r.id]?.summary?.next72 ?? null, wk: data.cards[r.id]?.weekendSnow ?? null }))
			.sort((a, b) => (b.n72?.mid ?? -1) - (a.n72?.mid ?? -1))
			.slice(0, 5)
	);
	const roads = $derived(data.roads.issues.filter((i) => i.event.kind === 'closure' || i.event.kind === 'chain'));

	// Like a widget: refresh when it comes back on screen, and every 10 minutes while it's showing.
	onMount(() => {
		const refresh = () => document.visibilityState === 'visible' && refreshAll();
		document.addEventListener('visibilitychange', refresh);
		const t = setInterval(refresh, 10 * 60_000);
		return () => {
			document.removeEventListener('visibilitychange', refresh);
			clearInterval(t);
		};
	});
</script>

<svelte:head><title>Glance · Powder Report</title></svelte:head>

<div class="page glance">
	<!-- The standard header: its top padding keeps content below the phone's status bar / notch. -->
	<header class="page-head">
		<span class="eyebrow">{data.newestFetch ? `Updated ${ago(data.newestFetch)}` : 'Powder Report'}</span>
		<h1>Glance</h1>
	</header>
	{#if !data.hasData}
		<p class="card">No forecast yet.</p>
	{:else}
		{#each [{ label: 'Next 3 days', p: soon }, { label: 'This weekend', p: weekend }] as { label, p } (label)}
			{#if p}
				<a class="card pick" href={resolve('/resort/[id]', { id: p.best.resortId })}>
					<span class="eyebrow">{label}</span>
					<span class="name">{p.best.resortName}</span>
					<span class="big mono">{fmtIn(p.best.rawIn)}</span>
					<span class="line">{p.headline}</span>
				</a>
			{/if}
		{/each}

		<section class="card list">
			<h2 class="eyebrow">Next 72 h · weekend</h2>
			{#each top as t (t.r.id)}
				<a class="row" href={resolve('/resort/[id]', { id: t.r.id })}>
					<span>{t.r.name}</span>
					<span class="mono">{t.n72 ? fmtIn(t.n72.mid) : '–'} · {t.wk ? fmtIn(t.wk.mid) : '–'}</span>
				</a>
			{/each}
		</section>

		<a class="card roads" class:bad={roads.length} href={resolve('/roads')}>
			{#if roads.length}
				🚧 {roads.length} {roads.length === 1 ? 'closure or chain law' : 'closures / chain laws'}: {roads
					.slice(0, 2)
					.map((i) => `${kindLabel(i.event.kind)} ${i.event.route}`)
					.join(', ')}
			{:else}
				✅ No closures or chain law on your routes
			{/if}
		</a>

		<p class="foot"><a href={resolve('/')}>Full forecast</a></p>
	{/if}
</div>

<style>
	.glance {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.glance > .page-head {
		margin-bottom: -4px;
	}
	.pick {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 2px 10px;
		text-decoration: none;
		color: var(--paper);
		background: var(--ink);
	}
	.pick .eyebrow {
		grid-column: 1 / -1;
		color: var(--gold);
	}
	.name {
		font-family: var(--display);
		font-size: 26px;
		line-height: 1.05;
		text-transform: uppercase;
	}
	.big {
		font-size: 34px;
		font-weight: 800;
		color: var(--gold);
		grid-row: 2 / 4;
		grid-column: 2;
		align-self: center;
	}
	.line {
		font-size: 13px;
		opacity: 0.85;
	}
	.list h2 {
		margin: 0 0 4px;
	}
	.row {
		display: flex;
		justify-content: space-between;
		padding: 9px 0;
		font-size: 17px;
		font-weight: 700;
		color: var(--ink);
		text-decoration: none;
		border-top: 1px solid rgba(27, 42, 74, 0.1);
	}
	.roads {
		font-size: 15px;
		font-weight: 700;
		color: var(--ink);
		text-decoration: none;
	}
	.roads.bad {
		background: var(--orange);
		color: var(--paper);
	}
	.foot {
		text-align: center;
		font-size: 13px;
		color: var(--muted);
	}
</style>
