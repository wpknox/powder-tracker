<script lang="ts">
	let { form } = $props();
</script>

<svelte:head><title>Powder Tracker</title></svelte:head>

<div class="page login">
	<h1 class="display">Powder<br />Report</h1>
	<form method="POST" class="card stack">
		<label class="field">Passcode<input type="password" name="passcode" autocomplete="current-password" required /></label>
		{#if form?.error}<p class="err" role="alert">{form.error}</p>{/if}
		<button class="btn accent">Open</button>
	</form>
</div>

<style>
	.login {
		padding-top: 18vh;
	}
	h1 {
		font-size: 44px;
		margin: 0 6px 20px;
	}
	.err {
		color: var(--danger);
		font-weight: 600;
		margin: 0;
	}
</style>
