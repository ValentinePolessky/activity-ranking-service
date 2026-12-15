import type { Point } from '../openmeteo/client.ts';
import type { Terrain } from '../storage/places.ts';

export const SAMPLE_RADIUS_KM = 25;
/** 25 points put Chamonix 400 m too high; 50 is close to a 60-point reference. */
export const SAMPLE_POINTS = 50;
/** High ground, but not the summit. */
const SKI_GROUND_PERCENTILE = 0.9;
/** Below this difference in height, a place is too flat for skiing. */
export const MIN_RELIEF_M = 300;

const KM_PER_DEGREE = 111.2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Points spread evenly over a circle, in a sunflower pattern. The same centre gives the same points. */
export function samplePoints(centre: Point, count = SAMPLE_POINTS): Point[] {
  const kmPerDegreeLongitude = KM_PER_DEGREE * Math.cos((centre.latitude * Math.PI) / 180);
  return Array.from({ length: count }, (_, index) => {
    const distance = SAMPLE_RADIUS_KM * Math.sqrt((index + 0.5) / count);
    const angle = index * GOLDEN_ANGLE;
    const longitude = centre.longitude + (distance * Math.cos(angle)) / kmPerDegreeLongitude;
    return {
      latitude: centre.latitude + (distance * Math.sin(angle)) / KM_PER_DEGREE,
      longitude: ((longitude + 540) % 360) - 180,
    };
  });
}

export function describeTerrain(elevations: number[]): Terrain {
  const sorted = elevations.toSorted((a, b) => a - b);
  return {
    skiGroundElevationM: sorted[Math.floor(sorted.length * SKI_GROUND_PERCENTILE)]!,
    lowestElevationM: sorted[0]!,
  };
}

export function hasSkiRelief(terrain: Terrain): boolean {
  return terrain.skiGroundElevationM - terrain.lowestElevationM >= MIN_RELIEF_M;
}
