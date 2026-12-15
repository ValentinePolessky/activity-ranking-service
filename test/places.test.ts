import type { Pool } from 'pg';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { UpstreamError } from '../src/openmeteo/client.ts';
import { PlaceNotFoundError, PlaceService } from '../src/places/service.ts';
import { PlaceStore } from '../src/storage/places.ts';
import { openTestDatabase } from './database.ts';
import { FakeOpenMeteo, LISBON } from './fake-open-meteo.ts';

let pool: Pool;
let fake: FakeOpenMeteo;
let places: PlaceService;

beforeEach(async () => {
  pool = await openTestDatabase();
  fake = new FakeOpenMeteo();
  await fake.start();
  places = new PlaceService(fake.client(), new PlaceStore(pool));
});
afterEach(async () => {
  await fake.stop();
  await pool.end();
});

test('looks up a place and its terrain only once', async () => {
  const first = await places.resolve(LISBON.id);
  expect(first).toMatchObject({ name: 'Lisbon', terrain: { skiGroundElevationM: 1500, lowestElevationM: 100 } });
  fake.failAll(500);
  expect(await places.resolve(LISBON.id)).toEqual(first);
  expect(fake.count('/v1/get')).toBe(1);
  expect(fake.count('/v1/elevation')).toBe(1);
});

test('keeps the place when terrain fails, and tries terrain again next time', async () => {
  fake.failures.set('/v1/elevation', 429);
  expect((await places.resolve(LISBON.id)).terrain).toBeNull();
  fake.failures.clear();
  expect((await places.resolve(LISBON.id)).terrain).not.toBeNull();
  expect(fake.count('/v1/get')).toBe(1);
});

test('tells an unknown place from an outage', async () => {
  await expect(places.resolve(1)).rejects.toThrow(PlaceNotFoundError);
  fake.failAll(503);
  await expect(places.resolve(LISBON.id)).rejects.toThrow(UpstreamError);
});
