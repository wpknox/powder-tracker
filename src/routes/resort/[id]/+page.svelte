<script lang="ts">
	import { resolve } from '$app/paths';
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import Chairlift from '#lib/components/Chairlift.svelte';
	import SnowStake from '#lib/components/SnowStake.svelte';
	import Flakes from '#lib/components/Flakes.svelte';
	import DayBars from '#lib/components/DayBars.svelte';
	import HourlyChart from '#lib/components/HourlyChart.svelte';
	import Sparkline from '#lib/components/Sparkline.svelte';
	import { MODEL_LABEL, fmtIn, type HourMode } from '#lib/core/snow.ts';
	import type { ModelKey } from '#lib/core/types.ts';
	import { scoreDay, tierFor, TIER_LABEL, candidateDates, driveTip, homeTip } from '#lib/core/recommend.ts';
	import { fmtClock, parseClock, planDrive, planHome, planNow } from '#lib/core/drive.ts';
	import { conditionText, kindLabel } from '#lib/core/roads.ts';
	import { skiDay } from '#lib/core/skiday.ts';
	import { freshFor, isBluebird, snowLine, windLevel, WIND_TEXT } from '#lib/core/mountain.ts';
	import { addDays, dayType, fmtDrive, monthDay, relDay, shortDate, TODAY_UNTIL_HOUR } from '#lib/core/time.ts';
	import { ago } from '#lib/format.ts';

	let { data, form } = $props();

	const srcLabel = (src: ModelKey | 'mix' | null) => {
		if (src === 'mix') return 'Mixed';
		return src ? MODEL_LABEL[src] : '–';
	};
	const r = $derived(data.resort);
	const s = $derived(data.summary);
	const today = $derived(data.nowHour.slice(0, 10));
	let mode = $state<HourMode>('blend');
	let selected = $state<string | null>(null);
	let pinned = $state<boolean | null>(null);
	let showTrip = $state(false);
	let showSnap = $state(false);
	const isPinned = $derived(pinned ?? r.pinned);

	// Live COtrip events count for today's drive only; other days use the usual-traffic model.
	const live = $derived(data.roads.issues.map((i) => i.event));
	const liveFor = (date: string) => (date === today ? live : undefined);
	const selDay = $derived(s?.days.find((d) => d.date === (selected ?? '')) ?? null);
	const candidates = $derived(s ? candidateDates(data.nowHour, s.days) : []);
	const dayScores = $derived(
		s ? s.days.filter((d) => candidates.includes(d.date)).map((d) => scoreDay(r, d, { ...data.settings, arriveBy }, liveFor(d.date), data.pass, data.wind[d.date])) : []
	);
	const best = $derived([...dayScores].sort((a, b) => b.effective - a.effective)[0] ?? null);
	// When to leave, for each of the next 7 days (today only while there's still time to go).
	// What-if arrival time for this page only; the saved default stays as it is.
	let arriveOverride = $state<string | null>(null);
	const arriveBy = $derived(arriveOverride ?? data.settings.arriveBy);
	const arrive = $derived(parseClock(arriveBy));
	const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
	function nudge(delta: number) {
		const m = Math.min(14 * 60, Math.max(5 * 60, Math.round((arrive + delta) / 15) * 15));
		arriveOverride = hhmm(m) === data.settings.arriveBy ? null : hhmm(m);
	}
	const nowMin = $derived(data.nowMin);
	// Today stays until noon; once its leave time has passed it says when you'd get there leaving now.
	const leaveDays = $derived(
		(s?.days ?? [])
			.filter((d) => d.date > today || (d.date === today && nowMin < TODAY_UNTIL_HOUR * 60))
			.map((d) => {
				const c = { date: d.date, overnightIn: d.overnight, live: liveFor(d.date), passGust: data.wind[d.date] };
				const plan = planDrive(r, r.drive_min, c, arriveBy);
				const now = d.date === today && plan.leave <= nowMin ? planNow(r, r.drive_min, c, nowMin) : null;
				return { d, plan, now, home: planHome(r, r.drive_min, c, data.settings.leaveResortAt) };
			})
			.slice(0, 7)
	);
	const todayPlan = $derived(leaveDays.find((x) => x.d.date === today)?.plan ?? null);
	const dirWord: Record<string, string> = { E: 'EB', W: 'WB', N: 'NB', S: 'SB', both: '' };

	/** One line to send the crew: snow, best day, when to leave, and a link. */
	let shared = $state<'' | 'copied' | 'shared'>('');
	async function share() {
		if (!s) return;
		const bestTxt = best ? ` Best: ${relDay(best.date, today, false)}, leave ${fmtClock(best.drive.leave)}.` : '';
		const text = `${r.name}: ${fmtIn(s.next72.mid)} in the next 72 h (likely ${Math.round(s.next72.lo)}–${Math.round(s.next72.hi)}).${bestTxt}`;
		const url = location.href;
		try {
			if (navigator.share) {
				await navigator.share({ title: r.name, text, url });
				shared = 'shared';
			} else {
				await navigator.clipboard.writeText(`${text} ${url}`);
				shared = 'copied';
			}
		} catch {
			// the share sheet was dismissed
		}
		setTimeout(() => (shared = ''), 2000);
	}

	async function pickDay(date: string) {
		selected = date;
		await tick();
		document.querySelector('.dayview')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}
	const selDrive = $derived(
		selDay ? planDrive(r, r.drive_min, { date: selDay.date, overnightIn: selDay.overnight, live: liveFor(selDay.date), passGust: data.wind[selDay.date] }, arriveBy) : null
	);
	const selNow = $derived(leaveDays.find((x) => x.d.date === selDay?.date)?.now ?? null);
	const selScore = $derived(selDay ? dayScores.find((x) => x.date === selDay.date) ?? null : null);
	// Ski day for the selected day, scored even outside the next-3-days window (weekends are further out).
	const selSki = $derived.by(() => {
		if (!s || !selDay) return null;
		const powder = selScore ?? scoreDay(r, selDay, { ...data.settings, arriveBy }, liveFor(selDay.date), data.pass, data.wind[selDay.date]);
		return skiDay(powder, { today, days: s.days, cond: data.ski.cond, medianDepth: data.ski.medianDepth });
	});
	const modelLabel = (m: HourMode) => (m === 'blend' ? 'Blend' : MODEL_LABEL[m]);
	const tier = $derived(best ? tierFor(best.score) : 'skip');
	const STUB = { go: 'var(--go)', good: 'var(--gold)', skip: 'var(--ink)' } as const;
	const INK = { go: 'var(--paper)', good: 'var(--ink)', skip: 'var(--paper)' } as const;
</script>

<svelte:head>
	<title>{r.name} · Powder Tracker</title>
</svelte:head>

<div class="page">
	<header class="page-head">
		<div class="toprow">
			<a class="back" href={resolve('/')} aria-label="Back to forecast">
				<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
				Forecast
			</a>
			{#if data.role === 'owner' || data.role === 'friend'}
			<form
				method="POST"
				action={data.role === 'friend' ? '/me?/pin' : '?/pin'}
				use:enhance={() => {
					pinned = !isPinned;
					return async ({ update }) => {
						await update({ reset: false });
						pinned = null;
					};
				}}
			>
				<input type="hidden" name="pinned" value={isPinned ? '0' : '1'} />
				<input type="hidden" name="id" value={r.id} />
				<button class="chip" class:on={isPinned} aria-pressed={isPinned}>
					{isPinned ? '★ Pinned' : '☆ Pin'}
				</button>
			</form>
			{/if}
		</div>
		<h1>{r.name}</h1>
		<span class="meta">
			{r.region} · {r.base_ft.toLocaleString()}–{r.summit_ft.toLocaleString()} ft · forecast at {r.forecast_ft.toLocaleString()} ft · {fmtDrive(r.drive_min)} from home
		</span>
		<div class="quick">
			{#if r.report_url}<a class="chip qa" href={r.report_url} target="_blank" rel="noopener">Snow report ↗</a>{/if}
			{#if r.cams_url}<a class="chip qa" href={r.cams_url} target="_blank" rel="noopener">Webcams ↗</a>{/if}
			{#if s}<button class="chip qa" onclick={share}>{shared === 'copied' ? 'Copied ✓' : 'Share'}</button>{/if}
		</div>
	</header>

	{#if !s}
		<div class="card empty">No forecast yet. It fills in within the hour, or hit Refresh on the Forecast tab.</div>
	{:else}
		<section class="hero" style:background={STUB[tier]} style:color={INK[tier]}>
			<Flakes count={s.next72.mid} color={tier === 'good' ? '#fff' : '#FFF8EA'} />
			<div class="hero-l">
				<span class="eyebrow">{TIER_LABEL[tier]} · next 72 h</span>
				<div class="big">
					<SnowStake
						mid={s.next72.mid}
						lo={s.next72.lo}
						hi={s.next72.hi}
						ink={INK[tier]}
						band={tier === 'good' ? 'rgba(27,42,74,0.25)' : 'rgba(255,248,234,0.35)'}
						height={84}
						label={`${s.next72.mid} inches in 72 hours, likely ${s.next72.lo} to ${s.next72.hi}`}
					/>
					<div>
						<span class="display total">{fmtIn(s.next72.mid)}</span>
						<span class="mono range">{Math.round(s.next72.lo)}–{Math.round(s.next72.hi)} in likely</span>
					</div>
				</div>
			</div>
			<dl class="hero-r">
				<div><dt>24 h</dt><dd class="mono">{fmtIn(s.next24.mid)}</dd></div>
				<div><dt>48 h</dt><dd class="mono">{fmtIn(s.next48.mid)}</dd></div>
				{#if data.nws}
					<div><dt>NWS 72 h</dt><dd class="mono">{fmtIn(data.nws.next72)}</dd></div>
				{/if}
				{#if best}
					<div><dt>Best day</dt><dd>{relDay(best.date, today, false)} · {best.score}</dd></div>
				{/if}
			</dl>
		</section>

		{#if Object.keys(s.models72).length > 1}
			<p class="models">
				Models, 72 h:
				{#each Object.entries(s.models72) as [k, v] (k)}
					<span class="chip">{MODEL_LABEL[k as 'hrrr']} {fmtIn(v)}</span>
				{/each}
				{#if s.next72.hi - s.next72.lo > Math.max(5, s.next72.mid)}
					<span class="warn">Models disagree. Wait a day before booking anything.</span>
				{/if}
			</p>
		{/if}

		<div class="card">
			<div class="card-head">
				<h2 class="eyebrow">Next 72 hours</h2>
				{#if s.snowingNow}<span class="live">Snowing now</span>{/if}
			</div>
			<Chairlift chairs={s.chairs} />
			<div class="toggle" role="group" aria-label="Model">
				{#each data.modes as m (m)}
					<button class="chip" aria-pressed={mode === m} onclick={() => (mode = m)}>{modelLabel(m)}</button>
				{/each}
			</div>
			{#if data.hourly[mode]?.length}
				<HourlyChart hours={data.hourly[mode]!} />
			{:else}
				<p class="muted small">{modelLabel(mode)} has no hourly data for the next 72 h.</p>
			{/if}
			<p class="muted small">Blend = HRRR for the first 48 h (sharpest timing), then ECMWF. Snow uses a temperature-based ratio, not the flat 7:1.</p>
		</div>

		<div class="card">
			<div class="card-head">
				<h2 class="eyebrow">{data.modes.length > 1 && mode !== 'blend' ? `${modelLabel(mode)} · ` : ''}15 days</h2>
				<span class="muted small">faded = low confidence</span>
			</div>
			<DayBars days={s.days} bind:selected values={mode === 'blend' ? null : (data.dailyByModel[mode] ?? null)} />
			{#if selDay}
				<div class="dayview" aria-live="polite">
					<h3 class="display">{relDay(selDay.date, today)} <span class="muted">{monthDay(selDay.date)}</span></h3>
					<div class="grid2">
						<div class="stat">
							<span class="lab">Overnight (first chair)</span>
							<span class="val mono">{fmtIn(selDay.overnight)}</span>
							{#if selDay.onLo !== null}<span class="sub mono">{Math.round(selDay.onLo)}–{Math.round(selDay.onHi ?? 0)} in</span>{/if}
						</div>
						<div class="stat">
							<span class="lab">Day (6 am–4 pm)</span>
							<span class="val mono">{fmtIn(selDay.day)}</span>
							{#if selDay.dayLo !== null}<span class="sub mono">{Math.round(selDay.dayLo)}–{Math.round(selDay.dayHi ?? 0)} in</span>{/if}
						</div>
						<div class="stat">
							<span class="lab">High / low</span>
							<span class="val mono">{selDay.hiF ?? '–'}° / {selDay.loF ?? '–'}°</span>
						</div>
						<div class="stat">
							<span class="lab">Gusts</span>
							<span class="val mono">{selDay.gustMph ?? '–'} mph</span>
							{#if windLevel(selDay.gustMph) && windLevel(selDay.gustMph) !== 'calm'}
								<span class="sub" class:warn={windLevel(selDay.gustMph) === 'holds'}>{WIND_TEXT[windLevel(selDay.gustMph)!]}</span>
							{/if}
						</div>
						<div class="stat">
							<span class="lab">Snow level</span>
							<span class="val mono">{selDay.fzlFt ? `${selDay.fzlFt.toLocaleString()} ft` : '–'}</span>
							{#if snowLine(selDay, r.base_ft, r.summit_ft)}
								<span class="sub" class:warn={selDay.rainRisk}>{snowLine(selDay, r.base_ft, r.summit_ft)}</span>
							{:else if selDay.rainRisk}<span class="sub warn">Rain risk at the base</span>{/if}
						</div>
						{#if data.nws?.sky?.[selDay.date] !== undefined}
							{@const sky = data.nws.sky[selDay.date]}
							<div class="stat">
								<span class="lab">Sky, 9–3</span>
								<span class="val mono">{sky}% cloud</span>
								{#if isBluebird(sky, freshFor(s.days, selDay.date))}<span class="sub">☀️ Bluebird powder day</span>{/if}
							</div>
						{/if}
						<div class="stat">
							<span class="lab">Model</span>
							<span class="val">{srcLabel(selDay.src)}</span>
							{#if data.nws?.days[selDay.date] !== undefined}<span class="sub">NWS: {fmtIn(data.nws.days[selDay.date])}</span>{/if}
						</div>
					</div>
					{#if selNow}
						<div class="getthere">
							<b>Leave now</b> and you're there by {fmtClock(selNow.arrive)}:
							{fmtDrive(selNow.minutes)}{selNow.route ? ` via ${selNow.route}` : ''}.
							{#if selScore?.home}<br /><span class="muted">🏠 {homeTip(selScore.home)}</span>{/if}
						</div>
					{:else if selDrive}
						<div class="getthere">
							<b>Leave {fmtClock(selDrive.leave)}</b> to arrive by {fmtClock(arrive)}:
							{fmtDrive(selDrive.minutes)}{selDrive.route ? ` via ${selDrive.route}` : ''}{selDrive.minutes - r.drive_min >= 10 ? ` (usually ${fmtDrive(r.drive_min)})` : ''}.
							{#if driveTip(selDrive)}<span class="muted">{driveTip(selDrive)}</span>{/if}
							{#if selScore?.home}<br /><span class="muted">🏠 {homeTip(selScore.home)}</span>{/if}
						</div>
					{/if}
					{#if selScore}
						<details open>
							<summary>Score {selScore.score} · {TIER_LABEL[tierFor(selScore.score)]}</summary>
							<ul class="parts">
								{#each selScore.parts as p (p.label)}
									<li><span>{p.label}</span><span class="mono">{p.inches >= 0 ? '+' : '−'}{Math.abs(p.inches).toFixed(1)}″</span></li>
								{/each}
								<li class="tot"><span>Effective powder</span><span class="mono">{selScore.effective.toFixed(1)}″</span></li>
							</ul>
						</details>
					{/if}
					{#if selSki}
						<details>
							<summary>Ski day {selSki.score}{selSki.thin ? ' · thin cover' : ''}</summary>
							<ul class="parts">
								{#each selSki.parts as p (p.label)}
									<li><span>{p.label}</span><span class="mono">{p.inches >= 0 ? '+' : '−'}{Math.abs(p.inches).toFixed(1)}″</span></li>
								{/each}
								<li class="tot"><span>Ski day</span><span class="mono">{selSki.inches.toFixed(1)}″</span></li>
							</ul>
						</details>
					{/if}
				</div>
			{:else}
				<p class="muted small">Tap a day for the overnight/day split, temps, wind and snow level.</p>
			{/if}
		</div>
	{/if}

	{#if leaveDays.length}
		<h2 class="section-title">When to leave</h2>
		<div class="arrive card">
			<span class="alab">Arrive by</span>
			<button class="icon-btn step" aria-label="15 minutes earlier" onclick={() => nudge(-15)} disabled={arrive <= 5 * 60}>−</button>
			<label class="atime">
				<span class="sr-only">Arrival time</span>
				<input
					type="time"
					step="300"
					value={arriveBy}
					onchange={(e) => {
						const v = e.currentTarget.value;
						if (/^\d\d:\d\d$/.test(v)) arriveOverride = v === data.settings.arriveBy ? null : v;
					}}
				/>
			</label>
			<button class="icon-btn step" aria-label="15 minutes later" onclick={() => nudge(15)} disabled={arrive >= 14 * 60}>+</button>
			{#if arriveOverride}
				<button class="reset" onclick={() => (arriveOverride = null)}>Reset to {fmtClock(parseClock(data.settings.arriveBy))}</button>
			{/if}
		</div>
		<ul class="card leave">
			{#each leaveDays as { d, plan, now, home } (d.date)}
				{@const wk = dayType(d.date) === 'weekend' || dayType(d.date) === 'holiday'}
				<li>
					<button class="leave-row" class:wk aria-pressed={selected === d.date} onclick={() => pickDay(d.date)}>
						<span class="ld">{relDay(d.date, today, false)} <span class="muted">{monthDay(d.date)}</span></span>
						<span class="lsnow mono">{d.overnight >= 1 ? `${fmtIn(d.overnight)} new` : ''}</span>
						{#if now}
							<span class="lt"><b class="mono">Now</b><span class="muted">there {fmtClock(now.arrive)} · {fmtDrive(now.minutes)}{now.route === 'US-285' ? ' · 285' : ''}</span></span>
						{:else}
							<span class="lt"><b class="mono">{fmtClock(plan.leave)}</b><span class="muted">{fmtDrive(plan.minutes)}{plan.route === 'US-285' ? ' · 285' : ''}</span></span>
						{/if}
					</button>
					{#if now}<span class="lnote">Missed {fmtClock(plan.leave)} for {fmtClock(arrive)}</span>
					{:else if plan.early}<span class="lnote">or {fmtClock(plan.early.leave)} → {fmtDrive(plan.early.minutes)}</span>{/if}
					{#if plan.gust}<span class="lnote">💨 Kenosha gusts {plan.gust} mph</span>{/if}
					{#if home.minutes - r.drive_min >= 15}
						<span class="lnote">Home {fmtClock(home.arrive)} ({fmtDrive(home.minutes)}){home.better ? ` · or leave ${fmtClock(home.better.leave)} → ${fmtDrive(home.better.minutes)}` : ''}</span>
					{/if}
				</li>
			{/each}
		</ul>
		{#if data.roads.routed && data.roads.fetchedAt}
			<div class="card roadlive">
				<div class="card-head">
					<h3 class="eyebrow">On the roads now</h3>
					<span class="muted small">COtrip · {ago(data.roads.fetchedAt)}</span>
				</div>
				{#if data.roads.issues.length}
					{#if todayPlan?.live?.minutes}
						<p class="small">Adds about <b>{todayPlan.live.minutes} min</b> to today's drive{todayPlan.live.closed ? ', and a road on the way is closed' : ''}.</p>
					{/if}
					<ul>
						{#each data.roads.issues.slice(0, 6) as i (i.event.id)}
							<li class:home={!i.outbound}>
								<span class="badge k-{i.event.kind}">{i.event.kind === 'condition' ? conditionText(i.event) : kindLabel(i.event.kind)}</span>
								<span><b>{i.event.route} {dirWord[i.event.dir]}</b>{i.event.where ? ` · ${i.event.where}` : ''}{i.outbound ? '' : ' · drive home'}
									<a href={`https://www.cotrip.org/events/${encodeURIComponent(i.event.id)}`} target="_blank" rel="noopener">↗</a></span>
							</li>
						{/each}
					</ul>
					{#if data.roads.issues.length > 6}<p class="small"><a href={resolve('/roads')}>All {data.roads.issues.length} on the roads →</a></p>{/if}
				{:else}
					<p class="small">No closures, chain law or crashes reported on the way. <a href="https://www.cotrip.org/" target="_blank" rel="noopener">COtrip ↗</a></p>
				{/if}
			</div>
		{/if}
		<p class="muted small note">Predicted from usual traffic, snow on the passes and holidays. Today's times also count live closures and chain law from COtrip. Changing the time here is just for a look; your default is on the <a href={resolve('/alerts')}>Alerts</a> tab.</p>
	{/if}

	<h2 class="section-title">Measured snow</h2>
	<div class="card">
		{#if data.obs}
			<div class="obs">
				<div class="stat"><span class="lab">Depth</span><span class="val mono">{fmtIn(data.obs.depthIn)}</span></div>
				<div class="stat"><span class="lab">Overnight</span><span class="val mono">{fmtIn(data.obs.overnight)}</span></div>
				<div class="stat"><span class="lab">24 h</span><span class="val mono">{fmtIn(data.obs.new24)}</span></div>
				<div class="stat"><span class="lab">72 h</span><span class="val mono">{fmtIn(data.obs.new72)}</span></div>
			</div>
			<Sparkline points={data.obs.depthSeries} label="Snow depth over the last 72 hours" />
			<p class="muted small">
				SNOTEL {data.obs.station.split(':')[0]}{data.obs.latestHour ? ` · last reading ${shortDate(data.obs.latestHour.slice(0, 10))} ${data.obs.latestHour.slice(11)}` : ''}
				{data.obs.tempF !== null ? ` · ${Math.round(data.obs.tempF)}°F` : ''}
			</p>
		{:else}
			<p class="muted small">No SNOTEL station linked{r.snotel.length ? ' or no recent data' : ''}.</p>
		{/if}
		{#if data.vsReality.length}
			<table class="data">
				<thead><tr><th>Ski day</th><th class="num">Forecast*</th><th class="num">Measured</th><th class="num">Depth</th></tr></thead>
				<tbody>
					{#each data.vsReality as v (v.date)}
						<tr>
							<td>{shortDate(v.date)}</td>
							<td class="num">{v.forecast === null ? '–' : fmtIn(v.forecast)}</td>
							<td class="num">{fmtIn(v.measured)}</td>
							<td class="num">{fmtIn(v.depth)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
			<p class="muted small">*Overnight forecast from 6 am the day before. Measured = new snow 6 am → 6 am. Builds up as the cron runs; it's how snow ratios get tuned.</p>
		{/if}
	</div>

	{#if data.role === 'owner'}
	<h2 class="section-title">Save &amp; plan</h2>
	<div class="card stack">
		{#if form?.saved === 'snapshot'}<p class="ok" role="status">Forecast saved. Find it under Saved.</p>{/if}
		{#if form?.saved === 'trip'}<p class="ok" role="status">Trip watch added. You'll see a countdown under Saved.</p>{/if}
		{#if form?.error}<p class="err" role="alert">{form.error}</p>{/if}
		<div class="row wrap">
			<button class="btn" onclick={() => ((showSnap = !showSnap), (showTrip = false))} aria-expanded={showSnap}>Save this forecast</button>
			<button class="btn secondary" onclick={() => ((showTrip = !showTrip), (showSnap = false))} aria-expanded={showTrip}>Watch a trip</button>
		</div>
		{#if showSnap}
			<form method="POST" action="?/snapshot" class="stack" use:enhance={() => async ({ update }) => { await update(); showSnap = false; }}>
				<label class="field">Note (optional)<input name="note" placeholder="e.g. Check if this holds by Thursday" maxlength="500" /></label>
				<button class="btn accent">Save snapshot</button>
			</form>
		{/if}
		{#if showTrip}
			<form method="POST" action="?/trip" class="stack" use:enhance={() => async ({ update }) => { await update(); showTrip = false; }}>
				<div class="grid2">
					<label class="field">From<input type="date" name="start" required value={addDays(today, 7)} /></label>
					<label class="field">To<input type="date" name="end" required value={addDays(today, 9)} /></label>
				</div>
				<label class="field">Note (optional)<input name="note" placeholder="Lodging, who's going…" maxlength="500" /></label>
				<button class="btn accent">Add trip watch</button>
			</form>
		{/if}
		{#if data.saved.length}
			<ul class="savedlist">
				{#each data.saved as sv (sv.id)}
					<li>
						<a href={resolve(`/saved#s${sv.id}`)}>
							{sv.kind === 'trip' ? `Trip ${monthDay(sv.start_date!)}–${monthDay(sv.end_date!)}` : `Snapshot · ${ago(sv.created_at.replace(' ', 'T') + 'Z')}`}
						</a>
						{#if sv.note}<span class="muted"> · {sv.note}</span>{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	{#if data.groups.length}
		<h2 class="section-title">Groups</h2>
		<form method="POST" action="?/groups" class="card" use:enhance={() => async ({ update }) => update({ reset: false })}>
			<div class="row wrap">
				{#each data.groups as g (g.id)}
					<label class="chk">
						<input type="checkbox" name="group" value={g.id} checked={r.groups.includes(g.id)} onchange={(e) => e.currentTarget.form?.requestSubmit()} />
						<span class="chip">{g.name}</span>
					</label>
				{/each}
				<a class="chip" href={resolve('/manage')}>+ Manage</a>
			</div>
		</form>
	{/if}
	{/if}

	<h2 class="section-title">Links</h2>
	<div class="card links">
		{#if r.report_url}<a href={r.report_url} target="_blank" rel="noopener">Resort snow report ↗</a>{/if}
		{#if r.cams_url}<a href={r.cams_url} target="_blank" rel="noopener">Webcams ↗</a>{/if}
		<a href={`https://forecast.weather.gov/MapClick.php?lat=${r.lat}&lon=${r.lon}`} target="_blank" rel="noopener">NWS point forecast ↗</a>
		{#if r.caic_url}<a href={r.caic_url} target="_blank" rel="noopener">CAIC avalanche forecast ↗</a>{/if}
		<a href="https://forecast.weather.gov/product.php?site=BOU&issuedby=BOU&product=AFD" target="_blank" rel="noopener">Boulder forecast discussion ↗</a>
	</div>

	<p class="credit">
		{#if s}Forecast {ago(s.fetchedAt)}{data.ensembleAt ? ` · ensemble ${ago(data.ensembleAt)}` : ''}{data.nws ? ` · NWS ${ago(data.nws.fetchedAt)}` : ''}<br />{/if}
		Weather data by <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0) · NWS · NRCS SNOTEL
	</p>
</div>

<style>
	.quick {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 8px;
		position: relative;
	}
	.qa {
		text-decoration: none;
		min-height: 34px;
	}
	.roadlive {
		margin-top: 10px;
	}
	.roadlive ul {
		list-style: none;
		margin: 6px 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 7px;
		font-size: 13px;
	}
	.roadlive li {
		display: flex;
		gap: 7px;
		align-items: baseline;
	}
	.roadlive li.home {
		opacity: 0.7;
	}
	.roadlive .badge {
		flex: none;
		font-size: 10px;
		font-weight: 800;
		text-transform: uppercase;
		letter-spacing: 0.03em;
		padding: 2px 6px;
		border-radius: 4px;
		color: var(--paper);
		background: #5b7aa6;
	}
	.roadlive .k-closure {
		background: var(--danger);
	}
	.roadlive .k-chain {
		background: var(--orange);
	}
	.roadlive .k-traction {
		background: var(--gold);
		color: var(--ink);
	}
	.roadlive .k-incident {
		background: var(--ink-2);
	}
	.arrive {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 4px;
		padding: 8px 10px 8px 14px;
		margin-bottom: 8px;
	}
	.alab {
		font-weight: 700;
		font-size: 14px;
		margin-right: auto;
	}
	.step {
		font-size: 22px;
		font-weight: 700;
		background: rgba(27, 42, 74, 0.08);
	}
	.step:disabled {
		opacity: 0.3;
	}
	.atime input {
		font-family: var(--mono);
		font-size: 17px;
		font-weight: 700;
		color: var(--ink);
		border: 2px solid var(--ink);
		border-radius: 10px;
		background: var(--paper);
		padding: 6px 8px;
		min-height: 44px;
	}
	.reset {
		flex-basis: 100%;
		text-align: right;
		border: 0;
		background: none;
		color: var(--link);
		font-weight: 600;
		font-size: 13px;
		text-decoration: underline;
		padding: 6px 0 0;
		cursor: pointer;
	}
	.leave {
		list-style: none;
		margin: 0;
		padding: 4px 12px;
	}
	.leave li + li {
		border-top: 1px dashed var(--dash);
	}
	.leave-row {
		width: 100%;
		display: grid;
		grid-template-columns: 1fr auto auto;
		align-items: center;
		gap: 10px;
		min-height: 48px;
		border: 0;
		background: none;
		padding: 6px 4px;
		font: inherit;
		color: var(--ink);
		text-align: left;
		cursor: pointer;
	}
	.leave-row[aria-pressed='true'] {
		background: rgba(232, 169, 46, 0.18);
		border-radius: 8px;
	}
	.leave-row.wk .ld {
		font-weight: 700;
	}
	.lsnow {
		font-size: 12px;
		color: var(--orange);
	}
	.lt {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		line-height: 1.2;
	}
	.lt b {
		font-size: 16px;
	}
	.lt .muted {
		font-size: 11.5px;
	}
	.lnote {
		display: block;
		text-align: right;
		font-size: 11.5px;
		color: var(--muted);
		margin: -6px 4px 6px 0;
	}
	.note {
		margin: 6px 2px 0;
	}
	.getthere {
		margin: 10px 0 4px;
		font-size: 13.5px;
		line-height: 1.45;
	}
	.getthere .muted {
		display: block;
	}
	.toprow {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin: 0 -6px 6px;
	}
	.back {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		min-height: 44px;
		color: var(--ink);
		font-weight: 700;
		text-decoration: none;
		font-size: 14px;
	}
	.meta {
		font-size: 12.5px;
		font-weight: 600;
		color: var(--muted);
	}
	.hero {
		position: relative;
		overflow: hidden;
		border-radius: 10px;
		padding: 14px 16px;
		display: flex;
		justify-content: space-between;
		gap: 12px;
	}
	.hero-l {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.big {
		display: flex;
		align-items: flex-end;
		gap: 10px;
	}
	.big > div {
		display: flex;
		flex-direction: column;
	}
	.total {
		font-size: 52px;
	}
	.range {
		font-size: 12px;
	}
	.hero-r {
		position: relative;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
		text-align: right;
		justify-content: flex-end;
	}
	.hero-r dt {
		font-size: 10.5px;
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		opacity: 0.8;
	}
	.hero-r dd {
		margin: 0;
		font-weight: 700;
		font-size: 15px;
	}
	.models {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		font-size: 12.5px;
		font-weight: 600;
		margin: 10px 2px;
	}
	.models .chip {
		min-height: 26px;
		padding: 3px 9px;
		cursor: default;
	}
	.warn {
		color: var(--danger);
		font-weight: 600;
	}
	.card {
		margin-top: 10px;
	}
	.card-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 10px;
	}
	.card-head h2 {
		font-size: 12px;
	}
	.live {
		font-size: 12px;
		font-weight: 700;
		color: var(--go);
	}
	.toggle {
		display: flex;
		gap: 6px;
		margin: 14px 0 8px;
		flex-wrap: wrap;
	}
	.small {
		font-size: 12px;
		margin: 8px 0 0;
	}
	.dayview {
		margin-top: 12px;
		border-top: 2px dashed var(--dash);
		padding-top: 12px;
	}
	.dayview h3 {
		font-size: 20px;
		margin-bottom: 10px;
	}
	.dayview h3 .muted {
		font-family: var(--body);
		font-size: 14px;
		text-transform: none;
	}
	.stat {
		display: flex;
		flex-direction: column;
	}
	.lab {
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--muted);
	}
	.val {
		font-size: 18px;
		font-weight: 700;
	}
	.sub {
		font-size: 12px;
	}
	details {
		margin-top: 12px;
		font-size: 13px;
	}
	summary {
		font-weight: 700;
		cursor: pointer;
		min-height: 32px;
		display: flex;
		align-items: center;
	}
	.parts {
		list-style: none;
		padding: 0;
		margin: 4px 0 0;
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	.parts li {
		display: flex;
		justify-content: space-between;
	}
	.parts .tot {
		border-top: 1.5px solid var(--ink);
		padding-top: 3px;
		font-weight: 700;
	}
	.obs {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 8px;
		margin-bottom: 8px;
	}
	.obs + :global(svg) {
		margin-bottom: 4px;
	}
	table {
		margin-top: 12px;
	}
	.wrap {
		flex-wrap: wrap;
	}
	.ok {
		margin: 0;
		color: #2f6b3a;
		font-weight: 600;
		font-size: 14px;
	}
	.err {
		margin: 0;
		color: var(--danger);
		font-weight: 600;
		font-size: 14px;
	}
	.savedlist {
		margin: 4px 0 0;
		padding-left: 18px;
		font-size: 14px;
	}
	.chk input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.chk input:checked + .chip {
		background: var(--ink);
		color: var(--paper);
	}
	.chk input:focus-visible + .chip {
		outline: 2px solid var(--gold);
	}
	.links {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.links a {
		min-height: 40px;
		display: flex;
		align-items: center;
		font-weight: 600;
	}
</style>
