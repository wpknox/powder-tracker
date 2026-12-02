<script lang="ts">
	let {
		mid,
		lo,
		hi,
		ink = 'var(--ink)',
		band = 'rgba(27,42,74,0.25)',
		height = 60,
		scale = 16,
		label
	}: { mid: number; lo: number; hi: number; ink?: string; band?: string; height?: number; scale?: number; label: string } =
		$props();
	const max = $derived(Math.max(scale, Math.ceil(hi / 4) * 4));
	const pct = (v: number) => `${Math.min(100, Math.max(0, (v / max) * 100))}%`;
</script>

<div class="stake" role="img" aria-label={label} style:height={`${height}px`} style:border-left-color={ink}>
	<div class="band" style:bottom={pct(lo)} style:height={pct(hi - lo)} style:background={band}></div>
	<div class="fill" style:height={pct(mid)} style:background={ink}></div>
</div>

<style>
	.stake {
		position: relative;
		width: 16px;
		flex: none;
		border-left: 2px solid;
	}
	.band {
		position: absolute;
		left: 3px;
		right: 0;
		border-radius: 2px;
	}
	.fill {
		position: absolute;
		left: 3px;
		right: 3px;
		bottom: 0;
		border-radius: 2px 2px 0 0;
		transition: height 0.6s cubic-bezier(0.2, 0.8, 0.2, 1);
	}
</style>
