<script lang="ts">
	import type { DaySummary } from '#lib/core/types.ts';
	import { dayName, parseLocal } from '#lib/core/time.ts';
	import { fmtIn } from '#lib/core/snow.ts';

	let {
		days,
		selected = $bindable<string | null>(null),
		values
	}: {
		days: DaySummary[];
		selected?: string | null;
		/** optional override (model comparison): date → inches */
		values?: Record<string, number> | null;
	} = $props();

	const val = (d: DaySummary) => (values ? (values[d.date] ?? 0) : d.snow);
	const rangeLabel = (d: DaySummary) =>
		!values && d.lo !== null ? `, likely ${Math.round(d.lo)} to ${Math.round(d.hi ?? 0)} inches` : '';
	const max = $derived(Math.max(6, ...days.map((d) => (values ? val(d) : (d.hi ?? d.snow)))));
	const pct = (x: number) => `${Math.min(100, (x / max) * 100)}%`;
</script>

<div class="bars" role="group" aria-label="15-day snowfall. Tap a day for details.">
	{#each days as d (d.date)}
		<button
			class="col"
			class:faded={d.lowConfidence}
			class:sel={selected === d.date}
			aria-pressed={selected === d.date}
			aria-label={`${dayName(d.date, true)}: ${fmtIn(val(d))}${rangeLabel(d)}`}
			onclick={() => (selected = selected === d.date ? null : d.date)}
		>
			<span class="v mono">{val(d) >= 0.5 ? Math.round(val(d)) : ''}</span>
			<span class="plot">
				{#if !values && d.lo !== null && d.hi !== null && d.hi - d.lo >= 0.5}
					<span class="whisker" style:bottom={pct(d.lo)} style:height={pct(d.hi - d.lo)}></span>
				{/if}
				<span class="bar" style:height={pct(val(d))} class:rain={d.rainRisk}></span>
			</span>
			<span class="dl">{dayName(d.date).slice(0, 2)}</span>
			<span class="dn mono">{new Date(parseLocal(d.date)).getUTCDate()}</span>
		</button>
	{/each}
</div>

<style>
	.bars {
		display: grid;
		grid-template-columns: repeat(16, minmax(0, 1fr));
		gap: 2px;
		align-items: end;
	}
	.col {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
		padding: 4px 0;
		border: 0;
		background: transparent;
		border-radius: 6px;
		cursor: pointer;
		min-width: 0;
	}
	.col.sel {
		background: rgba(232, 169, 46, 0.25);
	}
	.col.faded .bar {
		opacity: 0.4;
	}
	.v {
		font-size: 10.5px;
		font-weight: 700;
		height: 13px;
	}
	.plot {
		position: relative;
		width: 100%;
		height: 96px;
		display: flex;
		justify-content: center;
	}
	.bar {
		position: absolute;
		bottom: 0;
		width: 62%;
		max-width: 16px;
		background: var(--orange);
		border-radius: 3px 3px 0 0;
		transform-origin: bottom;
		animation: rise 0.7s cubic-bezier(0.2, 0.8, 0.2, 1) both;
	}
	.bar.rain {
		background: repeating-linear-gradient(135deg, var(--orange) 0 3px, var(--sand) 3px 6px);
	}
	.whisker {
		position: absolute;
		width: 2px;
		background: var(--ink);
		opacity: 0.35;
		border-radius: 1px;
	}
	.dl {
		font-size: 10px;
		font-weight: 700;
		text-transform: uppercase;
		color: var(--ink-2);
	}
	.dn {
		font-size: 9.5px;
		color: var(--muted);
	}
	@keyframes rise {
		from {
			transform: scaleY(0);
		}
		to {
			transform: scaleY(1);
		}
	}
</style>
