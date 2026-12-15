import type { Pool } from 'pg';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { migrate } from '../src/storage/migrate.ts';
import { ForecastStore } from '../src/storage/forecasts.ts';
import { PlaceStore, type StoredPlace } from '../src/storage/places.ts';
import { openTestDatabase } from './database.ts';
import { weatherDay } from './weather.ts';

const LISBON: StoredPlace = {
  id: 1,
  name: 'Lisbon',
  region: null,
  country: 'Portugal',
  latitude: 38.72,
  longitude: -9.13,
  timezone: 'Europe/Lisbon',
  terrain: null,
};
const fetchedAt = new Date('2026-12-15T10:00:00Z');

let pool: Pool;
let places: PlaceStore;
let forecasts: ForecastStore;

beforeEach(async () => {
  pool = await openTestDatabase();
  places = new PlaceStore(pool);
  forecasts = new ForecastStore(pool);
  await places.save(LISBON);
});
afterEach(() => pool.end());

test('keeps a place and adds its terrain later', async () => {
  expect(await places.find(1)).toEqual(LISBON);
  const terrain = { skiGroundElevationM: 300, lowestElevationM: 2 };
  await places.save({ ...LISBON, terrain });
  expect(await places.find(1)).toEqual({ ...LISBON, terrain });
  expect(await places.find(2)).toBeNull();
});

test('returns weather as it was saved, including nulls', async () => {
  const days = [weatherDay({ waveHeightMaxM: null }), weatherDay({ date: '2026-12-16', snowDepthM: 0.25 })];
  await forecasts.replace(1, 'TOWN', { fetchedAt, days });
  expect(await forecasts.load(1)).toEqual(new Map([['TOWN', { fetchedAt, days }]]));
});

test('replaces one source without leaving old days or touching the others', async () => {
  const old = { fetchedAt, days: [weatherDay({ date: '2026-12-14' })] };
  await forecasts.replace(1, 'TOWN', old);
  await forecasts.replace(1, 'SEA', old);
  const fresh = { fetchedAt: new Date('2026-12-15T16:00:00Z'), days: [weatherDay()] };
  await forecasts.replace(1, 'TOWN', fresh);
  expect(await forecasts.load(1)).toEqual(new Map([['TOWN', fresh], ['SEA', old]]));
});

test('keeps the previous forecast when a write fails', async () => {
  const good = { fetchedAt, days: [weatherDay()] };
  await forecasts.replace(1, 'TOWN', good);
  const broken = { fetchedAt: new Date(), days: [weatherDay(), weatherDay({ date: 'not a date' })] };
  await expect(forecasts.replace(1, 'TOWN', broken)).rejects.toThrow();
  expect(await forecasts.load(1)).toEqual(new Map([['TOWN', good]]));
});

test('can run migrations again safely', async () => {
  await migrate(pool);
  expect(await places.find(1)).toEqual(LISBON);
});
