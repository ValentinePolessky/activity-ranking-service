import { expect, test } from 'vitest';
import { describeTerrain, hasSkiRelief, SAMPLE_POINTS, SAMPLE_RADIUS_KM, samplePoints } from './terrain.ts';

const kmBetween = (a: { latitude: number; longitude: number }, b: typeof a) => {
  const north = (a.latitude - b.latitude) * 111.2;
  const east = (a.longitude - b.longitude) * 111.2 * Math.cos((b.latitude * Math.PI) / 180);
  return Math.hypot(north, east);
};

test('samples points inside the radius, reaching close to its edge', () => {
  const centre = { latitude: 45.92, longitude: 6.87 };
  const distances = samplePoints(centre).map((point) => kmBetween(point, centre));
  expect(distances).toHaveLength(SAMPLE_POINTS);
  expect(Math.max(...distances)).toBeLessThanOrEqual(SAMPLE_RADIUS_KM);
  expect(Math.max(...distances)).toBeGreaterThan(SAMPLE_RADIUS_KM * 0.95);
});

test('keeps longitudes valid next to the date line', () => {
  const points = samplePoints({ latitude: -16.8, longitude: 179.98 });
  expect(points.every(({ longitude }) => longitude >= -180 && longitude < 180)).toBe(true);
});

test('takes high ground instead of the summit', () => {
  const elevations = [4800, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
  expect(describeTerrain(elevations)).toEqual({ skiGroundElevationM: 1000, lowestElevationM: 100 });
});

test('needs 300 m of relief for skiing', () => {
  expect(hasSkiRelief({ skiGroundElevationM: 400, lowestElevationM: 100 })).toBe(true);
  expect(hasSkiRelief({ skiGroundElevationM: 399, lowestElevationM: 100 })).toBe(false);
});
