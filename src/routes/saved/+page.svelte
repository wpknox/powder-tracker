<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import { fmtIn } from '#lib/core/snow.ts';
	import { addDays, dayName, monthDay, parseLocal, shortDate } from '#lib/core/time.ts';
	import { ago } from '#lib/format.ts';

	let { data } = $props();
	let editing = $state<number | null>(null);

	const daysUntil = (d: string) => Math.round((parseLocal(d) - parseLocal(data.today)) / 86400_000);
	const trips = $derived(
		data.items
			.filter((i) => i.kind === 'trip')
			.sort((a, b) => {
				const pa = a.end! < data.today ? 1 : 0;
				const pb = b.end! < data.today ? 1 : 0;
				return pa - pb || (pa ? b.start!.localeCompare(a.start!) : a.start!.localeCompare(b.start!));
			})
	);
	const snaps = $derived(data.items.filter((i) => i.kind === 'snapshot'));

	function tripDays(start: string, end: string): string[] {
		const out: string[] = [];
		for (let d = start; d <= end && out.length < 21; d = addDays(d, 1)) out.push(d);
		return out;
	}
	function countdown(start: string, end: string): string {
		const n = daysUntil(start);
		if (end < data.today) return 'Done';
		if (n <= 0) return 'On now';
		if (n === 1) return 'Tomorrow';
		return `In ${n} days`;
	}
</script>

<svelte:head><title>Saved · Powder Tracker</title></svelte:head>

<div class="page">
	<header class="page-head">
		<span class="eyebrow">Trips &amp; snapshots</span>
		<h1>Saved</h1>
	</header>

	{#if !data.items.length}
		<div class="card empty">
			Nothing saved yet. Open a resort and tap <b>Save this forecast</b> to check it later, or <b>Watch a trip</b> to get a countdown and forecast for your dates.
		</div>
	{/if}

	{#if trips.length}
		<h2 class="section-title">Trip watch</h2>
		<div class="stack">
			{#each trips as t (t.id)}
				{@const days = tripDays(t.start!, t.end!)}
				{@const fc = data.items.find((x) => x.id === t.id)!.nowDays}
				{@const inRange = fc.filter((d) => days.includes(d.date))}
				{@const total = inRange.reduce((a, d) => a + d.day, 0) + inRange.reduce((a, d) => a + d.overnight, 0)}
				{@const meas = days.map((d) => t.measured[d]).filter((x): x is number => x !== null && x !== undefined)}
				<article class="ticket" id={`s${t.id}`} class:past={t.end! < data.today}>
					<div class="body">
						<a class="display name" href={resolve('/resort/[id]', { id: t.resort.id })}>{t.resort.name}</a>
						<span class="muted small">{shortDate(t.start!)} – {shortDate(t.end!)}</span>
						{#if inRange.length}
							<div class="mini" aria-label="Forecast for the trip">
								{#each days as d (d)}
									{@const x = fc.find((f) => f.date === d)}
									<div class="md" class:faded={x?.lowConfidence}>
										<span class="mono">{x ? Math.round(x.overnight + x.day) : ''}</span>
										<i style:height={`${Math.min(40, ((x ? x.overnight + x.day : 0) / 12) * 40)}px`}></i>
										<span class="dl">{dayName(d).slice(0, 2)}</span>
									</div>
								{/each}
							</div>
						{:else if t.end! >= data.today}
							<p class="muted small">Forecast reaches these dates about 15 days out. Check back {daysUntil(t.start!) > 15 ? `around ${monthDay(addDays(t.start!, -15))}` : 'soon'}.</p>
						{/if}
						{#if meas.length}
							<p class="small">Measured during the trip: <b>{fmtIn(meas.reduce((a, b) => a + b, 0))}</b> (SNOTEL)</p>
						{/if}
						{#if editing === t.id}
							<form method="POST" action="?/note" class="row" use:enhance={() => async ({ update }) => { await update(); editing = null; }}>
								<input type="hidden" name="id" value={t.id} />
								<input class="input" name="note" value={t.note ?? ''} maxlength="500" aria-label="Note" />
								<button class="btn small">Save</button>
							</form>
						{:else if t.note}
							<p class="note">{t.note}</p>
						{/if}
						<div class="row actions">
							<button class="chip" onclick={() => (editing = editing === t.id ? null : t.id)}>{t.note ? 'Edit note' : 'Add note'}</button>
							<form method="POST" action="?/delete" use:enhance>
								<input type="hidden" name="id" value={t.id} />
								<button class="chip">Remove</button>
							</form>
						</div>
					</div>
					<div class="stub">
						<span class="tier">{countdown(t.start!, t.end!)}</span>
						<span class="display big">{inRange.length ? fmtIn(total) : '—'}</span>
						<span class="mono small">{inRange.length ? 'forecast' : ''}</span>
					</div>
				</article>
			{/each}
		</div>
	{/if}

	{#if snaps.length}
		<h2 class="section-title">Forecast snapshots</h2>
		<div class="stack">
			{#each snaps as s (s.id)}
				{@const dates = s.snapshot ? s.snapshot.days.slice(0, 7).map((d) => d.date) : []}
				<article class="card" id={`s${s.id}`}>
					<div class="row between">
						<a class="display name" href={resolve('/resort/[id]', { id: s.resort.id })}>{s.resort.name}</a>
						<span class="muted small">saved {ago(s.createdAt)}</span>
					</div>
					{#if s.note}<p class="note">{s.note}</p>{/if}
					{#if s.snapshot}
						<table class="data">
							<thead><tr><th>Day</th><th class="num">Then</th><th class="num">Now</th><th class="num">Fell</th></tr></thead>
							<tbody>
								{#each dates as d (d)}
									{@const then = s.snapshot.days.find((x) => x.date === d)?.snow}
									{@const now = s.nowDays.find((x) => x.date === d)?.snow}
									{@const fell = s.measured[addDays(d, 1)]}
									<tr>
										<td>{shortDate(d)}</td>
										<td class="num">{fmtIn(then)}</td>
										<td class="num" class:up={now !== undefined && then !== undefined && now - then >= 2} class:down={now !== undefined && then !== undefined && then - now >= 2}>
											{d < data.today ? '' : fmtIn(now)}
										</td>
										<td class="num">{fell === undefined || fell === null ? '' : fmtIn(fell)}</td>
									</tr>
								{/each}
							</tbody>
						</table>
						<p class="muted small">Then = forecast when saved. Fell = SNOTEL new snow by the next morning.</p>
					{/if}
					<div class="row actions">
						<button class="chip" onclick={() => (editing = editing === s.id ? null : s.id)}>{s.note ? 'Edit note' : 'Add note'}</button>
						<form method="POST" action="?/delete" use:enhance>
							<input type="hidden" name="id" value={s.id} />
							<button class="chip">Remove</button>
						</form>
					</div>
					{#if editing === s.id}
						<form method="POST" action="?/note" class="row" use:enhance={() => async ({ update }) => { await update(); editing = null; }}>
							<input type="hidden" name="id" value={s.id} />
							<input class="input" name="note" value={s.note ?? ''} maxlength="500" aria-label="Note" />
							<button class="btn small">Save</button>
						</form>
					{/if}
				</article>
			{/each}
		</div>
	{/if}
</div>

<style>
	.ticket {
		display: flex;
		background: var(--paper);
		border-radius: 8px;
		overflow: hidden;
		box-shadow: 0 1px 0 rgba(27, 42, 74, 0.25);
	}
	.ticket.past {
		opacity: 0.7;
	}
	.body {
		flex: 1;
		min-width: 0;
		padding: 12px 12px 10px 14px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.name {
		font-size: 18px;
		color: var(--ink);
		text-decoration: none;
	}
	.small {
		font-size: 12.5px;
		margin: 0;
	}
	.stub {
		width: 104px;
		flex: none;
		border-left: 2px dashed var(--dash);
		background: var(--ink);
		color: var(--paper);
		padding: 10px;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.tier {
		font-size: 10.5px;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--gold);
	}
	.big {
		font-size: 30px;
	}
	.mini {
		display: flex;
		gap: 4px;
		align-items: flex-end;
	}
	.md {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
		min-width: 20px;
		font-size: 10.5px;
	}
	.md i {
		display: block;
		width: 12px;
		background: var(--orange);
		border-radius: 2px 2px 0 0;
		min-height: 1px;
	}
	.md.faded i {
		opacity: 0.4;
	}
	.dl {
		font-weight: 700;
		color: var(--muted);
		text-transform: uppercase;
	}
	.note {
		margin: 0;
		font-size: 13.5px;
		background: rgba(232, 169, 46, 0.18);
		padding: 6px 8px;
		border-radius: 6px;
	}
	.actions {
		gap: 6px;
		margin-top: 4px;
	}
	.between {
		justify-content: space-between;
	}
	table {
		margin-top: 8px;
	}
	.up {
		color: #2f6b3a;
		font-weight: 700;
	}
	.down {
		color: var(--danger);
		font-weight: 700;
	}
	.row .input {
		flex: 1;
		min-width: 0;
	}
</style>
