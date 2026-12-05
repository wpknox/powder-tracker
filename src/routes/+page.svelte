<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { refreshAll } from '$app/navigation';
	import TicketCard from '#lib/components/TicketCard.svelte';
	import PickCard from '#lib/components/PickCard.svelte';
	import RefreshButton from '#lib/components/RefreshButton.svelte';
	import RoadBanner from '#lib/components/RoadBanner.svelte';
	import DumpBoard from '#lib/components/DumpBoard.svelte';
	import { makePick, rankValue, type PickWindow } from '#lib/core/recommend.ts';
	import { dayName, parseLocal, shortDate } from '#lib/core/time.ts';
	import { ago } from '#lib/format.ts';

	let { data } = $props();

	type Sort = 'mine' | 'snow' | 'best' | 'drive';
	let view = $state<string>('pinned');
	let sort = $state<Sort>('mine');
	let when = $state<PickWindow>('soon');
	let override = $state<Record<string, boolean>>({});
	let ready = $state(false);

	const today = $derived(data.nowHour.slice(0, 10));
	// One weekend day on its own (a Sat / Sun chip), or null for the best of the weekend.
	let wkPick = $state<string | null>(null);
	// The pick over both can already be Sunday only (Saturday after 10 am): that's the Sunday chip.
	const wkDay = $derived.by(() => {
		if (wkPick && data.weekendDays.includes(wkPick)) return wkPick;
		return data.weekend.length === 1 && data.weekendDays.length > 1 ? data.weekend[0] : null;
	});
	const showDayChips = $derived(data.weekendDays.length > 1);
	const best = $derived.by(() => {
		if (when !== 'weekend') return data.best;
		return wkDay ? (data.bestByDay[wkDay] ?? {}) : data.bestWeekend;
	});
	const wkSnow = (id: string) => (wkDay ? data.cards[id]?.daySnow[wkDay] : data.cards[id]?.weekendSnow) ?? null;
	const stakeSpan = $derived(wkDay ? dayName(wkDay) : 'Sat–Sun');
	const dayChip = (d: string) => (d === today ? `${dayName(d)} · today` : dayName(d));
	const daysOut = (d: string) => Math.round((parseLocal(d) - parseLocal(today)) / 86400_000);
	const weekendNote = $derived.by(() => {
		const w = data.weekend;
		if (!w.length) return null;
		const span = w.length === 2 ? `${shortDate(w[0])} – ${shortDate(w[1])}` : shortDate(w[0]);
		const far = daysOut(w[0]);
		return far > 3 ? `${span} · ${far}+ days out, so this will still move.` : span;
	});
	const resorts = $derived(data.resorts.map((r) => ({ ...r, pinned: override[r.id] ?? r.pinned })));
	const pinnedCount = $derived(resorts.filter((r) => r.pinned).length);

	const visible = $derived.by(() => {
		let list = resorts;
		if (view === 'pinned') list = list.filter((r) => r.pinned);
		else if (view.startsWith('g:')) list = list.filter((r) => r.groups.includes(Number(view.slice(2))));
		const snow = (id: string) =>
			(when === 'weekend' ? wkSnow(id)?.mid : data.cards[id]?.summary?.next72.mid) ?? -1;
		const score = (id: string) => {
			const b = best[id];
			return b ? rankValue(b, when) : -99;
		};
		const sorted = [...list];
		if (sort === 'snow') sorted.sort((a, b) => snow(b.id) - snow(a.id));
		else if (sort === 'best') sorted.sort((a, b) => score(b.id) - score(a.id) || snow(b.id) - snow(a.id));
		else if (sort === 'drive') sorted.sort((a, b) => a.drive_min - b.drive_min);
		// My order: pinned in your Organize order, then everything else A–Z.
		else sorted.sort((a, b) => Number(b.pinned) - Number(a.pinned) || (a.pinned ? a.sort_order - b.sort_order : 0) || a.name.localeCompare(b.name));
		return sorted;
	});

	const pick = $derived(
		makePick(Object.fromEntries(visible.map((r) => [r.id, best[r.id] ?? null])), today, when)
	);

	onMount(() => {
		const v = localStorage.getItem('pt.view');
		const s = localStorage.getItem('pt.sort') as Sort | null;
		if (localStorage.getItem('pt.when') === 'weekend') when = 'weekend';
		// App shortcut "This weekend" opens /?when=weekend.
		const q = new URLSearchParams(location.search).get('when');
		if (q === 'weekend' || q === 'soon') when = q;
		if (v && (v === 'all' || v === 'pinned' || data.groups.some((g) => `g:${g.id}` === v))) view = v;
		if (s) sort = s;
		if (view === 'pinned' && pinnedCount === 0) view = 'all';
		ready = true;
	});

	$effect(() => {
		if (!ready) return;
		localStorage.setItem('pt.view', view);
		localStorage.setItem('pt.sort', sort);
		localStorage.setItem('pt.when', when);
	});

	async function togglePin(id: string, pinned: boolean) {
		override[id] = pinned;
		const body = new FormData();
		body.set('id', id);
		body.set('pinned', pinned ? '1' : '0');
		const ok = await fetch(data.role === 'friend' ? '/me?/pin' : '?/pin', { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } })
			.then(async (res) => res.ok && ((await res.json()) as { type: string }).type === 'success')
			.catch(() => false);
		// Keep the override on success: it is what the server now holds, even if the refetch lags.
		if (ok) await refreshAll();
		else delete override[id];
	}

	const owner = $derived(data.role === 'owner');

	const stale = $derived(
		data.newestFetch ? Date.now() - Date.parse(data.newestFetch) > 3 * 3600_000 : false
	);
</script>

<svelte:head>
	<title>Powder Report</title>
</svelte:head>

<div class="page">
	<header class="page-head">
		<svg class="sun" aria-hidden="true" width="200" height="90" viewBox="0 0 200 90">
			<path d="M20 90 A 80 80 0 0 1 180 90 Z" fill="#D9541E"></path>
			<path d="M42 90 A 58 58 0 0 1 158 90 Z" fill="#E8A92E"></path>
			<path d="M64 90 A 36 36 0 0 1 136 90 Z" fill="#F2E3C6"></path>
		</svg>
		<div class="head-row">
			<span class="eyebrow">
				{shortDate(today)}{#if data.newestFetch}&ensp;·&ensp;updated {ago(data.newestFetch)}{/if}
			</span>
			{#if owner}<RefreshButton compact />{/if}
		</div>
		<h1>Powder Report</h1>
		{#if pick}
			<p class="headline">{pick.headline}</p>
		{/if}
	</header>

	{#if !data.hasData}
		<div class="card welcome">
			<h2 class="display">First run</h2>
			<p>Pulling forecasts from Open-Meteo (HRRR, ECMWF, GFS), ensemble ranges, NWS and SNOTEL. This takes about 20 seconds; after that a cron keeps it fresh every hour.</p>
			{#if owner}<RefreshButton auto label="Fetch forecasts" />{/if}
		</div>
	{:else if stale}
		<div class="card stale" role="status">
			<span>Forecast last updated {ago(data.newestFetch!)}.</span>
			{#if owner}<RefreshButton label="Refresh" />{/if}
		</div>
	{/if}

	<RoadBanner
		roads={data.roads}
		resortIds={visible.map((r) => r.id)}
		names={Object.fromEntries(data.resorts.map((r) => [r.id, r.name]))}
	/>

	{#if data.hasData}
		<div class="when" role="group" aria-label="Pick for">
			<button class="seg" aria-pressed={when === 'soon'} onclick={() => (when = 'soon')}>Next 3 days</button>
			<button class="seg" aria-pressed={when === 'weekend'} onclick={() => (when = 'weekend')}>This weekend</button>
		</div>
		{#if when === 'weekend' && showDayChips}
			<div class="days" role="group" aria-label="Weekend day">
				{#if data.weekend.length > 1}
					<button class="chip" aria-pressed={wkDay === null} onclick={() => (wkPick = null)}>Both days</button>
				{/if}
				{#each data.weekendDays as d (d)}
					<button class="chip" aria-pressed={wkDay === d} onclick={() => (wkPick = d)}>{dayChip(d)}</button>
				{/each}
			</div>
		{/if}
		{#if when === 'weekend' && wkDay}
			<p class="when-note">{shortDate(wkDay)} only{wkDay === data.weekend[0] && data.weekend.length === 1 && wkPick === null ? ': Saturday is under way, so the pick is for Sunday' : ''}.</p>
		{:else if when === 'weekend' && weekendNote}<p class="when-note">{weekendNote}</p>{/if}
	{/if}

	{#if pick && (pick.best.rawIn >= 0.5 || when === 'weekend')}
		<PickCard {pick} {today} />
	{/if}

	<div class="toolbar">
		<div class="views" role="group" aria-label="Show">
			<button class="chip" aria-pressed={view === 'pinned'} onclick={() => (view = 'pinned')}>★ Pinned</button>
			<button class="chip" aria-pressed={view === 'all'} onclick={() => (view = 'all')}>All</button>
			{#each data.groups as g (g.id)}
				<button class="chip" aria-pressed={view === `g:${g.id}`} onclick={() => (view = `g:${g.id}`)}>{g.name}</button>
			{/each}
		</div>
		<label class="sort">
			<span class="sr-only">Sort</span>
			<select bind:value={sort} class="input">
				<option value="mine">My order</option>
				<option value="best">Best bet</option>
				<option value="snow">Most snow</option>
				<option value="drive">Closest</option>
			</select>
		</label>
	</div>

	<main class="list">
		{#each visible as r (r.id)}
			<TicketCard
				resort={r}
				summary={data.cards[r.id]?.summary ?? null}
				obs={data.cards[r.id]?.obs ?? null}
				best={best[r.id] ?? null}
				showSki={when === 'weekend'}
				pass={data.cards[r.id]?.pass ?? null}
				weekend={when === 'weekend' ? wkSnow(r.id) : null}
				span={stakeSpan}
				onpin={owner || data.role === 'friend' ? togglePin : undefined}
			/>
		{:else}
			<div class="card empty">
				{#if view === 'pinned'}
					Nothing pinned yet. Tap ☆ on a resort under <button class="linkish" onclick={() => (view = 'all')}>All</button> to pin it here.
				{:else}
					No resorts in this group yet. Add some on the <a href={resolve('/manage')}>Organize</a> page.
				{/if}
			</div>
		{/each}
	</main>

	<DumpBoard
		rows={visible.map((r) => ({
			id: r.id,
			name: r.name,
			last3: data.cards[r.id]?.obs?.new72 ?? null,
			next7: data.cards[r.id]?.next7 ?? null
		}))}
	/>

	<div class="legend">
		<span><i style:background="var(--go)"></i>Go</span>
		<span><i style:background="var(--gold)"></i>Worth it</span>
		<span><i style:background="var(--ink)"></i>Skip</span>
		<span>· Chair = 6 hrs · Stake = {when === 'weekend' ? stakeSpan : '72 h'}, band = likely range</span>
	</div>

	<div class="manage">
		{#if owner}<a class="btn secondary small" href={resolve('/manage')}>Organize resorts</a>{/if}
		<a class="btn secondary small" href={resolve('/glance')}>Glance view</a>
		<a class="btn secondary small" href={resolve('/help')}>How it works</a>
	</div>

	<p class="credit">
		Weather data by <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0) · NWS · NRCS SNOTEL.
		Ratings are rules you can read, not gospel.
	</p>
</div>

<style>
	.sun {
		position: absolute;
		right: -40px;
		top: calc(var(--safe-t) - 4px);
	}
	.head-row {
		position: relative;
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-right: -8px;
	}
	h1 {
		position: relative;
		font-size: 38px !important;
	}
	.headline {
		position: relative;
		margin: 4px 0 0;
		max-width: 260px;
		font-size: 14px;
		font-weight: 500;
		line-height: 1.35;
	}
	.when {
		display: grid;
		grid-template-columns: 1fr 1fr;
		background: rgba(27, 42, 74, 0.08);
		border-radius: 999px;
		padding: 3px;
		margin: 4px 0 8px;
	}
	.seg {
		border: 0;
		background: none;
		border-radius: 999px;
		min-height: 38px;
		font: inherit;
		font-size: 13.5px;
		font-weight: 700;
		color: var(--ink-2);
		cursor: pointer;
		touch-action: manipulation;
	}
	.seg[aria-pressed='true'] {
		background: var(--ink);
		color: var(--paper);
	}
	.days {
		display: flex;
		justify-content: center;
		gap: 6px;
		margin: -2px 0 8px;
	}
	.when-note {
		margin: -2px 0 8px;
		font-size: 12.5px;
		color: var(--muted);
		text-align: center;
	}
	.welcome h2 {
		font-size: 20px;
		margin-bottom: 6px;
	}
	.welcome p {
		margin: 0 0 12px;
		font-size: 14px;
	}
	.welcome,
	.stale {
		margin-bottom: 12px;
	}
	.stale {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		font-size: 14px;
	}
	.toolbar {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 4px 0 10px;
	}
	.views {
		flex: 1;
		display: flex;
		gap: 6px;
		overflow-x: auto;
		scrollbar-width: none;
		padding: 2px;
		margin: -2px;
	}
	.views::-webkit-scrollbar {
		display: none;
	}
	.sort select {
		min-height: 34px;
		padding: 4px 8px;
		font-size: 13px;
		font-weight: 600;
		border-radius: 999px;
		background: var(--paper);
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.linkish {
		border: 0;
		background: none;
		color: var(--link);
		text-decoration: underline;
		padding: 0;
		cursor: pointer;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		column-gap: 12px;
		row-gap: 4px;
		align-items: center;
		font-size: 11.5px;
		font-weight: 600;
		color: var(--ink-2);
		padding: 10px 4px 0;
	}
	.legend span {
		display: flex;
		align-items: center;
		gap: 5px;
	}
	.legend i {
		width: 12px;
		height: 12px;
		border-radius: 3px;
	}
	.manage {
		display: flex;
		justify-content: center;
		gap: 8px;
		margin-top: 18px;
	}
</style>
