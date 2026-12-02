<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';

	type Item = { href: '/' | '/obs' | '/saved' | '/days' | '/alerts' | '/me'; label: string; icon: string; join: boolean; viewer?: boolean };
	const items: Item[] = [
		{ href: '/', label: 'Forecast', icon: 'M3 19 L9 9 L13 15 L16 11 L21 19 Z', join: true, viewer: true },
		{ href: '/obs', label: 'Snow obs', icon: 'M12 3v18M4 7.5l16 9M4 16.5l16-9', join: false, viewer: true },
		{ href: '/saved', label: 'Saved', icon: 'M6 3.5h12v17l-6-4-6 4z', join: true },
		{ href: '/days', label: 'My days', icon: '', join: true },
		{ href: '/alerts', label: 'Alerts', icon: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z M10 20.5a2 2 0 0 0 4 0', join: true }
	];
	const ME: Item = { href: '/me', label: 'Me', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6', join: true };
	const shown = $derived.by(() => {
		if (page.data.role === 'viewer') return items.filter((it) => it.viewer);
		// Friends: the forecast pages plus their own settings.
		if (page.data.role === 'friend') return [...items.filter((it) => it.viewer), ME];
		return items;
	});
	const active = (href: string) =>
		href === '/' ? page.url.pathname === '/' || page.url.pathname.startsWith('/resort') : page.url.pathname.startsWith(href);
</script>

<nav aria-label="Main" style:grid-template-columns={`repeat(${shown.length}, minmax(0, 1fr))`}>
	{#each shown as it (it.href)}
		<a href={resolve(it.href)} aria-current={active(it.href) ? 'page' : undefined} class:on={active(it.href)}>
			<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
				{#if it.href === '/days'}
					<rect x="3" y="6" width="18" height="12" rx="2"></rect><path d="M15 6v12" stroke-dasharray="2 2"></path>
				{:else}
					<path d={it.icon}></path>
				{/if}
			</svg>
			{it.label}
		</a>
	{/each}
</nav>

<style>
	nav {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: 20;
		background: var(--ink);
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		height: calc(var(--nav-h) + var(--safe-b));
		padding-bottom: var(--safe-b);
	}
	a {
		text-decoration: none;
		color: var(--muted-2);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 3px;
		font-size: 11px;
		font-weight: 500;
	}
	a.on {
		color: var(--gold);
		font-weight: 700;
	}
</style>
