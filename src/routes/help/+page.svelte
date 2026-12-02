<script lang="ts">
	import { resolve } from '$app/paths';
	let { data } = $props();
	// Viewers can't open Organize or Alerts, so they get the name without a dead link.
	const owner = $derived(data.role === 'owner');
	const inch = (n: number) => `${n}″`;
</script>

<svelte:head><title>How it works · Powder Tracker</title></svelte:head>

<div class="page">
	<header class="page-head">
		<a class="back" href={resolve('/')}>‹ Forecast</a>
		<h1>How it works</h1>
		<p class="lead">Tap a question to open it.</p>
	</header>

	<h2 class="section-title">Forecast tab</h2>
	<div class="card faq">
		<details>
			<summary>What does “My order” mean?</summary>
			<p>
				Your pinned resorts first, in the order you set on {#if owner}<a href={resolve('/manage')}>Organize</a>{:else}Organize{/if} (drag the ⠿ handle). Resorts you haven't pinned
				come after them, A to Z. It never changes with the weather, so your favourites are always in the same place.
			</p>
		</details>
		<details>
			<summary>What do the other sorts do?</summary>
			<ul>
				<li><b>Best bet</b>: highest score first, the same scoring as the pick at the top. Good snow you can actually get to beats more snow far away.</li>
				<li><b>Most snow</b>: biggest forecast total first. That's the next 72 hours, or Saturday + Sunday in weekend mode. Raw inches only, no crowds or drive.</li>
				<li><b>Closest</b>: shortest drive from {data.home} first.</li>
			</ul>
		</details>
		<details>
			<summary>Next 3 days vs This weekend</summary>
			<p>
				<b>Next 3 days</b> looks at today (until 10 am), tomorrow and the day after, and tells you the best one. If tomorrow is a dump, it says
				tomorrow.
			</p>
			<p>
				<b>This weekend</b> looks only at the coming Saturday and Sunday. The stake on each card switches to weekend snow (Friday 4 pm to Sunday
				4 pm, which is what you'd ski). On a Saturday afternoon it's just Sunday; from Sunday afternoon on, it's next weekend. A weekend 4+ days
				out will still move, so check back.
			</p>
		</details>
		<details>
			<summary>Why isn't the pick the resort with the most snow?</summary>
			<p>
				The pick is about powder <i>you'll actually ski</i>. Big storms at resorts close to Denver get tracked out fast on weekends, and a long
				drive costs you. The “Why not X?” line says what beat the snowiest resort. Open “How the score adds up” on the pick to see every part.
			</p>
		</details>
		<details>
			<summary>Go / Worth it / Skip</summary>
			<p>
				The coloured stub on each card. It rates the single best day in the window: <b>Go</b> is a score of 50+, <b>Worth it</b> 25+, and
				<b>Skip</b> anything lower. A card can show a decent total and still say Skip when that snow is split over two days, falls during the day,
				or is eaten by crowds and the drive.
			</p>
		</details>
		<details>
			<summary>Reading a card</summary>
			<ul>
				<li><b>Leave 6:25 Sun · 2 h 04 m</b>: when to leave on that resort's best day to arrive on time, and the predicted drive.</li>
				<li><b>Chairlift</b>: the next 72 hours, one chair per 6 hours (Friday to Sunday in weekend mode). Empty means no snow; sand, gold and orange mean light, moderate and heavy.</li>
				<li><b>Snow stake</b>: the headline total. The faded band is the likely range.</li>
				<li><b>Flakes</b>: one falling flake per forecast inch.</li>
				<li><b>+N″ 24 h</b>: snow a nearby SNOTEL station actually measured in the last day.</li>
				<li><b>★</b>: pinned. Tap it to pin or unpin.</li>
			</ul>
		</details>
	</div>

	<h2 class="section-title">Driving</h2>
	<div class="card faq">
		<details>
			<summary>When should I leave?</summary>
			<p>
				You set when you want to arrive (now {data.arriveBy}) on the {#if owner}<a href={resolve('/alerts')}>Alerts</a>{:else}Alerts{/if} tab, and the app works back to when you
				need to leave, with that day's traffic:
			</p>
			<ul>
				<li><b>Each card</b> on the Forecast tab: “Leave 6:25 Sun · 2 h 04 m” for that resort's best day.</li>
				<li><b>A resort's page</b>: “When to leave” for each of the next 7 days. Use − / + (or tap the time) to try a different arrival time there; it doesn't change your default. Tap a day for its forecast.</li>
				<li><b>The pick</b>: when to leave, plus a tip when leaving up to an hour earlier saves 15+ minutes in the car.</li>
			</ul>
			<p>
			</p>
			<p>
				The drive is predicted per stretch of road: Floyd Hill, the tunnel, Vail Pass, Berthoud, Rabbit Ears, Kenosha and Hoosier. Weekends,
				holidays, January–February and powder days add traffic, worst around 8–9 am; overnight snow slows the passes. Winter Park skips the
				tunnel and Eldora skips I-70 entirely, so on a bad Saturday they lose less time.
			</p>
		</details>
		<details>
			<summary>When does it say to take 285?</summary>
			<p>
				For Breck, Copper and Keystone it also works out US-285 over Kenosha and Hoosier. It picks 285 when it's faster, or within 10 minutes
				of I-70: a road that keeps moving beats sitting at Floyd Hill. It doesn't know about wind closures on Kenosha yet, so check COtrip
				before you go.
			</p>
		</details>
		<details>
			<summary>How does the drive count in the score?</summary>
			<p>
				The first hour is free; each hour after that costs {inch(data.perHour)} of powder, using that day's predicted drive. The normal drive
				for each resort (a clear Tuesday) is set with ✎ on {#if owner}<a href={resolve('/manage')}>Organize</a>{:else}Organize{/if}.
			</p>
			<p>
				The drive home isn't counted yet.
			</p>
		</details>
		<details>
			<summary>How good are the drive predictions?</summary>
			<p>
				They're estimates built from CDOT's usual patterns, not live traffic: expect them to be in the right range, not to the minute. They
				don't know about crashes, closures or Kenosha wind, and the drive home isn't counted yet. Check COtrip before you go on a storm day.
			</p>
		</details>
	</div>

	<h2 class="section-title">The score</h2>
	<div class="card faq">
		<details>
			<summary>How is the score worked out?</summary>
			<p>It's “effective inches” of powder, turned into 0–100 with diminishing returns (going from 2″ to 6″ matters more than 10″ to 14″).</p>
			<ul>
				<li><b>Overnight snow</b> (4 pm to 6 am) counts, but leaning toward the low end of the range so an optimistic model can't oversell a day.</li>
				<li><b>Daytime snow</b> (6 am to 4 pm) gets half credit. It refills while you ski.</li>
				<li><b>Cold snow</b> (under 20°F) gets a 10% bonus for being lighter.</li>
				<li><b>Wind</b> gusts of 45+ mph and <b>rain risk</b> at the base take a cut.</li>
				<li><b>Crowds</b>: weekends and holidays, resorts close to Denver, big storms and smaller mountains all mean more of the snow gets skied off before you get there.</li>
				<li><b>Drive</b>: that day's predicted drive (see Driving above).</li>
			</ul>
		</details>
		<details>
			<summary>Why does the pick change from day to day?</summary>
			<p>
				Forecasts are refreshed every hour, and storms 3+ days out shift a lot. A wide range on the stake means the models disagree, so give it
				a day. Inside about 48 hours the high-resolution HRRR model takes over and the numbers settle down.
			</p>
		</details>
	</div>

	<h2 class="section-title">The forecast</h2>
	<div class="card faq">
		<details>
			<summary>Where do the numbers come from?</summary>
			<p>
				Three weather models through Open-Meteo: <b>HRRR</b> (high resolution, the first ~2 days), <b>ECMWF</b> (the European model, out to 15
				days) and <b>GFS</b> (the American model). Each is pulled at about ⅔ of the way up the mountain. The headline is the middle of what the
				models say, and the range comes from ECMWF's 51-run ensemble, widened to include every model.
			</p>
		</details>
		<details>
			<summary>Why do these numbers differ from other apps?</summary>
			<p>
				Most apps turn rain-equivalent into snow at a flat ratio. This one uses the temperature: wet snow near freezing is about 8:1, and cold,
				fluffy snow up to 17:1. Each resort also has a “snow ratio tune” on Organize, which you can adjust after comparing forecasts against the
				measured snow.
			</p>
		</details>
		<details>
			<summary>What's on the Snow obs tab?</summary>
			<p>
				Measured snow, not forecast: depth and new snow from the SNOTEL station nearest each resort. These are automated stations in the
				backcountry nearby, so they're close to but not the same as the resort's own report.
			</p>
		</details>
		<details>
			<summary>Does it work without signal?</summary>
			<p>Yes. Once it's on your home screen, it shows the last forecast it loaded, which is handy at the trailhead.</p>
		</details>
	</div>

	<h2 class="section-title">Organizing &amp; alerts</h2>
	<div class="card faq">
		<details>
			<summary>Pinned vs groups</summary>
			<p>
				<b>Pinned</b> is your short list, in your order; it's what the Forecast tab shows by default and what alerts watch. <b>Groups</b> (like
				Ikon or Epic) are filters: a resort can be in several, pinned or not, and each group becomes a button on the Forecast tab.
			</p>
		</details>
		<details>
			<summary>How do I reorder my resorts?</summary>
			<p>
				On {#if owner}<a href={resolve('/manage')}>Organize</a>{:else}Organize{/if}, press and drag the ⠿ handle on the left of a pinned resort. With a keyboard, focus the handle and use
				the arrow keys. Changes save on their own; a “Saved ✓” pill confirms it.
			</p>
		</details>
		<details>
			<summary>When do I get an alert?</summary>
			<ul>
				<li>A pinned resort is forecast {inch(data.alertForecastIn)}+ in the next 48 hours, with the low end at least {inch(data.alertForecastLowIn)}.</li>
				<li>A pinned resort measured {inch(data.alertObsIn)}+ overnight.</li>
				<li>A 6 am digest, only when something changed by 2″ or more (including your trip watches).</li>
			</ul>
			<p>Each storm alerts once. Set it up, change the thresholds or send a test on the {#if owner}<a href={resolve('/alerts')}>Alerts</a>{:else}Alerts{/if} tab.</p>
		</details>
	</div>

	<p class="credit">Weather data by <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0) · NWS · NRCS SNOTEL.</p>
</div>

<style>
	.back {
		color: var(--ink);
		font-weight: 700;
		text-decoration: none;
		min-height: 36px;
		display: inline-flex;
		align-items: center;
	}
	.lead {
		margin: 4px 0 0;
		font-size: 14px;
	}
	.faq {
		padding: 0 16px;
	}
	details + details {
		border-top: 2px dashed var(--dash);
	}
	summary {
		list-style: none;
		cursor: pointer;
		min-height: 48px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		font-weight: 700;
		font-size: 15px;
		color: var(--ink);
	}
	summary::-webkit-details-marker {
		display: none;
	}
	summary::after {
		content: '+';
		font-family: var(--mono);
		font-size: 18px;
		color: var(--orange);
		flex: none;
	}
	details[open] summary::after {
		content: '–';
	}
	details p,
	details ul {
		margin: 0 0 12px;
		font-size: 14px;
		line-height: 1.5;
		color: var(--ink-2);
	}
	details ul {
		padding-left: 18px;
	}
	details li + li {
		margin-top: 4px;
	}
	details a {
		color: var(--link);
		font-weight: 600;
	}
	.credit {
		margin: 18px 0 0;
		font-size: 12px;
		color: var(--muted);
		text-align: center;
	}
</style>
