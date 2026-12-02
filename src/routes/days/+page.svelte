<script lang="ts">
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { ago } from '#lib/format.ts';
	import { summarizeGpx, type GpxSummary } from '#lib/core/gpx.ts';
	import { fmtIn } from '#lib/core/snow.ts';
	import { shortDate } from '#lib/core/time.ts';

	let { data, form } = $props();
	let adding = $state(false);
	let syncing = $state(false);
	let gpx = $state<GpxSummary | null>(null);
	let gpxError = $state('');
	let date = $state('');
	let resort = $state('');
	let rating = $state(0);

	const st = $derived(data.stats);
	const groupName = (id: number) => data.groups.find((g) => g.id === id)?.name ?? 'Pass';
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	const maxMonth = $derived(Math.max(1, ...st.months.map((m) => m.days)));
	const fmtVert = (v: number) => (v >= 10000 ? `${Math.round(v / 1000)}k` : v.toLocaleString());
	const nameOf = (id: string | null) => data.resorts.find((r) => r.id === id)?.name ?? 'Somewhere';

	function open() {
		adding = true;
		date = data.today;
		resort = '';
		rating = 0;
		gpx = null;
		gpxError = '';
	}

	// App shortcut "Log a ski day" opens /days?add=1.
	onMount(() => {
		if (page.url.searchParams.get('add')) open();
	});

	async function onFile(e: Event) {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		gpxError = '';
		gpx = null;
		if (!file) return;
		try {
			const s = summarizeGpx(await file.text());
			if (!s.segments.length) throw new Error('no track points');
			gpx = s;
			if (s.date) date = s.date;
		} catch {
			gpxError = "That file didn't look like a GPX track. In Slopes: Logbook → ⋯ → Export As → GPX → Active Time (Lifts & Runs).";
		}
	}
</script>

<svelte:head><title>My days · Powder Tracker</title></svelte:head>

<div class="page">
	<header class="page-head">
		<span class="eyebrow">Season since {shortDate(data.season)}</span>
		<h1>My days</h1>
	</header>

	<section class="stats card">
		<div><span class="display mono">{st.days}</span><span class="lab">days</span></div>
		<div><span class="display mono">{fmtVert(st.vertical)}</span><span class="lab">vert ft</span></div>
		<div><span class="display mono">{st.powderDays}</span><span class="lab">powder days</span></div>
		{#if st.avgRating !== null}<div><span class="display mono">{st.avgRating}</span><span class="lab">avg ★</span></div>{/if}
	</section>
	{#if st.days}
		<section class="card season">
			{#if st.passes.length}
				<p class="passes">
					{#each st.passes as p (p.group)}
						<span class="pass" class:full={p.days !== null && p.used >= p.days}>{groupName(p.group)} {p.used}{p.days !== null ? ` of ${p.days}` : ''}</span>
					{/each}
				</p>
			{/if}
			<div class="months" aria-label="Days by month">
				{#each st.months as m (m.month)}
					<div class="mcol">
						<span class="mbar" style:height="{(m.days / maxMonth) * 44 + 4}px"></span>
						<span class="mlab">{MONTHS[Number(m.month.slice(5)) - 1]}</span>
						<span class="mnum">{m.days}</span>
					</div>
				{/each}
			</div>
			<p class="byres">{st.resorts.map((r) => `${nameOf(r.resort_id)} ${r.days}`).join(' · ')}</p>
			{#if st.best}<p class="byres">Biggest day: {fmtVert(st.best.vertical_ft)} ft at {nameOf(st.best.resort_id)}, {shortDate(st.best.date)}{st.topMph ? ` · top speed ${st.topMph} mph` : ''}</p>{/if}
		</section>
	{/if}

	<section class="card strava">
		<div class="row between">
			<h2 class="eyebrow">Strava</h2>
			{#if data.strava.connected}<span class="muted small">{data.strava.athlete ? `${data.strava.athlete} · ` : ''}synced {data.strava.lastSync ? ago(data.strava.lastSync) : 'never'}</span>{/if}
		</div>
		{#if !data.strava.configured}
			<p class="small">Slopes can post each day to Strava, and the app can pull them in here. It needs a Strava API app first: see “Strava sync” in the README.</p>
		{:else if !data.strava.connected}
			<p class="small">Pull your ski and snowboard days from Strava (Slopes can post to it). Each evening it checks for new ones.</p>
			<form method="GET" action={resolve('/days/strava')} data-sveltekit-reload>
				<input type="hidden" name="connect" value="1" />
				<button class="btn accent small">Connect Strava</button>
			</form>
		{:else}
			{#if data.strava.lastResult}<p class="small">Last sync: {data.strava.lastResult}.</p>{/if}
			<div class="row">
				<form method="POST" action="?/stravaSync" use:enhance={() => { syncing = true; return async ({ update }) => { await update(); syncing = false; }; }}>
					<button class="btn accent small" disabled={syncing}>{syncing ? 'Syncing…' : 'Sync now'}</button>
				</form>
				<form method="POST" action="?/stravaDisconnect" use:enhance={({ cancel }) => { if (!confirm('Disconnect Strava? Days already imported stay.')) cancel(); }}>
					<button class="btn secondary small">Disconnect</button>
				</form>
			</div>
		{/if}
		{#if page.url.searchParams.get('strava') === 'connected'}<p class="ok small" role="status">Strava connected.</p>{/if}
		{#if page.url.searchParams.get('strava') === 'denied'}<p class="err small" role="alert">Strava wasn't connected (cancelled, or the link expired). Try again.</p>{/if}
		{#if page.url.searchParams.get('strava') === 'failed'}<p class="err small" role="alert">Strava connected, but the first sync failed. Try Sync now.</p>{/if}
		{#if form?.synced}<p class="ok small" role="status">{form.synced.added} new day{form.synced.added === 1 ? '' : 's'}{form.synced.merged ? `, ${form.synced.merged} matched to days you'd logged` : ''}.</p>{/if}
	</section>

	{#if form?.added}<p class="ok" role="status">Day logged.</p>{/if}
	{#if form?.error}<p class="err" role="alert">{form.error}</p>{/if}

	{#if !adding}
		<button class="btn accent full" onclick={open}>+ Log a ski day</button>
	{:else}
		<form
			method="POST"
			action="?/add"
			class="card stack"
			use:enhance={() => async ({ update, result }) => {
				await update();
				if (result.type === 'success') adding = false;
			}}
		>
			<h2 class="display">Log a day</h2>
			<label class="field">
				Slopes GPX (optional)
				<input type="file" accept=".gpx,application/gpx+xml,application/xml,text/xml" onchange={onFile} />
			</label>
			{#if gpxError}<p class="err small">{gpxError}</p>{/if}
			{#if gpx}
				<p class="gpx small">
					{gpx.runs} runs · {gpx.lifts} lifts · {gpx.verticalFt.toLocaleString()} ft vert · top {gpx.topMph} mph · {Math.floor(gpx.durationMin / 60)} h {gpx.durationMin % 60} m
				</p>
				<input type="hidden" name="gpx" value={JSON.stringify(gpx)} />
			{/if}
			<div class="grid2">
				<label class="field">Date<input type="date" name="date" bind:value={date} required /></label>
				<label class="field">
					Resort
					<select name="resort" bind:value={resort}>
						<option value="">—</option>
						{#each data.resorts as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
					</select>
				</label>
			</div>
			<fieldset class="rating">
				<legend>How was it?</legend>
				{#each [1, 2, 3, 4, 5] as n (n)}
					<label>
						<input type="radio" name="rating" value={n} bind:group={rating} />
						<span aria-hidden="true">{n <= rating ? '★' : '☆'}</span>
						<span class="sr-only">{n} of 5</span>
					</label>
				{/each}
			</fieldset>
			<label class="field">Notes<textarea name="note" placeholder="Snow, who you went with, what you skied…"></textarea></label>
			<div class="row">
				<button class="btn accent">Save day</button>
				<button type="button" class="btn secondary" onclick={() => (adding = false)}>Cancel</button>
			</div>
			<p class="muted small">Ratings feed the "days like my best days" tuning later. GPX is parsed on your phone; only the totals and lift/run segments are stored.</p>
		</form>
	{/if}

	<div class="stack list">
		{#each data.days as d (d.id)}
			<article class="card day">
				<div class="row between">
					<div>
						<h3 class="display">{nameOf(d.resort_id)}</h3>
						<span class="muted small">{shortDate(d.date)}</span>
					</div>
					<form method="POST" action="?/rate" use:enhance class="stars" aria-label="Rating">
						<input type="hidden" name="id" value={d.id} />
						{#each [1, 2, 3, 4, 5] as n (n)}
							<button name="rating" value={n} aria-label={`Rate ${n} of 5`} aria-pressed={d.rating === n}>{n <= (d.rating ?? 0) ? '★' : '☆'}</button>
						{/each}
					</form>
				</div>
				{#if d.vertical_ft !== null}
					<p class="small mono">{d.runs} runs · {d.vertical_ft?.toLocaleString()} ft · top {d.top_mph} mph</p>
				{/if}
				{#if d.conditions && (d.conditions.measured !== null || d.conditions.forecast !== null)}
					<p class="cond small">
						{#if d.conditions.forecast !== null}Forecast {fmtIn(d.conditions.forecast)} overnight · {/if}
						{#if d.conditions.measured !== null}Measured {fmtIn(d.conditions.measured)} new · {fmtIn(d.conditions.depth)} base{/if}
					</p>
				{/if}
				{#if d.note}<p class="small">{d.note}</p>{/if}
				<form method="POST" action="?/delete" use:enhance={({ cancel }) => { if (!confirm('Delete this day?')) cancel(); }}>
					<input type="hidden" name="id" value={d.id} />
					<button class="linkish small">Delete</button>
				</form>
			</article>
		{:else}
			<div class="card empty">No days yet. Log one after you ski — a rating takes two taps.</div>
		{/each}
	</div>
</div>

<style>
	.strava {
		margin-bottom: 12px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.strava p {
		margin: 0;
	}
	.season {
		margin-top: 10px;
	}
	.passes {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 0 0 10px;
	}
	.pass {
		font-size: 12px;
		font-weight: 800;
		padding: 2px 8px;
		border-radius: 999px;
		background: var(--ink);
		color: var(--paper);
	}
	.pass.full {
		background: var(--danger);
	}
	.months {
		display: flex;
		align-items: flex-end;
		gap: 8px;
		height: 84px;
		margin-bottom: 6px;
	}
	.mcol {
		display: flex;
		flex-direction: column;
		align-items: center;
		flex: 1;
		max-width: 40px;
	}
	.mbar {
		width: 100%;
		background: var(--gold);
		border-radius: 4px 4px 0 0;
	}
	.mlab {
		font-size: 11px;
		color: var(--muted);
	}
	.mnum {
		font-size: 11px;
		font-weight: 800;
	}
	.stats {
		display: flex;
		justify-content: space-around;
		text-align: center;
	}
	.stats div {
		display: flex;
		flex-direction: column;
	}
	.stats .display {
		font-size: 30px;
	}
	.lab {
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--muted);
	}
	.byres {
		font-size: 12.5px;
		color: var(--ink-2);
		font-weight: 600;
		text-align: center;
		margin: 8px 0 12px;
	}
	.full {
		width: 100%;
		margin: 6px 0 4px;
	}
	h2.display {
		font-size: 20px;
	}
	.small {
		font-size: 12.5px;
		margin: 0;
	}
	.gpx {
		background: rgba(232, 169, 46, 0.2);
		padding: 8px;
		border-radius: 6px;
		font-weight: 600;
	}
	.rating {
		border: 0;
		padding: 0;
		margin: 0;
		display: flex;
		gap: 4px;
		align-items: center;
	}
	.rating legend {
		font-size: 13px;
		font-weight: 600;
		color: var(--ink-2);
		margin-bottom: 4px;
	}
	.rating label {
		font-size: 30px;
		line-height: 1;
		color: var(--gold);
		cursor: pointer;
		min-width: 44px;
		min-height: 44px;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.rating input {
		position: absolute;
		opacity: 0;
	}
	.rating input:focus-visible + span {
		outline: 2px solid var(--ink);
	}
	.list {
		margin-top: 14px;
	}
	.day h3 {
		font-size: 17px;
	}
	.between {
		justify-content: space-between;
		align-items: flex-start;
	}
	.stars {
		display: flex;
	}
	.stars button {
		border: 0;
		background: none;
		color: var(--gold);
		font-size: 22px;
		width: 30px;
		height: 36px;
		padding: 0;
		cursor: pointer;
	}
	.cond {
		margin-top: 6px;
		color: var(--ink-2);
		font-weight: 600;
	}
	.day p {
		margin-top: 6px;
	}
	.linkish {
		border: 0;
		background: none;
		color: var(--muted);
		text-decoration: underline;
		padding: 6px 0 0;
		cursor: pointer;
	}
	.ok {
		color: #2f6b3a;
		font-weight: 600;
	}
	.err {
		color: var(--danger);
		font-weight: 600;
	}
</style>
