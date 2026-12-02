<script lang="ts">
	import { resolve } from '$app/paths';
	import { conditionText, kindLabel, ROAD_STALE_MS, type CorridorIssue } from '#lib/core/roads.ts';
	import { ago } from '#lib/format.ts';

	let {
		roads,
		resortIds,
		names
	}: {
		roads: { fetchedAt: string | null; issues: CorridorIssue[]; conditions: CorridorIssue[] };
		/** The resorts on screen: the banner only talks about their drives. */
		resortIds: string[];
		names: Record<string, string>;
	} = $props();

	const shown = $derived(new Set(resortIds));
	const touches = (i: CorridorIssue) => i.resorts.some((id) => shown.has(id));
	const issues = $derived(roads.issues.filter(touches));
	const up = $derived(issues.filter((i) => i.outbound));
	const home = $derived(issues.filter((i) => !i.outbound));
	const conditions = $derived(roads.conditions.filter((i) => touches(i) && i.outbound));
	const fresh = $derived(!!roads.fetchedAt && Date.now() - Date.parse(roads.fetchedAt) < ROAD_STALE_MS);

	const dirWord: Record<string, string> = { E: 'EB', W: 'WB', N: 'NB', S: 'SB', both: '' };
	const where = (i: CorridorIssue) => {
		const r = i.resorts.filter((id) => shown.has(id)).map((id) => names[id] ?? id);
		return r.length > 2 ? `${r.slice(0, 2).join(', ')} +${r.length - 2}` : r.join(', ');
	};
	const condSummary = $derived(
		[...new Set(conditions.map((c) => `${c.event.route} ${conditionText(c.event).toLowerCase()}`))].slice(0, 3).join(' · ')
	);
</script>

{#if fresh}
	<a class="roads" class:clear={!up.length} href={resolve('/roads')}>
		<div class="top">
			<span class="label">Roads</span>
			<span class="src">COtrip · {ago(roads.fetchedAt!)}</span>
		</div>
		{#if up.length}
			<ul>
				{#each up.slice(0, 3) as i (i.event.id)}
					<li>
						<span class="badge k-{i.event.kind}">{kindLabel(i.event.kind)}</span>
						<span class="what">{i.event.route} {dirWord[i.event.dir]}</span>
						<span class="who">→ {where(i)}</span>
					</li>
				{/each}
			</ul>
			{#if up.length > 3}<p class="more">+{up.length - 3} more on your routes</p>{/if}
		{:else}
			<p class="ok">No closures or chain law on the way up.{#if home.length}&ensp;{home.length} on the drive home.{/if}</p>
		{/if}
		{#if condSummary}<p class="cond">{condSummary}</p>{/if}
	</a>
{/if}

<style>
	.roads {
		display: block;
		text-decoration: none;
		color: var(--ink);
		background: var(--paper);
		border: 1.5px solid var(--ink);
		border-left: 6px solid var(--orange);
		border-radius: 10px;
		padding: 8px 12px 9px;
		margin: 0 0 10px;
		touch-action: manipulation;
	}
	.roads.clear {
		border-left-color: var(--muted-2);
	}
	.top {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
	}
	.label {
		font-family: var(--display);
		font-size: 13px;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}
	.src {
		font-size: 11px;
		color: var(--muted);
		font-weight: 600;
	}
	ul {
		list-style: none;
		margin: 6px 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 5px;
	}
	li {
		display: flex;
		align-items: center;
		gap: 7px;
		font-size: 13.5px;
		min-width: 0;
	}
	.badge {
		flex: none;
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
	.what {
		font-weight: 800;
		white-space: nowrap;
	}
	.who {
		color: var(--ink-2);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.ok,
	.more,
	.cond {
		margin: 4px 0 0;
		font-size: 13px;
		color: var(--ink-2);
	}
	.cond {
		font-size: 12px;
		color: var(--muted);
	}
</style>
