import type { Pool } from 'pg';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import { openTestDatabase } from './database.ts';
import { DENVER, FakeOpenMeteo } from './fake-open-meteo.ts';

let pool: Pool;
let fake: FakeOpenMeteo;
let app: ReturnType<typeof createApp>;

async function query(source: string, variables: Record<string, unknown> = {}) {
  const response = await app.fetch('http://test/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: source, variables }),
  });
  return response.json();
}

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  pool = await openTestDatabase();
  fake = new FakeOpenMeteo();
  await fake.start();
  app = createApp(pool, fake.client(), () => new Date('2026-12-15T10:00:00Z'));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await fake.stop();
  await pool.end();
});

test('goes from a name to a ranking', async () => {
  const search = await query('{ searchPlaces(name: "Lisbon") { id name region country } }');
  expect(search.data.searchPlaces).toEqual([
    { id: '2267057', name: 'Lisbon', region: 'Lisbon District', country: 'Portugal' },
  ]);

  const { data, errors } = await query(
    `query ($id: ID!) {
      activityRanking(placeId: $id) {
        place { name timezone }
        fetchedAt isStale attribution
        activities {
          activity score unavailableReason
          days { date score reasons conditions { waveHeightMaxM snowDepthM } }
        }
      }
    }`,
    { id: search.data.searchPlaces[0].id },
  );
  expect(errors).toBeUndefined();
  expect(data.activityRanking).toMatchObject({
    place: { name: 'Lisbon', timezone: 'Europe/Lisbon' },
    fetchedAt: '2026-12-15T10:00:00.000Z',
    isStale: false,
    attribution: expect.stringContaining('Open-Meteo'),
  });
  expect(data.activityRanking.activities.map((entry: { activity: string }) => entry.activity)).toEqual([
    'OUTDOOR_SIGHTSEEING',
    'SURFING',
    'SKIING',
    'INDOOR_SIGHTSEEING',
  ]);
  expect(data.activityRanking.activities[1].days).toHaveLength(7);
  expect(data.activityRanking.activities[1].days[0]).toEqual({
    date: '2026-12-15',
    score: 100,
    reasons: ['GOOD_CONDITIONS'],
    conditions: { waveHeightMaxM: 1.5, snowDepthM: null },
  });
});

test('shows surfing in Denver as not applicable, last', async () => {
  const { data } = await query(
    `{ activityRanking(placeId: "${DENVER.id}") { activities { activity score unavailableReason days { date } } } }`,
  );
  expect(data.activityRanking.activities.at(-1)).toEqual({
    activity: 'SURFING',
    score: null,
    unavailableReason: 'NO_MARINE_DATA',
    days: [],
  });
});

test.each(['1', 'abc', '-5', '99999999999'])('answers PLACE_NOT_FOUND for the ID %s', async (id) => {
  const { errors } = await query(`{ activityRanking(placeId: "${id}") { isStale } }`);
  expect(errors[0].extensions.code).toBe('PLACE_NOT_FOUND');
});

test('answers UPSTREAM_UNAVAILABLE during an outage', async () => {
  fake.failAll(503);
  const { errors } = await query(`{ activityRanking(placeId: "${DENVER.id}") { isStale } }`);
  expect(errors[0].extensions.code).toBe('UPSTREAM_UNAVAILABLE');
});
