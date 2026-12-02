# Drive-time prediction: research notes (2026-12-01)

The owner's question: can the app predict the drive (time of year, crowds, snow on the road), tell when
skipping the Eisenhower Tunnel (Winter Park, Eldora) wins, and say when US-285 beats I-70 to Breck/Keystone?

## What the routes share

| Resort | Route from Denver | Choke points |
| --- | --- | --- |
| Eldora | Boulder Canyon (CO-119) | none on I-70 |
| Winter Park | I-70 to exit 232 (Empire), US-40 over Berthoud Pass | Floyd Hill / Idaho Springs; Berthoud Pass weather |
| Loveland | I-70, stops before the tunnel | Floyd Hill / Idaho Springs |
| A-Basin, Keystone, Breck, Copper | I-70 through the Eisenhower–Johnson Tunnel | Floyd Hill, tunnel (incl. eastbound metering) |
| Vail | as above, plus Vail Pass | + Vail Pass closures |
| Steamboat | tunnel, Silverthorne, CO-9, US-40; or US-40 via Berthoud | long either way |
| Breck / Keystone / A-Basin (alternative) | US-285 over Kenosha Pass, Fairplay, CO-9 over Hoosier Pass | Kenosha wind closures; Hoosier closures |

So delay can be modelled per **segment** (Floyd Hill → Empire, Empire → tunnel, tunnel → Silverthorne, Vail Pass,
285 corridor) and each resort's drive = the sum of its segments. Winter Park and Eldora skipping the tunnel then
falls out on its own: on a tunnel-metering Saturday they pick up no tunnel delay.

## What's known about I-70 patterns

- Heaviest: holidays, school breaks, and January–February weekends ([CDOT](https://www.codot.gov/news/2025/february/prepare-heavy-travel-i70-mountain-corridor-and-other-mountain-passes-this-weekend)).
- Westbound peaks Friday evening and Saturday morning from Floyd Hill; eastbound peaks Saturday afternoon and
  Sunday late morning into the evening from the tunnel (same CDOT release). Holiday weekends add eastbound
  metering at the tunnel for hours ([CDOT, Presidents Day](https://www.codot.gov/news/2025/february/heavy-i70-traffic-presidents-day-weekend-prepare-for-winter-weather)).
- Delays are volume-driven and skiers leave and return at "remarkably regular times": five years of CDOT
  winter-weekend data ([KUNC](https://www.kunc.org/business/2016-02-22/what-five-years-worth-of-i-70-winter-weekend-travel-times-tells-us)).
  Regular means predictable: a rules model by day type × hour × direction is a reasonable start.
- Leave Denver before ~6:30 am on weekends; return before 2 pm or after 6 pm ([Westword, from Google drive-time data](https://www.westword.com/news/the-best-and-worst-times-to-drive-into-the-mountains-on-i-70-from-denver-8920824)).
- Snow drives traffic: big-storm weekends set records ([9News](https://www.9news.com/article/traffic/record-breaking-traffic-i-70-prediction/73-df4607c3-7a7d-4e84-980b-3b9a7e7a98a1)),
  and squalls close I-70 between Georgetown and the tunnel ([Nov 28, 2026](https://www.thetraveler.org/snow-squalls-snarl-colorado-i-70-us-40-and-denver-flights/)).
- CDOT publishes a GoI70 weekend travel forecast every Thursday afternoon and has a COtrip trip planner
  ([CDOT tips](https://www.codot.gov/programs/dmo/how-to-avoid-i-70-ski-traffic-like-a-pro)). It's for humans, not an API.

## US-285 as the alternative

- Via 285 → Fairplay → CO-9 over Hoosier, Breck is roughly 20 miles and ~30–60 min longer on a clear day, but it
  beats a jammed I-70 ([Westword](https://www.westword.com/best-of/2008/sports-and-recreation/best-beach-5157191),
  [Newschoolers](https://newschoolers.com/news/read/The-perfect-traffic-free-drive-Breckenridge)). The sources are anecdotal.
- Risks: Kenosha Pass closes in high wind ([CDOT 2019](https://www.codot.gov/news/2019/december/mountain-travel-delays-likely-with-holiday-weekend-travel)),
  and Hoosier Pass closures cut it off ([Hoosier conditions](https://blueskylimovail.com/road-conditions/hoosier-pass/)).
  The app already has wind and snow forecasts for nearby resorts, so it can flag both.

## Data sources

| Source | What it gives | Cost / access | Fit |
| --- | --- | --- | --- |
| **CDOT COtrip feed** | Live segment speeds and travel times, incidents, closures, chain law, weather stations | Free, needs an API key ([developer help](https://maps.cotrip.org/help/section/for-developers.html), [feed catalog](https://data.colorado.gov/Transportation/COTRIP-s-Catalog-of-XML-Data-Feeds/9j2v-jtrg)). Docs are old; the current endpoints and schema need confirming after signup. | Best: authoritative, no personal data sent, I-70 and 285 both covered. Live only: no forecast, but **recording it every cron run builds our own history.** |
| **Google Routes API** | Travel time at a future `departureTime`, `trafficModel` BEST_GUESS / PESSIMISTIC / OPTIMISTIC, alternative routes ([docs](https://developers.google.com/maps/documentation/routes/traffic-model)) | Key + billing account; free monthly allowance (check current pricing) | Most accurate "Saturday 7 am" prediction. |
| **TomTom Routing** | Historical + live traffic, several alternatives per call ([docs](https://docs.tomtom.com/routing-api/)) | Free daily quota on the developer plan ([pricing](https://developer.tomtom.com/pricing)) | Google-like, with an easier free tier. `departAt` support unconfirmed. |
| **Mapbox Directions** | `driving-traffic` profile with `depart_at`, typical + live traffic ([docs](https://docs.mapbox.com/api/navigation/directions)) | Key; free tier | Similar to TomTom. |

**Privacy:** routing APIs need an origin. Send a fixed public point (e.g. I-70 at C-470) rather than the
owner's home, and add the home-to-on-ramp minutes locally. That keeps CLAUDE.md's "no personal details" rule.

## Recommendation

1. **Segment rules model (free, no keys).** Base minutes per segment, multiplied by day type (weekday /
   weekend / holiday), departure hour, direction, overnight snow at the pass, and peak season (Jan–Feb). Each
   resort = sum of its segments. 285 is a second route for Breck/Keystone/A-Basin; the app shows whichever is
   faster, plus "take 285" when it wins or is within ~15 min. The tunnel-skip advantage for WP/Eldora comes
   for free. The return trip gets its own estimate, since Sunday eastbound is often the worst leg.
2. **CDOT COtrip live feed** (free key): replaces the rules with real segment times on the day you're
   going ("I-70 tunnel is metering, 285 is 20 min faster now"), adds closures and chain law, and **logs**
   segment times each cron slot. After a season, the rules model becomes "what Saturday 7 am actually
   looked like on snowy weekends", learned from this owner's corridor.
3. **A routing API (TomTom first, Google if needed)** only if 1 + 2 aren't accurate enough for days ahead.

Cron budget: one COtrip fetch per slot is a small parse; it fits in its own `STAGES` slot like SNOTEL.

## Open questions for the owner

- Usual departure time, and whether the score should count the drive home.
- Whether to sign up for a COtrip API key (free).
- Crowd side effect: if the tunnel is jammed, do Winter Park and Loveland get *more* crowded at the resort
  (people bail out early)? The app could add that to the crowd model, but it's a guess without data.
