import type { Pool } from 'pg';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ForecastService } from '../src/forecast/service.ts';
import { UpstreamError } from '../src/openmeteo/client.ts';
import { PlaceService } from '../src/places/service.ts';
import { RankingService } from '../src/ranking.ts';
import type { Activity } from '../src/scoring/types.ts';
import { ForecastStore } from '../src/storage/forecasts.ts';
import { PlaceStore } from '../src/storage/places.ts';
import { openTestDatabase } from './database.ts';
import { DENVER, FakeOpenMeteo, LISBON } from './fake-open-meteo.ts';

let pool: Pool;
let fake: FakeOpenMeteo;
let ranking: RankingService;
let now: Date;

const at = (time: string) => (now = new Date(time));
const activity = async (placeId: number, name: Activity) =>
  (await ranking.rank(placeId)).activities.find((entry) => entry.activity === name)!;

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  pool = await openTestDatabase();
  fake = new FakeOpenMeteo();
  await fake.start();
  const client = fake.client();
  const clock = () => now;
  ranking = new RankingService(
    new PlaceService(client, new PlaceStore(pool)),
    new ForecastService(client, new ForecastStore(pool), clock),
    clock,
  );
  at('2026-12-15T10:00:00Z');
});
afterEach(async () => {
  vi.restoreAllMocks();
  await fake.stop();
  await pool.end();
});

test('uses stored weather while it is fresh', async () => {
  await ranking.rank(LISBON.id);
  const calls = fake.calls.length;
  at('2026-12-15T15:59:59Z');
  expect(await ranking.rank(LISBON.id)).toMatchObject({
    isStale: false,
    fetchedAt: new Date('2026-12-15T10:00:00Z'),
  });
  expect(fake.calls).toHaveLength(calls);
});

test('refreshes each source once when it is six hours old', async () => {
  await ranking.rank(LISBON.id);
  at('2026-12-15T16:00:00Z');
  expect(await ranking.rank(LISBON.id)).toMatchObject({ isStale: false, fetchedAt: now });
  expect(fake.count('/v1/forecast')).toBe(4); // town and ski ground, twice
  expect(fake.count('/v1/marine')).toBe(2);
});

test('shares one fetch between simultaneous requests', async () => {
  await Promise.all(Array.from({ length: 10 }, () => ranking.rank(LISBON.id)));
  expect(fake.count('/v1/get')).toBe(1);
  expect(fake.count('/v1/forecast')).toBe(2);
  expect(fake.count('/v1/marine')).toBe(1);
});

test('serves stale weather with a flag during an outage, up to 24 hours', async () => {
  await ranking.rank(LISBON.id);
  fake.failAll(503);
  at('2026-12-15T20:00:00Z');
  expect(await ranking.rank(LISBON.id)).toMatchObject({
    isStale: true,
    fetchedAt: new Date('2026-12-15T10:00:00Z'),
  });
  at('2026-12-16T10:00:01Z');
  await expect(ranking.rank(LISBON.id)).rejects.toThrow(UpstreamError);
});

test('recovers as soon as Open-Meteo is back', async () => {
  fake.failures.set('/v1/forecast', 500);
  await expect(ranking.rank(LISBON.id)).rejects.toThrow(UpstreamError);
  fake.failures.clear();
  expect((await ranking.rank(LISBON.id)).isStale).toBe(false);
});

test('still covers seven days from stale weather after local midnight', async () => {
  await ranking.rank(LISBON.id);
  fake.failAll(503);
  at('2026-12-16T08:00:00Z');
  const { days, score } = await activity(LISBON.id, 'OUTDOOR_SIGHTSEEING');
  expect(days.map(({ date }) => date)).toEqual([
    '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22',
  ]);
  expect(score).not.toBeNull();
});

test('starts the week on the local date, not the UTC date', async () => {
  at('2026-12-16T03:00:00Z'); // still the evening of the 15th in Denver
  const { days } = await activity(DENVER.id, 'OUTDOOR_SIGHTSEEING');
  expect(days[0]?.date).toBe('2026-12-15');
  expect(days).toHaveLength(7);
});

test('marks surfing as impossible inland', async () => {
  const { activities } = await ranking.rank(DENVER.id);
  expect(activities.at(-1)).toMatchObject({
    activity: 'SURFING',
    score: null,
    unavailableReason: 'NO_MARINE_DATA',
  });
});

test('marks skiing as impossible on flat ground and skips its forecast', async () => {
  fake.elevations = [0, 40];
  expect(await activity(LISBON.id, 'SKIING')).toMatchObject({ unavailableReason: 'NOT_ENOUGH_RELIEF' });
  expect(fake.count('/v1/forecast')).toBe(1);
});

test.each([
  ['/v1/marine', 'SURFING'],
  ['/v1/elevation', 'SKIING'],
] as const)('loses only one activity when %s fails', async (path, name) => {
  fake.failures.set(path, 500);
  const { activities } = await ranking.rank(LISBON.id);
  expect(activities.filter(({ score }) => score === null)).toMatchObject([
    { activity: name, unavailableReason: 'DATA_UNAVAILABLE' },
  ]);
});
