<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import { ago } from '#lib/format.ts';

	let { data, form } = $props();
	// Follows the saved topic after each save; "Make one up" overwrites it locally until then.
	let topic = $derived(data.settings.ntfyTopic);

	function randomTopic() {
		const a = new Uint8Array(12);
		crypto.getRandomValues(a);
		topic = 'powder-' + [...a].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
	}
	const s = $derived(data.settings);
	const subscribeUrl = $derived(topic ? `${s.ntfyServer.replace(/\/$/, '')}/${topic}` : '');
	/** "" (not a pass), "unlimited" or "days" for a group's select. */
	function passKind(group: number): string {
		const rule = data.settings.passes.find((p) => p.group === group);
		if (!rule) return '';
		return rule.days === null ? 'unlimited' : 'days';
	}
</script>

<svelte:head><title>Alerts · Powder Tracker</title></svelte:head>

<div class="page">
	<header class="page-head">
		<span class="eyebrow">Push to your phone · ntfy</span>
		<h1>Alerts</h1>
	</header>


	<form method="POST" action="?/save" class="stack" use:enhance={() => async ({ update }) => update({ reset: false })}>
		<div class="card stack">
			<h2 class="display">Setup</h2>
			<ol class="steps">
				<li>Install the <a href="https://ntfy.sh" target="_blank" rel="noopener">ntfy</a> app (iOS or Android).</li>
				<li>Make a long random topic below, save, then subscribe to it in the app. Anyone who guesses a topic can read it, so keep it long.</li>
				<li>Tap <b>Send test</b>.</li>
			</ol>
			<label class="field">
				Topic
				<div class="row">
					<input name="ntfyTopic" bind:value={topic} placeholder="powder-…" autocomplete="off" autocapitalize="off" spellcheck="false" />
					<button type="button" class="btn secondary small" onclick={randomTopic}>Random</button>
				</div>
			</label>
			{#if subscribeUrl}<p class="muted small mono break">{subscribeUrl}</p>{/if}
			<details>
				<summary>Self-hosted ntfy server</summary>
				<label class="field">Server<input name="ntfyServer" value={s.ntfyServer} inputmode="url" /></label>
			</details>
			<label class="toggle"><input type="checkbox" name="alertsEnabled" checked={s.alertsEnabled} /> Alerts on</label>
		</div>

		<div class="card stack">
			<h2 class="display">Rules</h2>
			<p class="muted small">Only for pinned resorts. Each storm alerts once, and again only if it grows 3″ or more.</p>
			<div class="grid2">
				<label class="field">Forecast ≥ (in, next 48 h)<input type="number" name="alertForecastIn" min="1" max="48" value={s.alertForecastIn} /></label>
				<label class="field">…and low end ≥ (in)<input type="number" name="alertForecastLowIn" min="0" max="48" value={s.alertForecastLowIn} /></label>
			</div>
			<label class="field">Measured overnight ≥ (in, SNOTEL, 5–9 am)<input type="number" name="alertObsIn" min="1" max="48" value={s.alertObsIn} /></label>
			<label class="toggle"><input type="checkbox" name="digest" checked={s.digest} /> 6 am digest, only when something changed by 2″+</label>
		</div>

		<div class="card stack">
			<h2 class="display">Where-to-go pick</h2>
			<div class="grid2">
				<label class="field">Home<input name="homeLabel" value={s.homeLabel} maxlength="40" /></label>
				<label class="field">An extra hour of driving is worth (in)<input type="number" name="inchesPerDriveHour" min="0" max="20" step="0.5" value={s.inchesPerDriveHour} /></label>
				<label class="field">Arrival time<input type="time" name="arriveBy" value={s.arriveBy} step="300" /></label>
				<label class="field">Leave the resort<input type="time" name="leaveResortAt" value={s.leaveResortAt} step="300" /></label>
			</div>
			<p class="muted small">Each resort shows when to leave to arrive by this time, and when you'd get home leaving at the second, with traffic for that day. Normal drive times per resort are on the Organize page.</p>
		</div>

		<div class="card stack">
			<h2 class="display">Your passes</h2>
			<p class="muted small">Your groups from Organize. Resorts on an unlimited pass cost nothing extra; a limited pass spends a day (counted from My days this season); anywhere else costs a lift ticket, so it only wins on a bigger day.</p>
			{#each data.groups as g (g.id)}
				{@const kind = passKind(g.id)}
				{@const rule = s.passes.find((p) => p.group === g.id)}
				<div class="grid2">
					<label class="field">{g.name}
						<select name="pass_{g.id}" value={kind}>
							<option value="">Not my pass</option>
							<option value="unlimited">Unlimited</option>
							<option value="days">Limited days</option>
						</select>
					</label>
					<label class="field">Days on it<input type="number" name="passDays_{g.id}" min="1" max="365" value={rule?.days ?? ''} inputmode="numeric" /></label>
				</div>
			{/each}
			<label class="field">A lift ticket is worth (in of snow)<input type="number" name="ticketIn" min="0" max="30" step="0.5" value={s.ticketIn} /></label>
		</div>

		<a class="card friendslink" href={resolve('/friends')}>👥 Friends: give each friend their own code, pins and passes →</a>

		<button class="btn accent">Save settings</button>
	</form>

	<div class="status">
	{#if form?.saved}<p class="ok" role="status">Saved.</p>{/if}
	{#if form?.tested}<p class="ok" role="status">Test sent. Check your phone.</p>{/if}
	{#if form && 'checked' in form}<p class="ok" role="status">Checked now: {form.checked} alert{form.checked === 1 ? '' : 's'} sent.</p>{/if}
	{#if form?.error}<p class="err" role="alert">{form.error}</p>{/if}
	</div>
	<div class="row actions">
		<form method="POST" action="?/test" use:enhance><button class="btn secondary">Send test</button></form>
		<form method="POST" action="?/check" use:enhance><button class="btn secondary">Check rules now</button></form>
	</div>

	<h2 class="section-title">Recent alerts</h2>
	<div class="card">
		{#each data.history as h (h.key)}
			<div class="hist">
				<div class="row between">
					<b>{h.title}</b>
					<span class="muted small">{ago(h.sent_at)}{h.ok ? '' : ' · failed'}</span>
				</div>
				{#if h.body}<p class="small pre">{h.body}</p>{/if}
			</div>
		{:else}
			<p class="muted small">Nothing sent yet.</p>
		{/each}
	</div>
</div>

<style>
	.friendslink {
		display: block;
		font-weight: 700;
		font-size: 14px;
		color: var(--ink);
		text-decoration: none;
	}
	h2.display {
		font-size: 18px;
	}
	.steps {
		margin: 0;
		padding-left: 20px;
		font-size: 14px;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.row input {
		flex: 1;
		min-width: 0;
	}
	.small {
		font-size: 12.5px;
		margin: 0;
	}
	.break {
		word-break: break-all;
	}
	.toggle {
		display: flex;
		align-items: center;
		gap: 10px;
		font-weight: 600;
		font-size: 14px;
		min-height: 44px;
	}
	.toggle input {
		width: 22px;
		height: 22px;
		accent-color: var(--go);
	}
	details summary {
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
		min-height: 32px;
		display: flex;
		align-items: center;
	}
	.status p {
		margin: 12px 0 0;
	}
	.actions {
		margin-top: 12px;
		gap: 8px;
		flex-wrap: wrap;
	}
	.hist {
		padding: 8px 0;
		border-bottom: 1px dashed var(--dash);
	}
	.hist:last-child {
		border-bottom: 0;
	}
	.between {
		justify-content: space-between;
	}
	.pre {
		white-space: pre-line;
		margin-top: 4px;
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
