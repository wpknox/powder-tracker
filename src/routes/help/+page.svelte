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
				come after them, A to Z. It never changes with the weather, so your favorites are always in the same place.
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
			<p>
				The weekend pick and “Best bet” rank by <b>Ski day</b> (see The score), not powder alone, because you're going anyway: there's always a
				best option, even on a dry weekend. Each card shows both: the powder rating on the stub, and “Ski day N” under it.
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
				The colored stub on each card. It rates the single best day in the window: <b>Go</b> is a score of 50+, <b>Worth it</b> 25+, and
				<b>Skip</b> anything lower. A card can show a decent total and still say Skip when that snow is split over two days, falls during the day,
				or is eaten by crowds and the drive. That's the powder rating; in weekend mode the card also shows Ski day, which is what ranks it.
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
				<li><b>☀️ bluebird</b>: mostly clear skies (NWS, 9 am–3 pm) with 3″+ of fresh snow in the days before.</li>
				<li><b>💨 windy / holds likely</b>: gusts of 40+ or 55+ mph in ski hours, when exposed upper lifts may stop.</li>
				<li><b>Epic · 2 left / 🎟 ticket</b>: what the day costs with your passes (see “Does it know my pass?”).</li>
				<li><b>Ski day N</b> (weekend mode): the Ski day rating, with “thin base” when SNOTEL shows under 24″ of snow.</li>
			</ul>
		</details>
		<details>
			<summary>A quick look, like a widget</summary>
			<p>
				<a href={resolve('/glance')}>Glance</a> fits on one screen: the next-3-days and weekend picks, the five snowiest pinned resorts
				(next 72 h · weekend) and whether any road to them is closed or under chain law. It refreshes itself every 10 minutes and
				whenever you come back to it. On Android, long-press the app icon for shortcuts: This weekend, Glance, Roads, Log a ski day.
			</p>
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
				The drive is predicted per stretch of road: Floyd Hill, the tunnel, Vail Pass, Berthoud, Rabbit Ears, Kenosha and Hoosier. Weekends,
				holidays, January–February and powder days add traffic, worst around 8–9 am; overnight snow slows the passes. Winter Park skips the
				tunnel and Eldora skips I-70 entirely, so on a bad Saturday they lose less time.
			</p>
		</details>
		<details>
			<summary>When does it say to take 285?</summary>
			<p>
				For Breck, Copper and Keystone it also works out US-285 over Kenosha and Hoosier. It picks 285 when it's faster, or within 10 minutes
				of I-70: a road that keeps moving beats sitting at Floyd Hill. If COtrip reports I-70 closed on the way, it switches to 285 whatever
				the minutes say.
			</p>
		</details>
		<details>
			<summary>How does the drive count in the score?</summary>
			<p>
				The first hour is free; each hour after that costs {inch(data.perHour)} of powder, using that day's predicted drive. The normal drive
				for each resort (a clear Tuesday) is set with ✎ on {#if owner}<a href={resolve('/manage')}>Organize</a>{:else}Organize{/if}.
			</p>
			<p>
				The drive home is shown but not scored (you'd pay it wherever you go).
			</p>
		</details>
		<details>
			<summary>What about the drive home?</summary>
			<p>
				Set when you usually leave the resort (now {data.leaveResortAt}) on the {#if owner}<a href={resolve('/alerts')}>Alerts</a>{:else}Alerts{/if} tab.
				Eastbound I-70 backs up from the tunnel and again at Floyd Hill on weekend afternoons, worst on Sundays from about 2 to 6 pm,
				so each day under “When to leave” shows when you'd get home when it's notably slower than usual, and the pick adds a 🏠 line on
				weekends. When leaving earlier, or waiting it out until after 6 (après), saves 20+ minutes, it says so.
			</p>
		</details>
		<details id="roads">
			<summary>Live road conditions</summary>
			<p>
				Every 10–20 minutes the app reads CDOT's COtrip feed: closures, chain and traction law, crashes and road conditions (icy, snow packed)
				on the roads each resort's drive uses. They show on the Roads banner at the top of the Forecast tab, under “On the roads now” on a
				resort's page, and on the Roads page. “Drive home” marks ones only in the other direction.
			</p>
			<p>
				For <b>today's</b> leave times, anything on the way up adds time: a closure about 60 min, chain law 25, a crash 10, traction law 8,
				and icy or snow-packed stretches 5 each (15 at most). Other days use the usual-traffic model only.
			</p>
			<p>
				With alerts on, you get a push from 4 to 10 am on weekends, holidays and saved trip days when a road on the way to a pinned resort is
				closed, or has chain law on every route there. Each event pushes once.
			</p>
		</details>
		<details>
			<summary>Wind on Kenosha Pass</summary>
			<p>
				US 285 crosses Kenosha Pass, open and high, where wind drifts snow across the road. The app checks the gust forecast for the
				pass every 20 minutes; on routes over it, gusts of 45 mph or more add 5–20 minutes (morning gusts on the way up, afternoon gusts
				on the way home) and show a 💨 note under “When to leave”.
			</p>
		</details>
		<details>
			<summary>How good are the drive predictions?</summary>
			<p>
				They're estimates built from CDOT's usual patterns, plus today's live COtrip events and the Kenosha gust forecast: expect them to be
				in the right range, not to the minute. They don't see ordinary slow traffic, and the app has no live travel times.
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
			<summary>Does it know my pass?</summary>
			<p>
				Yes, once you set it up under “Your passes” on the {#if owner}<a href={resolve('/alerts')}>Alerts</a>{:else}Alerts{/if} tab. Each group from
				Organize can be an unlimited pass or a pass with a number of days. Resorts on an unlimited pass cost nothing extra. A limited pass
				shows “Epic · 2 left” and costs a little (so a tie goes to your unlimited pass); its days are counted from My days since August 1.
				On holiday dates (Christmas week, the Friday and Saturday after Thanksgiving, MLK and Presidents' weekends) the pick reminds you to check your limited pass for blackouts.
				Anywhere else, or once the days are used, counts a lift ticket (4″ of snow by default), so it only wins on a clearly bigger day.
				Friends with the viewer code see picks without your passes.
			</p>
		</details>
		<details>
			<summary>What's Ski day?</summary>
			<p>
				The powder score asks “is there fresh snow worth the drive?”. Ski day asks “where's the best skiing?”, so it always ranks every resort.
				It starts from the powder parts above (without rounding a bad day up to zero, so drive and crowds still count) and adds:
			</p>
			<ul>
				<li><b>Recent snow, still soft</b>: half of the day before's snow, a quarter of two days before, a tenth of three days before. Saturday's storm helps Sunday.</li>
				<li><b>The last 7 days</b> of snow at the nearest SNOTEL station (up to +3″).</li>
				<li><b>Thin cover</b>: under 24″ of depth at SNOTEL takes off up to 8″. It's a penalty, not a veto: a big enough storm still wins.</li>
				<li><b>Base vs the others</b>: up to ±2″ for a deeper or shallower base than the median resort. SNOTEL sits near, not at, each resort, so this compares resorts rather than measuring the base.</li>
			</ul>
			<p>It's turned into 0–100 on a curve where 2″ of good snow is about 50 and 8″ about 88. Tap a day on a resort's page to see its Ski day parts.</p>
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
				<li>A road on the way to a pinned resort is closed, or has chain law on every route there: 4 to 10 am on weekends, holidays and trip days.</li>
			</ul>
			<p>Each storm and each road event alerts once. Set it up, change the thresholds or send a test on the {#if owner}<a href={resolve('/alerts')}>Alerts</a>{:else}Alerts{/if} tab.</p>
		</details>
		<details>
			<summary>Signed in with your own code?</summary>
			<p>
				Then the app is set up for you: the <b>Me</b> tab holds your pinned resorts (or tap ☆ on any card) and your passes, and the
				pick and the “Epic · 2 left” / “🎟 ticket” tags follow them. A limited pass isn't counted down for you, since there's no ski log
				for friends. Your settings don't change anyone else's.
			</p>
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
