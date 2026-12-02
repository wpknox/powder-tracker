<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import { flip } from 'svelte/animate';
	import { fmtDrive } from '#lib/core/time.ts';
	import { ROUTE_CHOICES } from '#lib/core/drive.ts';
	import { dragStep, moveItem, sameOrder } from '#lib/core/reorder.ts';
	import type { Resort } from '#lib/core/types.ts';

	let { data, form } = $props();
	let editing = $state<string | null>(null);
	let picked = $state<{ name: string; lat: number; lon: number; elevationFt: number | null; tz: string; region: string } | null>(null);
	let renaming = $state<number | null>(null);
	let crowd = $state<Record<string, number>>({});

	// Pinned order lives here once you change it, so taps and drags show at once
	// and never snap back to an older server copy.
	const serverPinned = $derived(data.resorts.filter((r) => r.pinned).map((r) => r.id));
	let localPinned = $state<string[] | null>(null);
	const pinnedIds = $derived(localPinned ?? serverPinned);
	const byId = $derived(new Map(data.resorts.map((r) => [r.id, r])));
	const pinned = $derived(pinnedIds.map((id) => byId.get(id)).filter((r): r is Resort => !!r));
	const others = $derived(data.resorts.filter((r) => !pinnedIds.includes(r.id)).sort((a, b) => a.name.localeCompare(b.name)));

	// Save status pill.
	let saving = $state(0);
	let flash = $state<'saved' | 'error' | null>(null);
	let flashTimer: ReturnType<typeof setTimeout> | undefined;
	function done(ok: boolean) {
		saving--;
		flash = ok ? 'saved' : 'error';
		clearTimeout(flashTimer);
		flashTimer = setTimeout(() => (flash = null), ok ? 1600 : 4000);
	}

	let seq = 0;
	async function saveOrder() {
		const ids = localPinned ?? [];
		const mine = ++seq;
		const body = new FormData();
		for (const id of ids) body.append('id', id);
		saving++;
		let ok = false;
		try {
			const res = await fetch('?/order', { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } });
			// Only the result type matters; deserialize() from $app/forms throws in dev ("parse before init_transport").
			ok = res.ok && ((await res.json()) as { type: string }).type === 'success';
		} catch (err) {
			console.error('save failed', err);
		}
		done(ok);
		if (mine !== seq) return; // a newer save is on its way
		// On success the local order is what the server holds, so keep showing it.
		// On failure, fall back to the server's copy.
		if (!ok && !drag) localPinned = null;
		refreshAll();
	}

	function setPinned(id: string, on: boolean) {
		const ids = pinnedIds.filter((x) => x !== id);
		localPinned = on ? [...ids, id] : ids;
		saveOrder();
	}

	// Drag to reorder with a finger or a mouse (Pointer Events), or arrow keys on the handle.
	const GAP = 8;
	let listEl = $state<HTMLUListElement>();
	let drag = $state<{ id: string; dy: number } | null>(null);
	let lastY = 0;
	let heights: Record<string, number> = {};

	function grab(e: PointerEvent, id: string) {
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		e.preventDefault();
		heights = {};
		for (const el of listEl?.querySelectorAll<HTMLElement>('[data-id]') ?? []) heights[el.dataset.id!] = el.offsetHeight;
		localPinned = [...pinnedIds];
		lastY = e.clientY;
		drag = { id, dy: 0 };
		navigator.vibrate?.(8);
		// Listen on window: re-rendering the list can drop pointer capture mid-drag.
		window.addEventListener('pointermove', dragMove);
		window.addEventListener('pointerup', drop);
		window.addEventListener('pointercancel', drop);
	}
	function dragMove(e: PointerEvent) {
		if (!drag || !localPinned) return;
		const step = dragStep(localPinned, drag.id, drag.dy + e.clientY - lastY, heights, GAP);
		lastY = e.clientY;
		if (!sameOrder(step.order, localPinned)) localPinned = step.order;
		drag.dy = step.dy;
	}
	function drop() {
		window.removeEventListener('pointermove', dragMove);
		window.removeEventListener('pointerup', drop);
		window.removeEventListener('pointercancel', drop);
		if (!drag) return;
		drag = null;
		if (localPinned && !sameOrder(localPinned, serverPinned)) saveOrder();
	}
	function pillText(saving: number, flash: 'saved' | 'error' | null) {
		if (saving > 0) return 'Saving…';
		return flash === 'saved' ? 'Saved ✓' : "Couldn't save. Check your connection.";
	}
	function keyMove(e: KeyboardEvent, id: string) {
		const d = ({ ArrowUp: -1, ArrowDown: 1 } as Record<string, number>)[e.key] ?? 0;
		if (!d) return;
		e.preventDefault();
		const i = pinnedIds.indexOf(id);
		if (i + d < 0 || i + d >= pinnedIds.length) return;
		localPinned = moveItem(pinnedIds, id, i + d);
		saveOrder();
	}

	const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
	/** enhance for forms that change things: shows the save pill, runs `after` on success. */
	const tracked =
		(after?: () => void, reset = false) =>
		() => {
			saving++;
			return async ({ update, result }: { update: (o?: { reset?: boolean }) => Promise<void>; result: { type: string } }) => {
				await update({ reset });
				done(result.type === 'success');
				if (result.type === 'success') after?.();
			};
		};
	/** Like tracked(), but asks first; a "no" cancels the submit. */
	const confirmed =
		(question: string) =>
		({ cancel }: { cancel: () => void }) => {
			const ok = confirm(question);
			if (!ok) cancel();
			return ok ? tracked()() : undefined;
		};
</script>

<svelte:head><title>Organize · Powder Tracker</title></svelte:head>

{#snippet routePicker(current: string | null)}
	{@const kind = current?.startsWith('i70:') ? 'i70' : (current ?? '')}
	<div class="grid2">
		<label class="field">Route from Denver
			<select name="route_kind" value={kind}>
				{#each ROUTE_CHOICES as c (c.key)}<option value={c.key}>{c.label}</option>{/each}
			</select>
		</label>
		<label class="field">I-70 exit (if I-70)<input type="number" name="route_exit" min="60" max="259" value={current?.startsWith('i70:') ? current.slice(4) : ''} inputmode="numeric" /></label>
	</div>
	<p class="muted small">Gives it weekend traffic, live COtrip roads and the drive home. Exit numbers are I-70 mile markers (Copper is 195, Vail 176, Glenwood 116).</p>
{/snippet}

{#snippet editor(r: Resort)}
	<form method="POST" action="?/update" class="edit stack" use:enhance={tracked(() => (editing = null))}>
		<input type="hidden" name="id" value={r.id} />
		<div class="grid2">
			<label class="field">Name<input name="name" value={r.name} /></label>
			<label class="field">Region<input name="region" value={r.region} /></label>
			<label class="field">Base (ft)<input type="number" name="base_ft" value={r.base_ft} inputmode="numeric" /></label>
			<label class="field">Summit (ft)<input type="number" name="summit_ft" value={r.summit_ft} inputmode="numeric" /></label>
			<label class="field">Forecast at (ft)<input type="number" name="forecast_ft" value={r.forecast_ft} inputmode="numeric" /></label>
			<label class="field">Drive (min)<input type="number" name="drive_min" value={r.drive_min} inputmode="numeric" /></label>
			<label class="field">Skiable acres<input type="number" name="acres" value={r.acres} inputmode="numeric" /></label>
			<label class="field">Snow ratio tune<input type="number" name="ratio_adj" value={r.ratio_adj} step="0.05" min="0.5" max="2" /></label>
		</div>
		{#if data.ratioTips[r.id]}
			{@const t = data.ratioTips[r.id]}
			<p class="small tune">
				Over {t.storms} storms SNOTEL measured {t.bias >= 1 ? 'more' : 'less'} than forecast ({Math.round(t.bias * 100)}%). Suggested tune: <b>{t.suggested}</b>.
				<button type="submit" formaction="?/ratio" name="suggested" value={t.suggested} class="apply">Apply</button>
			</p>
		{/if}
		<label class="field">
			Crowd draw on powder days: {Math.round((crowd[r.id] ?? r.crowd) * 100)}%
			<input type="range" name="crowd" min="0" max="1" step="0.05" value={r.crowd} oninput={(e) => (crowd[r.id] = Number(e.currentTarget.value))} />
		</label>
		{#if r.custom}{@render routePicker(r.route)}{/if}
		<label class="field">SNOTEL stations (triplets)<input name="snotel" value={r.snotel.join(', ')} placeholder="602:CO:SNTL" autocapitalize="characters" /></label>
		<label class="field">Snow report URL<input name="report_url" value={r.report_url ?? ''} inputmode="url" /></label>
		<label class="field">Webcams URL<input name="cams_url" value={r.cams_url ?? ''} inputmode="url" /></label>
		{#if data.groups.length}
			<fieldset class="groups">
				<legend>Groups</legend>
				{#each data.groups as g (g.id)}
					<label class="chk"><input type="checkbox" name="group" value={g.id} checked={r.groups.includes(g.id)} /><span class="chip">{g.name}</span></label>
				{/each}
			</fieldset>
		{/if}
		<p class="muted small">"Forecast at" is where the forecast is pulled: about ⅔ of the way up. "Snow ratio tune" scales the snow ratio (1 = default) once you've compared forecasts with SNOTEL.</p>
		<div class="row">
			<button class="btn accent small">Save</button>
			<button type="button" class="btn secondary small" onclick={() => (editing = null)}>Cancel</button>
		</div>
	</form>
	<form method="POST" action="?/remove" use:enhance={confirmed(`Remove ${r.name}? Its forecasts go with it.`)}>
		<input type="hidden" name="id" value={r.id} />
		<button class="linkish">Remove {r.name}</button>
	</form>
{/snippet}

<div class="page">
	<header class="page-head">
		<a class="back" href={resolve('/')}>‹ Forecast</a>
		<h1>Organize</h1>
		<p class="lead">Pin the resorts you care about, put them in your order, and group them. <a href={resolve('/help')}>How it works</a></p>
	</header>

	{#if form?.error}<p class="err" role="alert">{form.error}</p>{/if}
	{#if form?.added}<p class="ok" role="status">Added and pinned{form.station ? ` · SNOTEL: ${form.station}` : ' · no SNOTEL station within 30 km'}.</p>{/if}

	<h2 class="section-title">Pinned · your order</h2>
	{#if pinned.length > 1}<p class="muted small hint">Drag ⠿ to reorder.</p>{/if}
	<ul class="list" bind:this={listEl}>
		{#each pinned as r (r.id)}
			<li
				class="card item"
				class:dragging={drag?.id === r.id}
				data-id={r.id}
				style:transform={drag?.id === r.id ? `translateY(${drag.dy}px)` : undefined}
				animate:flip={{ duration: drag?.id === r.id ? 0 : 160 }}
			>
				<div class="row between">
					{#if pinned.length > 1}
						<button
							class="handle"
							aria-label={`Reorder ${r.name}. Use the up and down arrow keys.`}
							onpointerdown={(e) => grab(e, r.id)}
							onkeydown={(e) => keyMove(e, r.id)}
						>
							<svg width="14" height="22" viewBox="0 0 14 22" aria-hidden="true" fill="currentColor">
								{#each [4, 11, 18] as y (y)}<circle cx="4" cy={y} r="2" /><circle cx="10" cy={y} r="2" />{/each}
							</svg>
						</button>
					{/if}
					<div class="nm grow">
						<b>{r.name}</b>
						<span class="muted small">{r.region} · {fmtDrive(r.drive_min)}</span>
					</div>
					<div class="row tools">
						<button class="icon-btn star" aria-pressed="true" aria-label={`Unpin ${r.name}`} onclick={() => setPinned(r.id, false)}>★</button>
						<button class="icon-btn" aria-label={`Edit ${r.name}`} aria-expanded={editing === r.id} onclick={() => (editing = editing === r.id ? null : r.id)}>✎</button>
					</div>
				</div>
				{#if editing === r.id}{@render editor(r)}{/if}
			</li>
		{:else}
			<li class="card empty">Nothing pinned. Tap ☆ below.</li>
		{/each}
	</ul>

	{#if others.length}
		<h2 class="section-title">Other resorts</h2>
		<ul class="list">
			{#each others as r (r.id)}
				<li class="card item" animate:flip={{ duration: 160 }}>
					<div class="row between">
						<div class="nm">
							<b>{r.name}</b>
							<span class="muted small">{r.region} · {fmtDrive(r.drive_min)}</span>
						</div>
						<div class="row tools">
							<button class="icon-btn star" aria-pressed="false" aria-label={`Pin ${r.name}`} onclick={() => setPinned(r.id, true)}>☆</button>
							<button class="icon-btn" aria-label={`Edit ${r.name}`} aria-expanded={editing === r.id} onclick={() => (editing = editing === r.id ? null : r.id)}>✎</button>
						</div>
					</div>
					{#if editing === r.id}{@render editor(r)}{/if}
				</li>
			{/each}
		</ul>
	{/if}

	<h2 class="section-title">Groups</h2>
	<div class="card stack">
		{#each data.groups as g (g.id)}
			<div class="row between grow">
				{#if renaming === g.id}
					<form method="POST" action="?/renameGroup" class="row grow" use:enhance={tracked(() => (renaming = null))}>
						<input type="hidden" name="id" value={g.id} />
						<input class="input" name="name" value={g.name} maxlength="30" aria-label="Group name" />
						<button class="btn small">Save</button>
					</form>
				{:else}
					<span><b>{g.name}</b> <span class="muted small">· {data.resorts.filter((r) => r.groups.includes(g.id)).map((r) => r.name).join(', ') || 'empty'}</span></span>
					<div class="row tools">
						<button class="icon-btn" aria-label={`Rename ${g.name}`} onclick={() => (renaming = g.id)}>✎</button>
						<form method="POST" action="?/deleteGroup" use:enhance={confirmed(`Delete group ${g.name}?`)}>
							<input type="hidden" name="id" value={g.id} />
							<button class="icon-btn" aria-label={`Delete ${g.name}`}>✕</button>
						</form>
					</div>
				{/if}
			</div>
		{/each}
		<form method="POST" action="?/addGroup" class="row" use:enhance={tracked(undefined, true)}>
			<input class="input grow" name="name" placeholder="New group, e.g. Weekend trips" maxlength="30" aria-label="New group name" />
			<button class="btn small">Add</button>
		</form>
		<p class="muted small">Add resorts to groups with ✎ above or on a resort's page. Groups show as filters on the Forecast tab.</p>
	</div>

	<h2 class="section-title">Add a resort</h2>
	<div class="card stack">
		<form method="POST" action="?/search" class="row" use:enhance={keep}>
			<input class="input grow" name="q" placeholder="Search: Taos, Alta, Wolf Creek…" value={form?.q ?? ''} aria-label="Search for a place" />
			<button class="btn small">Search</button>
		</form>
		{#if form?.results && !picked}
			<ul class="results">
				{#each form.results as g (`${g.lat},${g.lon}`)}
					<li>
						<button class="pickrow" onclick={() => (picked = { name: g.name, lat: g.lat, lon: g.lon, elevationFt: g.elevationFt, tz: g.tz, region: g.admin1 ?? '' })}>
							<b>{g.name}</b>
							<span class="muted small">{[g.admin1, g.country].filter(Boolean).join(', ')}{g.elevationFt ? ` · ${g.elevationFt.toLocaleString()} ft` : ''}</span>
						</button>
					</li>
				{:else}
					<li class="muted small">No matches.</li>
				{/each}
			</ul>
		{/if}
		{#if picked}
			<form method="POST" action="?/add" class="stack" use:enhance={() => async ({ update, result }) => { await update(); if (result.type === 'success') picked = null; }}>
				<input type="hidden" name="lat" value={picked.lat} />
				<input type="hidden" name="lon" value={picked.lon} />
				<input type="hidden" name="tz" value={picked.tz} />
				<div class="grid2">
					<label class="field">Name<input name="name" value={picked.name} required /></label>
					<label class="field">Region<input name="region" value={picked.region} /></label>
					<label class="field">Base (ft)<input type="number" name="base_ft" value={picked.elevationFt ?? ''} required inputmode="numeric" /></label>
					<label class="field">Summit (ft)<input type="number" name="summit_ft" required inputmode="numeric" /></label>
					<label class="field">Drive (min)<input type="number" name="drive_min" value="180" inputmode="numeric" /></label>
					<label class="field">Skiable acres<input type="number" name="acres" value="2000" inputmode="numeric" /></label>
				</div>
				{@render routePicker(null)}
				<p class="muted small">Location {picked.lat.toFixed(3)}, {picked.lon.toFixed(3)}. Search results are towns or peaks, so check the base elevation. The nearest SNOTEL station is linked for you.</p>
				<div class="row">
					<button class="btn accent small">Add &amp; pin</button>
					<button type="button" class="btn secondary small" onclick={() => (picked = null)}>Back</button>
				</div>
			</form>
		{/if}
	</div>
</div>

{#if saving > 0 || flash}
	<div class="savepill" class:err={!saving && flash === 'error'} role="status" aria-live="polite">
		{pillText(saving, flash)}
	</div>
{/if}

<style>
	.tune {
		margin: 0;
		background: rgba(232, 169, 46, 0.18);
		border-radius: 6px;
		padding: 6px 8px;
	}
	.apply {
		border: 0;
		background: none;
		color: var(--link);
		text-decoration: underline;
		padding: 0 0 0 4px;
		font: inherit;
		font-weight: 700;
		cursor: pointer;
	}
	.back {
		color: var(--ink);
		font-weight: 700;
		text-decoration: none;
		min-height: 36px;
		display: inline-flex;
		align-items: center;
	}
	.lead {
		margin: 4px 0 0;
		font-size: 14px;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.item {
		padding: 8px 8px 8px 14px;
	}
	.card.item + .card.item {
		margin-top: 0;
	}
	.between {
		justify-content: space-between;
	}
	.nm {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.tools {
		gap: 0;
	}
	.tools form {
		display: flex;
	}
	.icon-btn {
		font-size: 16px;
	}
	.hint {
		margin: -4px 0 8px;
	}
	.item {
		position: relative;
	}
	.item.dragging {
		z-index: 5;
		box-shadow: 0 10px 24px rgba(27, 42, 74, 0.28);
		scale: 1.02;
	}
	.handle {
		flex: none;
		width: 40px;
		height: 44px;
		margin-left: -10px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 0;
		background: none;
		color: var(--muted);
		cursor: grab;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}
	.dragging .handle {
		cursor: grabbing;
		color: var(--ink);
	}
	.handle:focus-visible {
		outline: 2px solid var(--gold);
		border-radius: 8px;
	}
	.savepill {
		position: fixed;
		left: 50%;
		translate: -50% 0;
		bottom: calc(var(--nav-h) + var(--safe-b) + 12px);
		z-index: 30;
		background: var(--ink);
		color: var(--paper);
		font-weight: 700;
		font-size: 13px;
		padding: 8px 16px;
		border-radius: 999px;
		box-shadow: 0 6px 18px rgba(27, 42, 74, 0.3);
		white-space: nowrap;
	}
	.savepill.err {
		background: var(--danger);
	}
	.star {
		color: var(--gold);
		font-size: 22px;
	}
	.small {
		font-size: 12.5px;
	}
	.edit {
		margin: 10px 6px 6px 0;
		padding-top: 10px;
		border-top: 2px dashed var(--dash);
	}
	.groups {
		border: 0;
		padding: 0;
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.groups legend {
		font-size: 13px;
		font-weight: 600;
		color: var(--ink-2);
		margin-bottom: 4px;
	}
	.chk input {
		position: absolute;
		opacity: 0;
	}
	.chk input:checked + .chip {
		background: var(--ink);
		color: var(--paper);
	}
	.chk input:focus-visible + .chip {
		outline: 2px solid var(--gold);
	}
	.grow {
		flex: 1;
		min-width: 0;
	}
	.results {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.pickrow {
		width: 100%;
		text-align: left;
		border: 0;
		background: none;
		padding: 10px 4px;
		border-bottom: 1px dashed var(--dash);
		display: flex;
		flex-direction: column;
		cursor: pointer;
		min-height: 44px;
	}
	.linkish {
		border: 0;
		background: none;
		color: var(--danger);
		text-decoration: underline;
		padding: 8px 0 2px;
		font-size: 13px;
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
