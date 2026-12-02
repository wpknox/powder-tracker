<script lang="ts">
	import '@fontsource/archivo/400.css';
	import '@fontsource/archivo/500.css';
	import '@fontsource/archivo/600.css';
	import '@fontsource/archivo/700.css';
	import '@fontsource/archivo-black/400.css';
	import '@fontsource/jetbrains-mono/500.css';
	import '@fontsource/jetbrains-mono/700.css';
	import '../app.css';
	import NavBar from '#lib/components/NavBar.svelte';
	import { page } from '$app/state';

	let { children } = $props();
</script>

<svelte:head>
	<title>Powder Tracker</title>
</svelte:head>

{@render children()}

{#if page.url.pathname !== '/login'}
	<NavBar />
{/if}
