# Activity ranking service: requirements and decisions

Given a city or town, rank how good the next 7 days will be for skiing, surfing, outdoor sightseeing and indoor sightseeing, using persisted Open-Meteo data.

Stack: Node.js, GraphQL, PostgreSQL. No front end.

All decisions below are agreed as of 15 Dec 2026. Section 3 holds the scoring thresholds and smaller defaults, with the evidence we checked them against. The build order is in [PLAN.md](PLAN.md).

## 1. Questions for the product manager

### The answer we give

| # | Question | Decision | Why | Considered and rejected | Cost we accept |
|---|---|---|---|---|---|
| 1 | What is being ranked? | Activities ranked for the week, each with its 7 daily scores | The brief can be read as "which activity?" or "which day?". One calculation answers both. | Weekly list only; days per activity; activities per day | A rule is needed to combine days (see 2) |
| 2 | How do 7 daily scores become one? | Average of the best 3 days | People pick the good days of a week; they do not use all seven. One freak day cannot win alone. | Average of 7 (buries opportunities); best day (one day equals seven); count of good days (many ties) | "3" is an assumption to validate with users |
| 3 | Does "next 7 days" include today? | Yes: today plus 6 days, in the place's timezone | Usual weather-app convention; helps someone already there | Tomorrow plus 6; a shifting evening cut-off | Late in the day, today's score includes hours already gone |
| 4 | Should scores be explained? | Yes: short reason codes plus the key weather values | Thresholds are judgement calls, so users must be able to see why | Number only (opaque); full factor breakdown (ties clients to the formula) | Reason codes become a contract |

### What "good" means

| # | Question | Decision | Why | Considered and rejected | Cost we accept |
|---|---|---|---|---|---|
| 5 | Who are we scoring for? | The average recreational visitor. For surfing: best at 1-2 m waves, 0 above 4 m. | Fits someone typing a city name. The wave range comes from surf forums and a surf report guide, where posters favour a 4-6 ft face or about head high; see the evidence in section 3. | Enthusiasts (best at 3-5 m, 0 above 7 m): considered because performance marketing may bring in people already interested, but it gives top scores to seas the guide calls experienced-only or hazardous. Skill level as input: not requested. | Expert days are underrated. Revisit if launch users turn out to be mostly enthusiasts. |
| 6 | What if an activity is impossible somewhere? | Always return all 4. Impossible ones have no score, a reason, and sit last. | "Never here" differs from "bad this week". Open-Meteo returns null waves inland with no error, so a 0 would disguise missing data. | Score 0; leave it out | Score is nullable |
| 7 | Do we judge the town or its surroundings? | The town, plus higher ground nearby for skiing | On 15 Dec Chamonix had 0.16 m of snow at town level and 1.05 m at 2500 m. Town-only scoring would get famous ski towns wrong. | Town only (simplest); real resorts and beaches (needs a second data source) | More calls and storage. Surfing is still judged at the town's nearest sea grid cell. |
| 8 | How far and how high for skiing? | 25 km radius, 90th percentile of sampled heights | Gives about 2900 m for Chamonix and 2300 m for Innsbruck. The highest point sampled within 10 km of Chamonix is 3885 m, above normal skiing. | 10 km; 50 km; fixed height above town | Straight-line distance; Denver's resorts are missed |
| 9 | When is skiing not applicable? | When ski ground is less than about 300 m above the lowest sampled terrain | Stops flat, snowy cities ranking for skiing. Relief is a permanent fact, so Chamonix in July scores low but does not vanish. | Needs snow this week (mixes "never" with "not now"); always applicable | Small local hills are excluded; hills do not prove lifts exist |
| 10 | What makes a good indoor day? | Base of 45, rising to 70 as outdoor conditions worsen, dropping only when travel is unsafe | Indoor is always a fair option and should win on rainy days | Opposite of outdoor (a hurricane becomes a perfect museum day); constant; travel comfort only | Depends on the outdoor score. We started with a base of 60, but indoor then ranked first in 4 of 5 real cities, even in weeks with excellent outdoor days. With 45 it leads in 2 of 5. |

### Input and reliability

| # | Question | Decision | Why | Considered and rejected | Cost we accept |
|---|---|---|---|---|---|
| 11 | What if a name is ambiguous? | Two queries: search for places, then rank by place ID | "Springfield" returns at least five US cities. We never silently rank the wrong one, and the ID is a stable key. | Best match plus alternatives; error when ambiguous | Two round trips |
| 12 | How old may data be? | 6 hours | Major weather models typically update about that often, and daily scores rarely change faster | 1 hour (up to 6 times the calls); 24 hours (near days go wrong) | Can lag on fast-changing storms |
| 13 | What if Open-Meteo is down? | Serve data up to 24 hours old, marked stale; after that, a clear error | A 10-hour-old forecast is still useful; a 3-day-old one is misleading | Always fail; stale at any age | Two age limits to explain |
| 14 | What usage do we design for? | Non-commercial, one server, a few hundred active places a day | Fits the free tier | Multi-server production; demo only | **Commercial use needs a paid plan** |

Open-Meteo terms, checked 15 Dec 2026: the free API is for non-commercial use, under 10,000 calls a day, 5,000 an hour and 600 a minute, with no uptime guarantee. Data is CC BY 4.0, so attribution is required.

## 2. Engineering decisions

**Refresh on request, when stale.** Data under 6 hours old is used as is. Otherwise we fetch, save and answer. Simultaneous requests for one place share one fetch.
- Why: we only fetch places people ask about, and there is no scheduler to run.
- Rejected: background refresh (can serve very old data for rarely used places); scheduled job (spends quota on places nobody revisits); both together (two paths to keep from colliding).
- Cost: the first request after expiry is slower.

**Store the latest weather as typed daily rows; compute scores on read.**
- Why: weather is fact and scoring is opinion. Changing a threshold needs no migration or recalculation, and 28 small calculations per request are cheap.
- Rejected: keeping every fetch (no feature needs history); storing scores (they go out of date when rules change); raw JSON (ties storage to Open-Meteo's format).
- Cost: we cannot audit past answers or measure forecast accuracy.

**PostgreSQL.**
- Why: the usual production choice, with a path to several servers through database-level locks.
- Rejected: SQLite (easier for reviewers to run, but limited to one server); Redis (expiry deletes the stale data we want during an outage).
- Cost: reviewers need Docker, so startup must be one command.

**Fetch 8 days, show 7.** A forecast up to 24 hours old can cross midnight. The extra day keeps the window complete. Confirmed that both the forecast and marine APIs return 8 days.

**Look up terrain once per place and keep it.**
- Why: terrain does not change, and lookups use quota quickly. We were rate-limited after 10 requests of 60 points, which fits each point counting as one call.
- Rejected: every 6 hours with the weather (about 212 calls per place a day instead of 12, so about 47 places a day instead of 800); every 30 days (one more expiry rule for data that does not change).
- Cost: if we change the radius or percentile, stored values must be recalculated.

**Quota estimate.** One refresh is at most 3 calls (town, ski ground, sea), or 12 a day per place. 10,000 / 12 is about 800 places a day at worst, before one-off terrain lookups. Keep each request to 10 variables or fewer, because larger ones count as more than one call.

## 3. Approved defaults

### Scoring thresholds

Values between the points are interpolated. Factors multiply, so one terrible factor cannot be averaged away.

| Activity | Best | Falls to 0 |
|---|---|---|
| Skiing (at ski ground) | Snow depth 60 cm or more, gusts under 40 km/h, maximum below 2°C | Depth under 10 cm or gusts over 80 km/h; warmth lowers the score but never to 0 |
| Surfing | Waves 1-2 m, period 10 s or more, gusts under 25 km/h | Waves under 0.3 m or over 4 m; short period and wind lower the score |
| Outdoor sightseeing | Feels like 15-25°C, dry, mostly sunny, gusts under 30 km/h | Feels below -10°C or above 38°C, thunderstorm, or gusts over 80 km/h |
| Indoor sightseeing | 45 + 25 x (1 - outdoor / 100) | Never 0; capped at 20 for thunderstorms, gusts over 90 km/h or 20 cm or more of new snow |

On wave height alone, a 3 m day scores 50.

### Evidence for the thresholds

| Activity | What we found | What we did |
|---|---|---|
| Surfing | One [surf report guide](https://liveearthviewer.com/ocean/learn/how-to-read-a-surf-report) rates 0.8-1.5 m fun for most surfers, 2.5-4 m for experienced surfers only, and 4 m and up hazardous. Forum posters name [a 4-6 ft face](https://surfing-waves.com/forum/viewtopic.php?f=6&t=5054) or [about head high](https://surfing-waves.com/forum/viewtopic.php?f=6&t=41399) as their favourite or comfortable size. | Best at 1-2 m, which covers the guide's "fun" band and the sizes forum posters like. 0 above 4 m, the guide's hazard line. See question 5. |
| Skiing: wind | A [weather service](https://www.weatherzone.com.au/news/dont-expect-too-many-chairlifts-running-this-weekend/1373427) expects lift closures as winds near 70-80 km/h, and says there is no fixed limit | Kept 0 above 80 km/h. Closed lifts are closed for everyone. |
| Skiing: snow | A [snow depth guide](https://howmuchblog.com/?p=15037) gives 30-45 cm packed for easy groomed runs and 45-60 cm for steeper ones | Kept 60 cm as best; 30 cm scores 40 on depth alone |
| Sightseeing | Tourism climate research confirms the factors (comfort, rain, sun, wind), but we did not find its rating tables | Kept our own judgement |

This is light evidence: a few guides and individual forum posts, not a survey. Forums usually quote the height of the breaking wave face, while Open-Meteo gives open-sea wave height, so the numbers are not directly comparable.

### Behaviour

- **Big-wave notice.** Days with waves of 2.5 m or more carry the reason `EXPERIENCED_SURFERS_ONLY`. A 2.5 m day still scores 75 on height, so a non-expert needs that context.
- **One source fails.** If only marine data is unavailable, return the other activities and mark surfing `DATA_UNAVAILABLE`.
- **Missing days.** A day without data has no score. With fewer than 3 scored days, the weekly score is null.
- **Place search is live.** Only the weather and the chosen place are persisted; `searchPlaces` calls the geocoder each time.
- **Ties** use a fixed activity order, so results are repeatable.
- **Terrain sample** is 50 points per new place. We planned 25, but that put Chamonix at 3285 m against 2863 m with 60 points. With 50 it is 2916 m, and Innsbruck is 2260 m.
- **Language:** TypeScript.

### API sketch

The final schema is in [src/graphql/schema.ts](src/graphql/schema.ts). It adds `weatherCode` and `temperatureMaxC` to `Conditions`.

```graphql
type Query {
  searchPlaces(name: String!): [Place!]!
  activityRanking(placeId: ID!): ActivityRanking!
}

type Place {
  id: ID!
  name: String!
  region: String
  country: String
  timezone: String!
}

type ActivityRanking {
  place: Place!
  fetchedAt: String!            # oldest source used
  isStale: Boolean!             # true when older than 6 hours
  attribution: String!          # required by CC BY 4.0
  activities: [ActivityScore!]! # always 4, best first, unscored last
}

type ActivityScore {
  activity: Activity!
  score: Int                    # average of best 3 days; null if not applicable
  unavailableReason: UnavailableReason
  days: [DayScore!]!            # empty when not applicable
}

type DayScore {
  date: String!                 # local date at the place
  score: Int
  reasons: [ReasonCode!]!
  conditions: Conditions!
}

type Conditions {               # only values relevant to the activity are set
  apparentTemperatureMaxC: Float
  precipitationMm: Float
  windGustMaxKmh: Float
  snowDepthM: Float
  snowfallCm: Float
  waveHeightMaxM: Float
  wavePeriodMaxS: Float
}

enum Activity { SKIING SURFING OUTDOOR_SIGHTSEEING INDOOR_SIGHTSEEING }
enum UnavailableReason { NO_MARINE_DATA NOT_ENOUGH_RELIEF DATA_UNAVAILABLE }
enum ReasonCode {
  GOOD_CONDITIONS LITTLE_SNOW TOO_WARM TOO_COLD TOO_HOT STRONG_WIND
  WAVES_TOO_SMALL WAVES_TOO_BIG SHORT_WAVE_PERIOD EXPERIENCED_SURFERS_ONLY
  RAIN THUNDERSTORM OVERCAST
  POOR_OUTDOOR_WEATHER UNSAFE_TRAVEL
}
```

### Storage sketch

| Table | Key | Holds |
|---|---|---|
| `place` | Geocoder ID | Name, region, country, coordinates, elevation, timezone, ski ground elevation, lowest sampled elevation |
| `forecast_fetch` | Place + source (`TOWN`, `SKI_GROUND`, `SEA`) | When it was fetched |
| `daily_weather` | Place + source + date | Typed weather values, nullable |

Each refresh replaces one source's rows in a single transaction, so readers never see a half-updated forecast.

## 4. Done means

- `docker compose up` starts the API and database.
- Unit tests cover each scoring rule, including its limits and nulls.
- Integration tests with a fake Open-Meteo cover: fresh data makes no call; stale data makes one; simultaneous requests share one fetch; an outage serves flagged stale data; an outage past 24 hours returns an error; the window stays complete after midnight.
- Manual check: Chamonix, Lisbon, Denver and Amsterdam give sensible rankings.
- The README covers setup, the main decisions, known limits and what was left out.

### Deliberately left out

> CI, authentication, rate limiting and metrics were left out on purpose to keep this submission focused. A production version would need all four. It would also need a paid Open-Meteo plan for commercial use and, with more than one server, a shared lock so that servers do not fetch the same place twice.

Next steps if the product grows: real ski resorts and surf spots, skill levels, and forecast history for checking accuracy.
