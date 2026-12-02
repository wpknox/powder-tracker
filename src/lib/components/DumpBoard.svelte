<script lang="ts">
	import { resolve } from '$app/paths';
	import { fmtIn } from '#lib/core/snow.ts';

	/** Leaderboard of the resorts on screen: who got hit, and who's about to. */
	let { rows }: { rows: { id: string; name: string; last3: number | null; next7: number | null }[] } = $props();

	const top = (key: 'last3' | 'next7') =>
		rows
			.filter((r) => (r[key] ?? 0) >= 0.5)
			.sort((a, b) => (b[key] ?? 0) - (a[key] ?? 0))
			.slice(0, 3);
	const cols = $derived([
		{ title: 'Last 3 days', note: 'SNOTEL, measured', list: top('last3'), key: 'last3' as const },
		{ title: 'Next 7 days', note: 'forecast', list: top('next7'), key: 'next7' as const }
	]);
</script>

{#if cols.some((c) => c.list.length)}
	<section class="dump" aria-label="Dump board">
		<h2 class="eyebrow">Dump board</h2>
		<div class="cols">
			{#each cols as c (c.key)}
				<div>
					<h3>{c.title} <span>{c.note}</span></h3>
					{#if c.list.length}
						<ol>
							{#each c.list as r, i (r.id)}
								<li>
									<span class="rank mono">{i + 1}</span>
									<a href={resolve('/resort/[id]', { id: r.id })}>{r.name}</a>
									<span class="in mono">{fmtIn(r[c.key])}</span>
								</li>
							{/each}
						</ol>
					{:else}
						<p>Nothing yet.</p>
					{/if}
				</div>
			{/each}
		</div>
	</section>
{/if}

<style>
	.dump {
		margin-top: 14px;
		background: var(--paper);
		border-radius: 10px;
		border: 1.5px dashed var(--dash);
		padding: 10px 12px;
	}
	h2 {
		margin: 0 0 6px;
	}
	.cols {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 12px;
	}
	h3 {
		margin: 0 0 4px;
		font-size: 13px;
		font-weight: 800;
	}
	h3 span {
		display: block;
		font-size: 10.5px;
		font-weight: 600;
		color: var(--muted);
	}
	ol {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	li {
		display: flex;
		align-items: baseline;
		gap: 6px;
		font-size: 13px;
		min-width: 0;
	}
	.rank {
		color: var(--muted);
		font-size: 11px;
	}
	li a {
		flex: 1;
		color: var(--ink);
		text-decoration: none;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.in {
		font-weight: 700;
	}
	p {
		margin: 0;
		font-size: 12.5px;
		color: var(--muted);
	}
</style>
