# Activity ranking service

A GraphQL service that takes a city or town and ranks how good the next 7 days will be for skiing, surfing, outdoor sightseeing and indoor sightseeing. Weather comes from [Open-Meteo](https://open-meteo.com/) and is stored in PostgreSQL, not fetched on every request.

## Run it

You need Docker.

```bash
docker compose up --build
```

Open http://localhost:4000/graphql for an interactive query page. First find a place:

```graphql
{
  searchPlaces(name: "Lisbon") { id name region country }
}
```

Then rank it by ID:

```graphql
{
  activityRanking(placeId: "2267057") {
    place { name }
    fetchedAt
    isStale
    activities {
      activity
      score
      unavailableReason
      days { date score reasons conditions { waveHeightMaxM windGustMaxKmh } }
    }
  }
}
```

Errors carry a code: `PLACE_NOT_FOUND` or `UPSTREAM_UNAVAILABLE`.

## Develop and test

You need Node.js 22 or later, plus Docker for the database.

```bash
npm ci
npm run db:up
npm test
npm run dev
```

Tests use a separate `activity_test` database and a fake Open-Meteo server, so they need no internet and use no quota. Stop the Docker API first if you run `npm run dev`, because both use port 4000.

## Documents

| File | Read it for |
|---|---|
| [DECISIONS.md](DECISIONS.md) | Questions for the product manager, what was decided, why, and what was rejected |
| [PLAN.md](PLAN.md) | The build, split into ten commits with tests and completion criteria |

## How it works

1. `searchPlaces` finds matching places, because names like "Springfield" are ambiguous.
2. `activityRanking` takes the chosen place's ID. It uses stored weather if it is under 6 hours old; otherwise it fetches and saves a new forecast.
3. Each activity gets a score from 0 to 100 per day, with reasons. Its weekly score is the average of its best 3 days.

## Decisions that shape the results

- **Scored for the average recreational visitor.** Surfing is best at 1-2 m waves and 0 above 4 m, a range taken from surf forums and a surf report guide. Days with waves of 2.5 m or more are flagged for experienced surfers only. This is **not safety advice**.
- **Skiing is judged on nearby high ground**, not in the town. On 15 Dec 2026 Chamonix had 0.16 m of snow in town and 1.05 m at 2500 m.
- **Impossible is not the same as bad.** Surfing in Denver is marked not applicable, not scored 0.
- **Weather is stored; scores are calculated on read**, so a rule change applies at once.
- **Outages are softened.** If Open-Meteo is down, data up to 24 hours old is served and marked stale.

## Checked against real data

Weekly scores on 15 Dec 2026:

| Place | Skiing | Surfing | Outdoor | Indoor |
|---|---|---|---|---|
| Chamonix | **90** | not applicable | 68 | 77 |
| Lisbon | not applicable | 70 | 65 | **83** |
| Biarritz | not applicable | 62 | 64 | **80** |
| Denver | not applicable | not applicable | 64 | **78** |
| Amsterdam | not applicable | not applicable | 55 | **78** |

The first request for a place took 120-590 ms, and a repeat from storage 4-24 ms.

**What this shows:** indoor sightseeing wins too easily. It starts at 60 and gains points in bad weather, and the weekly score then picks its best 3 days, which are the worst days outside. Lisbon scores 98 for outdoor sightseeing on the first day, yet indoor still wins the week. Lowering the indoor base is the likely fix; it is one number in [src/scoring/thresholds.ts](src/scoring/thresholds.ts).

## Known limits

- High ground does not prove that ski lifts exist, and surfing uses the sea point nearest the town, not a known surf spot.
- Scoring thresholds are judgement calls, checked against a few guides and forum posts.
- Place search calls Open-Meteo every time; only ranked places and their weather are stored.
- During an outage, a request can wait up to 5 seconds per call before stale data is used.
- Designed for one server and a few hundred active places a day, within Open-Meteo's free tier.

## Deliberately left out

CI, authentication, rate limiting and metrics are not implemented, on purpose, to keep the task thin. They are known requirements for a production version, as are a paid Open-Meteo plan for commercial use and a shared lock between servers.

## Attribution

Weather data by [Open-Meteo.com](https://open-meteo.com/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
