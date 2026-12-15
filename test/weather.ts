import type { WeatherDay } from '../src/scoring/types.ts';

/** A day that is good for everything, so a test changes only the value it is about. */
export function weatherDay(changes: Partial<WeatherDay> = {}): WeatherDay {
  return {
    date: '2026-12-15',
    weatherCode: 1,
    temperatureMaxC: 0,
    apparentTemperatureMaxC: 20,
    precipitationMm: 0,
    snowfallCm: 0,
    snowDepthM: 1,
    windGustMaxKmh: 10,
    sunshineSeconds: 30_000,
    daylightSeconds: 36_000,
    waveHeightMaxM: 1.5,
    wavePeriodMaxS: 12,
    ...changes,
  };
}
