import { afterEach, beforeEach, expect, test } from 'vitest';
import { UpstreamError } from '../src/openmeteo/client.ts';
import type { Place } from '../src/storage/places.ts';
import { DENVER, FakeOpenMeteo, LISBON } from './fake-open-meteo.ts';

const toPlace = ({ admin1, ...place }: typeof LISBON): Place => ({ ...place, region: admin1 });

let fake: FakeOpenMeteo;
beforeEach(async () => {
  fake = new FakeOpenMeteo();
  await fake.start();
});
afterEach(() => fake.stop());

test('finds places by name and by ID', async () => {
  const client = fake.client();
  expect(await client.searchPlaces('Lisbon')).toEqual([toPlace(LISBON)]);
  expect(await client.searchPlaces('Nowhere')).toEqual([]);
  expect(await client.getPlace(LISBON.id)).toEqual(toPlace(LISBON));
  expect(await client.getPlace(1)).toBeNull();
});

test('asks for eight local days and maps them', async () => {
  const days = await fake.client().townForecast(toPlace(LISBON));
  expect(days).toHaveLength(8);
  expect(days[0]).toMatchObject({ date: '2026-12-15', apparentTemperatureMaxC: 18, waveHeightMaxM: null });
  expect(fake.calls[0]?.query.get('timezone')).toBe('Europe/Lisbon');
});

test('asks for the ski forecast at the given height', async () => {
  const days = await fake.client().skiForecast(toPlace(DENVER), 2300);
  expect(days[0]).toMatchObject({ snowDepthM: 0.5, temperatureMaxC: -2 });
  expect(fake.calls[0]?.query.get('elevation')).toBe('2300');
});

test('keeps inland waves as nulls', async () => {
  const days = await fake.client().seaForecast(toPlace(DENVER));
  expect(days.every((day) => day.waveHeightMaxM === null)).toBe(true);
});

test.each([429, 500, 'hang', 'malformed'] as const)('reports %s as an upstream error', async (failure) => {
  fake.failAll(failure);
  const client = fake.client(100);
  await expect(client.seaForecast(toPlace(LISBON))).rejects.toThrow(UpstreamError);
  await expect(client.getPlace(LISBON.id)).rejects.toThrow(UpstreamError);
  await expect(client.elevations([LISBON])).rejects.toThrow(UpstreamError);
});

test('reports an unreachable server as an upstream error', async () => {
  const client = fake.client();
  await fake.stop();
  await expect(client.searchPlaces('Lisbon')).rejects.toThrow(UpstreamError);
  await fake.start();
});
