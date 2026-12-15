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

## Architecture

```mermaid
flowchart TB
    client([API client])

    subgraph service[Node.js service]
        api["GraphQL API<br/>src/graphql"]
        ranking["Ranking<br/>src/ranking.ts<br/>shares simultaneous loads"]
        places["Places<br/>src/places<br/>search, lookup, terrain"]
        forecast["Forecast<br/>src/forecast<br/>6 h and 24 h rules"]
        scoring["Scoring<br/>src/scoring<br/>pure functions"]
        storage["Storage<br/>src/storage"]
        openmeteo["Open-Meteo client<br/>src/openmeteo"]
    end

    db[("PostgreSQL<br/>places, daily weather")]
    external["Open-Meteo<br/>geocoding, elevation,<br/>forecast, marine"]

    client --> api
    api -->|activityRanking| ranking
    api -->|searchPlaces| places
    ranking --> places
    ranking --> forecast
    ranking --> scoring
    places --> storage
    places --> openmeteo
    forecast --> storage
    forecast --> openmeteo
    storage --> db
    openmeteo --> external
```

Scoring never touches the database or the network. It takes weather in and returns scores, so rules can change and be tested alone.

## Request flows

### First ranking of a new place

```mermaid
sequenceDiagram
    actor Client
    participant API as Service
    participant DB as PostgreSQL
    participant OM as Open-Meteo

    Client->>API: searchPlaces("Lisbon")
    API->>OM: Search by name
    OM-->>API: Matching places
    API-->>Client: IDs, regions, countries

    Client->>API: activityRanking(placeId)
    API->>DB: Find place
    DB-->>API: Not stored
    API->>OM: Place by ID
    OM-->>API: Coordinates, timezone
    API->>OM: Height of 50 points within 25 km
    OM-->>API: Elevations
    API->>DB: Save place and ski ground height
    API->>DB: Load stored weather
    DB-->>API: None
    par Town
        API->>OM: 8-day forecast
        OM-->>API: Daily weather
    and Sea
        API->>OM: 8-day wave forecast
        OM-->>API: Waves, or nulls inland
    and Ski ground, if hilly enough
        API->>OM: 8-day forecast at that height
        OM-->>API: Snow, wind, temperature
    end
    API->>DB: Save each source in its own transaction
    API->>API: Score 7 days and rank
    API-->>Client: Ranking
```

### Later requests: fresh or stale

```mermaid
sequenceDiagram
    actor Client
    participant API as Service
    participant DB as PostgreSQL
    participant OM as Open-Meteo

    Client->>API: activityRanking(placeId)
    Note over API: Simultaneous requests for<br/>one place share this load
    API->>DB: Load place and weather
    DB-->>API: Both stored
    alt Under 6 hours old
        Note over API: Use stored weather
    else 6 hours old or more
        API->>OM: Fetch the stale sources
        OM-->>API: New forecast
        API->>DB: Replace stored weather
    end
    API->>API: Score 7 days and rank
    API-->>Client: Ranking, isStale: false
```

### When Open-Meteo is down

```mermaid
sequenceDiagram
    actor Client
    participant API as Service
    participant DB as PostgreSQL
    participant OM as Open-Meteo

    Client->>API: activityRanking(placeId)
    API->>DB: Load place and weather
    DB-->>API: Weather 6 hours old or more
    API->>OM: Fetch the stale sources
    OM--xAPI: Error, rate limit or 5 s timeout
    alt Stored weather is at most 24 hours old
        API->>API: Score 7 days and rank
        API-->>Client: Ranking, isStale: true
    else Older than 24 hours
        API-->>Client: Error UPSTREAM_UNAVAILABLE
    end
```

Each source is handled separately. If only the sea or ski ground forecast is lost, that one activity is marked `DATA_UNAVAILABLE` and the rest are still ranked. Losing the town forecast is an error, because both kinds of sightseeing need it.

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
| Chamonix | **90** | not applicable | 68 | 62 |
| Lisbon | not applicable | **70** | 65 | 68 |
| Biarritz | not applicable | 62 | 64 | **65** |
| Denver | not applicable | not applicable | **64** | 63 |
| Amsterdam | not applicable | not applicable | 55 | **63** |

The first request for a place took 120-590 ms, and a repeat from storage 4-24 ms.

**What we changed after this check:** indoor sightseeing first had a base score of 60 and came first in four of these five places. Its best days are the worst days outside, so the best-3-days rule favours it. We lowered the base to 45.

## Known limits

- Several weekly scores are only a few points apart. Treat those as close calls, and look at the daily scores.
- High ground does not prove that ski lifts exist, and surfing uses the sea point nearest the town, not a known surf spot.
- Scoring thresholds are judgement calls, checked against a few guides and forum posts.
- Place search calls Open-Meteo every time; only ranked places and their weather are stored.
- During an outage, a request can wait up to 5 seconds per call before stale data is used.
- Designed for one server and a few hundred active places a day, within Open-Meteo's free tier.

## Deliberately left out

CI, authentication, rate limiting and metrics are not implemented, on purpose, to keep the task thin. They are known requirements for a production version, as are a paid Open-Meteo plan for commercial use and a shared lock between servers.

## Attribution

Weather data by [Open-Meteo.com](https://open-meteo.com/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
