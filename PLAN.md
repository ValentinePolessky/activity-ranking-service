# Implementation plan

**Status:** all ten commits are done.

Ten commits. Each leaves the project working with its tests passing, and can be reviewed alone. The reasons behind the rules are in [DECISIONS.md](DECISIONS.md); "Q5" below means question 5 there.

Order: scoring first, because it holds most of the judgement and needs no database or network. Then storage, then the Open-Meteo client, then the refresh logic that joins them, then the API.

## Stack

| Need | Choice | Why |
|---|---|---|
| Language | TypeScript, strict mode | Nullable weather values are common here, and the compiler catches missed nulls |
| GraphQL | GraphQL Yoga, schema-first | Small setup; the schema file reads as the contract |
| Database | PostgreSQL through `pg`, plain SQL migrations | Three tables do not justify an ORM |
| Tests | Vitest, with a fake Open-Meteo HTTP server | Tests the real client without using quota |

## Structure

```
src/
  scoring/     pure functions: weather in, scores and reasons out
  openmeteo/   HTTP client and response mapping
  storage/     migrations and queries
  places/      search, lookup by ID, terrain
  forecast/    freshness rules, shared fetches, stale fallback
  graphql/     schema and resolvers
test/          fake Open-Meteo and integration tests
```

`scoring/` imports nothing from the other folders, so rules can change without touching storage or the API.

## Commits

### 1. `docs: add requirements, plan and readme`
- DECISIONS.md, PLAN.md and README.md.
- **Done when:** the README links to both files.

### 2. `chore: set up typescript project and docker compose`
- Package scripts, strict TypeScript, Vitest, Dockerfile, and Compose with the API and PostgreSQL.
- **Done when:** `docker compose up` starts both, and one placeholder test passes.

### 3. `feat(scoring): score skiing and surfing days`
- A shared interpolation helper; skiing and surfing rules with reason codes; all thresholds in one file.
- **Tests:** both ends of every threshold; null inputs; 1-2 m waves score full marks on height; over 4 m scores 0; 2.5 m and up carries `EXPERIENCED_SURFERS_ONLY`.
- **Decisions:** Q4, Q5, section 3 thresholds.

### 4. `feat(scoring): score sightseeing and rank the week`
- Outdoor and indoor rules, best-3-days average, ranking with unavailable activities last, and a fixed tie order.
- **Tests:** indoor stays within 45-70 unless travel is unsafe; fewer than 3 scored days gives null; ties are repeatable.
- **Decisions:** Q1, Q2, Q6, Q10.

### 5. `feat(storage): add schema and queries for places and weather`
- Tables `place`, `forecast_fetch` and `daily_weather`; each source replaced in one transaction.
- **Tests (real PostgreSQL):** replacing leaves no old rows; a failed write keeps the previous forecast; nulls survive a round trip.

### 6. `feat(openmeteo): add client for places, terrain, forecast and sea`
- Four calls, a 5-second timeout, response checks, and one error type for outages and rate limits. Requests 8 days and at most 10 variables per call.
- **Tests (fake server):** inland null waves map to nulls; 429, 500, timeout and malformed responses all give the same error type.
- **Decisions:** Q14, fetch 8 days.

### 7. `feat(places): resolve places and their ski ground`
- Live search. On first use of an ID: look it up, sample 50 terrain points within 25 km, and save the 90th percentile and the lowest height.
- If terrain fails, save the place without it, return skiing as `DATA_UNAVAILABLE`, and try again on the next request.
- **Tests:** terrain is fetched once per place; flat terrain gives `NOT_ENOUGH_RELIEF`; unknown IDs give a clear error.
- **Check (done):** 25 points moved Chamonix by about 420 m from the Q8 figure, over our 200 m limit, so the sample is 50 points.
- **Decisions:** Q7, Q8, Q9, Q11, terrain kept once.

### 8. `feat(forecast): refresh stale weather on request`
- Under 6 hours old: use it. Older: fetch and save. If the fetch fails: use data up to 24 hours old and mark it stale. Simultaneous requests for one place share one fetch.
- Each source stands alone. Losing sea or ski ground data affects one activity; losing town data is an error, because both kinds of sightseeing need it.
- The clock is passed in, so tests control time.
- **Tests:** fresh data makes no call; stale data makes one; ten simultaneous requests share one fetch; an outage at 10 hours serves flagged data; an outage past 24 hours fails; the week is complete after local midnight.
- **Decisions:** Q3, Q12, Q13.

### 9. `feat(graphql): expose place search and activity ranking`
- The schema from DECISIONS.md, resolvers, and the error codes `PLACE_NOT_FOUND` and `UPSTREAM_UNAVAILABLE`.
- **Tests:** one full path from search to ranking; Denver shows surfing as not applicable and last; both error codes.
- **Decisions:** Q1, Q4, Q6, Q11.

### 10. `docs: complete readme after real-world check`
- Run Chamonix, Lisbon, Denver and Amsterdam against the real Open-Meteo and record the results.
- Replace the README's status note with setup steps, example queries and known limits.
- **Done when:** someone can go from clone to a first ranking using only the README.

## Risks

| Risk | Handling |
|---|---|
| Surf scores judge open-sea height, while surfers quote the breaking wave face | Accepted and documented. Check in commit 10; thresholds sit in one file. |
| Indoor sightseeing wins too often with its base of 60 | **Happened in commit 10:** it won in 4 of 5 places. Fixed afterwards by lowering the base to 45, which leaves it first in 2 of 5. |
| Terrain sampling uses up the free quota during development | Tests use the fake server; only commits 7 and 10 call the real API |
| During an outage, each request waits for the timeout before using stale data | Accepted at this scale; a pause between retries is the next step |
