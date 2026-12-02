<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { ago } from '#lib/format.ts';

	let { data, form } = $props();
	let copied = $state(false);
	const code = $derived(form && 'code' in form ? form.code : null);
	const message = $derived(
		code ? `Powder Report: open ${page.url.origin} and sign in with your code ${code}` : ''
	);

	async function share() {
		if (navigator.share) {
			await navigator.share({ text: message }).catch(() => {});
		} else {
			await navigator.clipboard.writeText(message);
			copied = true;
		}
	}
</script>

<svelte:head><title>Friends · Powder Report</title></svelte:head>

<div class="page">
	<header class="page-head">
		<span class="eyebrow">Invite codes</span>
		<h1>Friends</h1>
	</header>

	<p class="muted small intro">
		Each friend gets their own code. They see forecasts, snow obs and roads, pin their own resorts and set their own passes, so the
		pick fits them. They never see your days, saved items, alerts or settings. Remove a friend and their code stops working at once.
	</p>

	{#if code}
		<div class="card code" role="status">
			<p class="small">Code for <b>{form && 'name' in form ? form.name : ''}</b>. It's shown only now: send it to them.</p>
			<p class="mono big">{code}</p>
			<button class="btn accent small" type="button" onclick={share}>{copied ? 'Copied' : 'Share or copy invite'}</button>
		</div>
	{/if}
	{#if form && 'error' in form}<p class="err" role="alert">{form.error}</p>{/if}

	<form method="POST" action="?/create" class="card row" use:enhance>
		<label class="field grow">Friend's name<input name="name" maxlength="40" required autocomplete="off" /></label>
		<button class="btn accent small">Make a code</button>
	</form>

	{#each data.friends as f (f.id)}
		<div class="card friend">
			<div>
				<b>{f.name}</b>
				<p class="muted small">
					{f.pins} pinned · {f.lastSeen ? 'last here ' + ago(f.lastSeen.replace(' ', 'T') + 'Z') : 'not signed in yet'}
				</p>
			</div>
			<div class="acts">
				<form method="POST" action="?/reissue" use:enhance>
					<input type="hidden" name="id" value={f.id} /><input type="hidden" name="name" value={f.name} />
					<button class="btn secondary small">New code</button>
				</form>
				<form
					method="POST"
					action="?/remove"
					use:enhance={({ cancel }) => {
						if (!confirm(`Remove ${f.name}? Their code stops working.`)) cancel();
					}}
				>
					<input type="hidden" name="id" value={f.id} />
					<button class="btn secondary small danger">Remove</button>
				</form>
			</div>
		</div>
	{:else}
		<p class="muted small">No friends yet.</p>
	{/each}
</div>

<style>
	.intro {
		margin: 0 6px 12px;
	}
	.code {
		margin-bottom: 12px;
		text-align: center;
	}
	.big {
		font-size: 22px;
		font-weight: 800;
		letter-spacing: 0.04em;
		margin: 6px 0 10px;
	}
	.row {
		display: flex;
		gap: 10px;
		align-items: flex-end;
		margin-bottom: 12px;
	}
	.grow {
		flex: 1;
		min-width: 0;
	}
	.friend {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 10px;
		margin-bottom: 8px;
	}
	.friend p {
		margin: 2px 0 0;
	}
	.acts {
		display: flex;
		gap: 6px;
		flex-shrink: 0;
	}
	.acts button {
		white-space: nowrap;
	}
	.danger {
		color: var(--danger);
	}
	.err {
		color: var(--danger);
		font-weight: 600;
	}
</style>
