<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Range, Resort, Summary } from '#lib/core/types.ts';
	import type { DayScore, Tier } from '#lib/core/recommend.ts';
	import { TIER_LABEL, tierFor } from '#lib/core/recommend.ts';
	import { dayName, fmtDrive } from '#lib/core/time.ts';
	import { fmtClock } from '#lib/core/drive.ts';
	import { fmtIn } from '#lib/core/snow.ts';
	import { windTag } from '#lib/core/mountain.ts';
	import Chairlift from './Chairlift.svelte';
	import SnowStake from './SnowStake.svelte';
	import Flakes from './Flakes.svelte';

	let {
		resort,
		summary,
		best,
		obs = null,
		onpin,
		weekend = null,
		showSki = false,
		pass = null,
		span: spanLabel = 'Sat–Sun'
	}: {
		resort: Resort;
		summary: (Pick<Summary, 'chairs' | 'next72'> & { weekendChairs?: NonNullable<Summary['weekendChairs']> | null }) | null;
		best: DayScore | null;
		obs?: { new24: number | null } | null;
		onpin?: (id: string, pinned: boolean) => void;
		/** Set in weekend mode: the stake shows Sat–Sun snow instead of the next 72 h. */
		weekend?: Range | null;
		/** Weekend mode: show the Ski day rating next to the powder tier. */
		showSki?: boolean;
		/** Owner only: "Epic · 2 left" or "🎟 ticket" when the resort isn't on an unlimited pass. */
		pass?: string | null;
		/** What the weekend stake covers: "Sat–Sun", or one day ("Sat"). */
		span?: string;
	} = $props();
	const ski = $derived(showSki ? (best?.ski ?? null) : null);

	const STYLE: Record<Tier | 'none', { stub: string; ink: string; band: string; flake: string }> = {
		go: { stub: 'var(--go)', ink: 'var(--paper)', band: 'rgba(255,248,234,0.35)', flake: '#FFF8EA' },
		good: { stub: 'var(--gold)', ink: 'var(--ink)', band: 'rgba(27,42,74,0.25)', flake: '#FFFFFF' },
		skip: { stub: 'var(--ink)', ink: 'var(--paper)', band: 'rgba(255,248,234,0.3)', flake: '#C7CEDB' },
		none: { stub: '#E6D6B6', ink: 'var(--muted)', band: 'rgba(27,42,74,0.15)', flake: '#FFFFFF' }
	};
	// No pick day but a forecast means nothing worth going for; no forecast at all means no data yet.
	const tier = $derived.by<Tier | 'none'>(() => {
		if (best) return tierFor(best.score);
		return summary ? 'skip' : 'none';
	});
	const st = $derived(STYLE[tier]);
	const via = (b: DayScore) => ((b.goNow ?? b.drive).route === 'US-285' ? ' via 285' : '');
	/** "Leave 6:45 Sat", or once that's passed today, "Leave now, there 10:55". */
	const leaveText = (b: DayScore) => (b.goNow ? `Leave now, there ${fmtClock(b.goNow.arrive, true)}` : `Leave ${fmtClock(b.drive.leave, true)} ${dayName(b.date).slice(0, 3)}`);
	const n72 = $derived(weekend ?? summary?.next72 ?? null);
	// Weekend mode slides the chairlift to Fri–Sun (older summaries without it keep the next 72 h).
	const wkChairs = $derived(weekend && summary?.weekendChairs?.length ? summary.weekendChairs : null);
	const span = $derived(weekend ? spanLabel : 'in 72 hours');
	const meta = $derived(
		[
			// With a pick day: when to leave for it, and the predicted drive. Otherwise region + normal drive.
			best ? leaveText(best) : resort.region,
			best ? fmtDrive((best.goNow ?? best.drive).minutes) + via(best) : fmtDrive(resort.drive_min),
			obs?.new24 && obs.new24 >= 1 ? `+${Math.round(obs.new24)}″ 24 h` : null,
			best?.bluebird ? '☀️ bluebird' : null,
			best ? windTag(best.gustMph) : null,
			pass
		]
			.filter(Boolean)
			.join(' · ')
	);
</script>

<article class="ticket">
	<a class="hit" href={resolve('/resort/[id]', { id: resort.id })} aria-label={`${resort.name} details`}></a>
	<div class="main">
		<div class="names">
			<h3 class="display name">{resort.name}</h3>
			<span class="meta">{meta}</span>
		</div>
		{#if summary}
			<Chairlift chairs={wkChairs ?? summary.chairs} span={wkChairs ? 'This weekend, Friday to Sunday' : 'Next 72 hours'} />
		{:else}
			<p class="wait">Waiting for the first forecast…</p>
		{/if}
	</div>
	{#if onpin}
		<button
			class="pin"
			aria-pressed={resort.pinned}
			aria-label={resort.pinned ? `Unpin ${resort.name}` : `Pin ${resort.name}`}
			onclick={() => onpin(resort.id, !resort.pinned)}
		>
			<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
				<path
					d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"
					fill={resort.pinned ? 'var(--gold)' : 'none'}
					stroke="currentColor"
					stroke-width="1.8"
					stroke-linejoin="round"
				/>
			</svg>
		</button>
	{/if}
	<div class="stub" style:background={st.stub} style:color={st.ink}>
		{#if n72}
			<Flakes count={n72.mid} color={st.flake} />
		{/if}
		<span class="tier">{tier === 'none' ? '—' : TIER_LABEL[tier]}</span>
		{#if ski}
			<span class="ski" title="Ski day: powder + recent snow + base − crowds − drive">Ski day {ski.score}</span>
			{#if ski.thin}<span class="ski thin">thin base</span>{/if}
		{/if}
		<div class="gauge">
			{#if n72}
				<SnowStake
					mid={n72.mid}
					lo={n72.lo}
					hi={n72.hi}
					ink={st.ink}
					band={st.band}
					label={`${resort.name}: ${n72.mid} inches forecast ${span}, likely ${n72.lo} to ${n72.hi}`}
				/>
			{/if}
			<div class="nums">
				<span class="total display">{n72 ? fmtIn(n72.mid) : '–'}</span>
				<span class="range mono">{n72 ? `${Math.round(n72.lo)}–${Math.round(n72.hi)} in` : '72 h'}</span>
				{#if weekend}<span class="range mono when">{spanLabel}</span>{/if}
			</div>
		</div>
	</div>
</article>

<style>
	.ski {
		position: relative;
		display: block;
		margin-top: -2px;
		font-family: var(--mono);
		font-size: 10.5px;
		font-weight: 700;
		letter-spacing: 0.02em;
		white-space: nowrap;
		opacity: 0.9;
	}
	.ski.thin {
		font-weight: 500;
		opacity: 0.75;
	}
	.ticket {
		position: relative;
		display: flex;
		background: var(--paper);
		border-radius: 8px;
		overflow: hidden;
		box-shadow: 0 1px 0 rgba(27, 42, 74, 0.25);
		min-height: 104px;
	}
	.hit {
		position: absolute;
		inset: 0;
		z-index: 1;
		border-radius: 8px;
	}
	.hit:active {
		background: rgba(27, 42, 74, 0.04);
	}
	.main {
		flex: 1;
		min-width: 0;
		padding: 11px 10px 9px 14px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.names {
		display: flex;
		flex-direction: column;
		gap: 1px;
		padding-right: 30px;
	}
	.name {
		font-size: 17px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.meta {
		font-size: 11.5px;
		font-weight: 600;
		color: var(--muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.wait {
		margin: 0;
		font-size: 12.5px;
		color: var(--muted);
	}
	.pin {
		position: absolute;
		z-index: 2;
		top: 2px;
		right: 114px;
		width: 40px;
		height: 40px;
		border: 0;
		background: transparent;
		color: var(--ink);
		display: flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		border-radius: 999px;
	}
	.stub {
		position: relative;
		width: 112px;
		flex: none;
		border-left: 2px dashed var(--dash);
		overflow: hidden;
		padding: 8px 10px;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.tier {
		position: relative;
		font-size: 10.5px;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
	}
	.gauge {
		position: relative;
		display: flex;
		gap: 8px;
		align-items: flex-end;
		flex: 1;
	}
	.nums {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.total {
		font-size: 28px;
		font-variant-numeric: tabular-nums;
	}
	.range {
		font-size: 11px;
		font-weight: 500;
		white-space: nowrap;
	}
	.when {
		font-weight: 700;
		letter-spacing: 0.04em;
		opacity: 0.85;
	}
</style>
