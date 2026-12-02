<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();
	const passKind = (group: number) => {
		const rule = data.me.passes.find((p) => p.group === group);
		if (!rule) return '';
		return rule.days === null ? 'unlimited' : 'days';
	};
</script>

<svelte:head><title>Me · Powder Report</title></svelte:head>

<div class="page">
	<header class="page-head">
		<span class="eyebrow">Signed in as {data.me.name}</span>
		<h1>Me</h1>
	</header>

	<form method="POST" action="?/save" class="stack" use:enhance={() => async ({ update }) => update({ reset: false })}>
		<div class="card stack">
			<h2 class="display">My resorts</h2>
			<p class="muted small">Pinned resorts show first on the Forecast tab and are the ones the pick chooses from. You can also tap ☆ on any card.</p>
			<div class="pins">
				{#each data.resorts as r (r.id)}
					<label class="toggle"><input type="checkbox" name="pin" value={r.id} checked={data.me.pins.includes(r.id)} /> {r.name}</label>
				{/each}
			</div>
		</div>

		<div class="card stack">
			<h2 class="display">My passes</h2>
			<p class="muted small">Resorts on an unlimited pass cost nothing extra in the pick; a limited pass costs a little; anywhere else counts a lift ticket.</p>
			{#each data.groups as g (g.id)}
				{@const rule = data.me.passes.find((p) => p.group === g.id)}
				<div class="grid2">
					<label class="field">{g.name}
						<select name="pass_{g.id}" value={passKind(g.id)}>
							<option value="">Not my pass</option>
							<option value="unlimited">Unlimited</option>
							<option value="days">Limited days</option>
						</select>
					</label>
					<label class="field">Days on it<input type="number" name="passDays_{g.id}" min="1" max="365" value={rule?.days ?? ''} inputmode="numeric" /></label>
				</div>
			{/each}
			<label class="field">A lift ticket is worth (in of snow)<input type="number" name="ticketIn" min="0" max="30" step="0.5" value={data.me.ticketIn} /></label>
		</div>

		<button class="btn accent">Save</button>
		{#if form && 'saved' in form}<p class="ok" role="status">Saved.</p>{/if}
	</form>

	<form method="POST" action="?/signout" class="out">
		<button class="btn secondary small">Sign out</button>
	</form>
</div>

<style>
	.pins {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 6px 10px;
	}
	.ok {
		color: #2f6b3a;
		font-weight: 600;
		text-align: center;
	}
	.out {
		margin-top: 18px;
		text-align: center;
	}
</style>
