<script lang="ts">
	import { resolve } from '$app/paths';
	import { conditionText, kindLabel, ROAD_STALE_MS, type CorridorIssue } from '#lib/core/roads.ts';
	import { ago } from '#lib/format.ts';

	let { data } = $props();

	/** Corridors in the order you'd think of them from Denver. */
	const CORRIDORS: { name: string; routes: string[] }[] = [
		{ name: 'I-70 mountain corridor', routes: ['I-70'] },
		{ name: 'Berthoud & Rabbit Ears (US 40)', routes: ['US 40'] },
		{ name: 'US 285 & Hoosier Pass (CO 9)', routes: ['US 285', 'CO 9'] },
		{ name: 'Keystone & A-Basin (US 6)', routes: ['US 6'] },
		{ name: 'Boulder Canyon (CO 119)', routes: ['CO 119'] }
	];
	const dirWord: Record<string, string> = { E: 'eastbound', W: 'westbound', N: 'northbound', S: 'southbound', both: '' };

	const groups = $derived(
		CORRIDORS.map((c) => ({ ...c, issues: data.issues.filter((i) => c.routes.includes(i.event.route)) }))
	);
	const stale = $derived(!data.fetchedAt || Date.now() - Date.parse(data.fetchedAt) > ROAD_STALE_MS);
	const who = (i: CorridorIssue) => i.resorts.map((id) => data.names[id] ?? id).join(', ');
	const headline = (i: CorridorIssue) => (i.event.kind === 'condition' ? conditionText(i.event) : kindLabel(i.event.kind));
	const mp = (i: CorridorIssue) => {
		const m = i.event.mp;
		if (!m) return '';
		return m[0] === m[1] ? `MP ${m[0]}` : `MP ${m[0]}–${m[1]}`;
	};
</script>

<svelte:head><title>Roads · Powder Report</title></svelte:head>

<div class="page">
	<header class="page-head">
		<span class="eyebrow">
			{#if data.fetchedAt}Live from COtrip · {ago(data.fetchedAt)}{:else}COtrip{/if}
		</span>
		<h1>Roads</h1>
		<p class="sub">Closures, chain and traction law, crashes and road conditions on the drives to your resorts.</p>
	</header>

	{#if stale}
		<div class="card note" role="status">
			{#if data.fetchedAt}Road data was last updated {ago(data.fetchedAt)}, so it isn't counted in leave times.{:else}No road data yet. It loads within 20 minutes of a deploy.{/if}
		</div>
	{/if}

	{#each groups as g (g.name)}
		<section class="card corridor">
			<h2>{g.name}</h2>
			{#if g.issues.length}
				<ul>
					{#each g.issues as i (i.event.id)}
						<li class:home={!i.outbound}>
							<div class="row1">
								<span class="badge k-{i.event.kind}">{headline(i)}</span>
								<span class="dir">{i.event.route} {dirWord[i.event.dir]}</span>
								{#if !i.outbound}<span class="tag">drive home</span>{/if}
							</div>
							{#if i.event.where}<p class="where">{i.event.where}{mp(i) ? ` · ${mp(i)}` : ''}</p>{/if}
							<p class="meta">
								→ {who(i)} · updated {ago(new Date(i.event.updated).toISOString())} ·
								<a href={`https://www.cotrip.org/events/${encodeURIComponent(i.event.id)}`} target="_blank" rel="noopener">COtrip ↗</a>
							</p>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="clear">Nothing reported.</p>
			{/if}
		</section>
	{/each}

	{#if data.history.length}
		<section class="card corridor">
			<h2>This season so far</h2>
			<table class="hist">
				<thead><tr><th>Road</th><th>What</th><th>Times</th><th>Hours</th><th>Weekend</th></tr></thead>
				<tbody>
					{#each data.history.slice(0, 12) as h (h.route + h.kind)}
						<tr><td>{h.route}</td><td>{kindLabel(h.kind)}</td><td>{h.count}</td><td>{h.hours}</td><td>{h.weekend}</td></tr>
					{/each}
				</tbody>
			</table>
			<p class="clear small">Counted from what COtrip reported while the app was checking. “Weekend” is how many started on a Saturday or Sunday.</p>
		</section>
	{/if}

	<div class="links">
		<a class="btn secondary small" href="https://www.cotrip.org/" target="_blank" rel="noopener">COtrip map & cameras ↗</a>
		<a class="btn secondary small" href={resolve('/help')}>How roads affect leave times</a>
	</div>
	<p class="credit">
		Data: Colorado Department of Transportation, COtrip. Checked every 10–20 minutes; always check COtrip or the
		COtrip Planner app before you go.
	</p>
</div>

<style>
	.sub {
		margin: 4px 0 0;
		font-size: 13.5px;
		max-width: 300px;
	}
	.note {
		margin-bottom: 10px;
		font-size: 14px;
	}
	.corridor {
		margin-bottom: 10px;
	}
	h2 {
		font-family: var(--display);
		font-size: 15px;
		margin: 0 0 6px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	li.home {
		opacity: 0.72;
	}
	.row1 {
		display: flex;
		align-items: center;
		gap: 7px;
		flex-wrap: wrap;
	}
	.badge {
		font-size: 10.5px;
		font-weight: 800;
		text-transform: uppercase;
		letter-spacing: 0.03em;
		padding: 2px 6px;
		border-radius: 4px;
		color: var(--paper);
		background: var(--ink-2);
	}
	.k-closure {
		background: var(--danger);
	}
	.k-chain {
		background: var(--orange);
	}
	.k-traction {
		background: var(--gold);
		color: var(--ink);
	}
	.k-condition {
		background: #5b7aa6;
	}
	.dir {
		font-weight: 800;
		font-size: 14px;
	}
	.tag {
		font-size: 11px;
		font-weight: 700;
		color: var(--muted);
		border: 1px solid var(--muted-2);
		border-radius: 999px;
		padding: 0 6px;
	}
	.where {
		margin: 3px 0 0;
		font-size: 13px;
	}
	.meta {
		margin: 2px 0 0;
		font-size: 12px;
		color: var(--muted);
	}
	.clear {
		margin: 0;
		font-size: 13.5px;
		color: var(--muted);
	}
	.hist {
		width: 100%;
		border-collapse: collapse;
		font-size: 13px;
		margin-bottom: 6px;
	}
	.hist th {
		text-align: left;
		font-size: 11px;
		color: var(--muted);
		font-weight: 700;
		padding: 2px 4px 4px 0;
	}
	.hist td {
		padding: 3px 4px 3px 0;
		border-top: 1px solid rgba(27, 42, 74, 0.1);
	}
	.hist td:nth-child(n + 3),
	.hist th:nth-child(n + 3) {
		text-align: right;
	}
	.small {
		font-size: 12px;
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		justify-content: center;
		margin: 16px 0 6px;
	}
</style>
