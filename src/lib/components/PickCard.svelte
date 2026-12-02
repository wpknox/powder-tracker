<script lang="ts">
	import type { PowderPick } from '#lib/core/recommend.ts';
	import { relDay } from '#lib/core/time.ts';
	import { fmtIn } from '#lib/core/snow.ts';

	let { pick, today }: { pick: PowderPick; today: string } = $props();
	const day = $derived(relDay(pick.best.date, today));
	const label = $derived(day === 'Today' ? "Today's pick" : day === 'Tomorrow' ? "Tomorrow's pick" : `${day}'s pick`);
</script>

<section class="pick" aria-label="Recommended resort">
	<div class="top">
		<span class="eyebrow gold">{label}</span>
		<span class="mono score">score {pick.best.score}</span>
	</div>
	<a class="title" href={`/resort/${pick.best.resortId}`}>
		<span class="display name">{pick.best.resortName}</span>
		<span class="display inches">{fmtIn(pick.best.rawIn)}</span>
	</a>
	<div class="chips">
		{#each pick.chips as c (c)}
			<span>{c}</span>
		{/each}
	</div>
	{#if pick.driveTip}
		<p class="tip">🚗 {pick.driveTip}</p>
	{/if}
	{#if pick.whyNot}
		<p class="why">Why not {pick.whyNot.score.resortName}? {pick.whyNot.reason}</p>
	{:else if pick.runnerUp}
		<p class="why">Runner-up: {pick.runnerUp.resortName} ({fmtIn(pick.runnerUp.rawIn)}, score {pick.runnerUp.score}).</p>
	{/if}
	<details>
		<summary>How the score adds up</summary>
		<ul>
			{#each pick.best.parts as p (p.label)}
				<li><span>{p.label}</span><span class="mono" class:neg={p.inches < 0}>{p.inches >= 0 ? '+' : '−'}{Math.abs(p.inches).toFixed(1)}″</span></li>
			{/each}
			<li class="total"><span>Effective powder</span><span class="mono">{pick.best.effective.toFixed(1)}″</span></li>
		</ul>
	</details>
</section>

<style>
	.pick {
		margin: 4px 0 12px;
		background: var(--ink);
		color: var(--paper);
		border-radius: 10px;
		padding: 14px 16px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.top {
		display: flex;
		justify-content: space-between;
		align-items: center;
	}
	.tip {
		margin: 0;
		font-size: 13px;
		line-height: 1.4;
		color: var(--sand);
	}
	.gold {
		color: var(--gold);
		font-size: 11.5px;
	}
	.score {
		font-size: 11.5px;
		color: var(--muted-2);
	}
	.title {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 10px;
		color: inherit;
		text-decoration: none;
	}
	.name {
		font-size: 28px;
	}
	.inches {
		font-size: 22px;
		color: var(--gold);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.chips span {
		font-size: 12px;
		font-weight: 600;
		padding: 4px 8px;
		border-radius: 999px;
		background: rgba(255, 248, 234, 0.12);
	}
	.why {
		margin: 0;
		font-size: 12.5px;
		line-height: 1.4;
		color: var(--muted-2);
	}
	details {
		font-size: 12.5px;
		color: var(--muted-2);
	}
	summary {
		cursor: pointer;
		font-weight: 600;
		min-height: 28px;
		display: flex;
		align-items: center;
	}
	ul {
		list-style: none;
		margin: 6px 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	li {
		display: flex;
		justify-content: space-between;
		gap: 10px;
	}
	li .neg {
		color: #f0a07e;
	}
	li.total {
		border-top: 1px solid rgba(255, 248, 234, 0.2);
		padding-top: 4px;
		color: var(--paper);
		font-weight: 700;
	}
</style>
