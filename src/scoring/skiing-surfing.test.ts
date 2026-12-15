import { describe, expect, test } from 'vitest';
import { weatherDay } from '../../test/weather.ts';
import { scoreSkiing, scoreSurfing } from './days.ts';
import type { WeatherDay } from './types.ts';

const ski = (changes: Partial<WeatherDay>) => scoreSkiing(weatherDay(changes));
const surf = (changes: Partial<WeatherDay>) => scoreSurfing(weatherDay(changes), weatherDay(changes));

describe('skiing', () => {
  test.each([
    [{}, 100],
    [{ snowDepthM: 0.1 }, 0],
    [{ snowDepthM: 0.3 }, 40],
    [{ snowDepthM: 0.6 }, 100],
    [{ windGustMaxKmh: 40 }, 100],
    [{ windGustMaxKmh: 60 }, 50],
    [{ windGustMaxKmh: 80 }, 0],
    [{ temperatureMaxC: 2 }, 100],
    [{ temperatureMaxC: 30 }, 40],
  ])('%o scores %i', (changes, score) => {
    expect(ski(changes).score).toBe(score);
  });

  test('names what is wrong', () => {
    expect(ski({ snowDepthM: 0.2, windGustMaxKmh: 70 }).reasons).toEqual(['LITTLE_SNOW', 'STRONG_WIND']);
    expect(ski({}).reasons).toEqual(['GOOD_CONDITIONS']);
  });

  test('has no score when a value is missing', () => {
    expect(ski({ snowDepthM: null })).toMatchObject({ score: null, reasons: [] });
  });
});

describe('surfing', () => {
  test.each([
    [{ waveHeightMaxM: 0.3 }, 0],
    [{ waveHeightMaxM: 1 }, 100],
    [{ waveHeightMaxM: 2 }, 100],
    [{ waveHeightMaxM: 3 }, 50],
    [{ waveHeightMaxM: 4 }, 0],
    [{ waveHeightMaxM: 7.8 }, 0],
    [{ wavePeriodMaxS: 10 }, 100],
    [{ wavePeriodMaxS: 4 }, 30],
    [{ windGustMaxKmh: 25 }, 100],
    [{ windGustMaxKmh: 60 }, 20],
  ])('%o scores %i', (changes, score) => {
    expect(surf(changes).score).toBe(score);
  });

  test('flags waves of 2.5 m and up for experienced surfers, even on a good score', () => {
    expect(surf({ waveHeightMaxM: 2.4 }).reasons).toEqual(['GOOD_CONDITIONS']);
    expect(surf({ waveHeightMaxM: 2.5 })).toMatchObject({
      score: 75,
      reasons: ['EXPERIENCED_SURFERS_ONLY'],
    });
  });

  test('tells small waves from big ones', () => {
    expect(surf({ waveHeightMaxM: 0.5 }).reasons).toEqual(['WAVES_TOO_SMALL']);
    expect(surf({ waveHeightMaxM: 5 }).reasons).toEqual(['WAVES_TOO_BIG', 'EXPERIENCED_SURFERS_ONLY']);
  });

  test('has no score without waves', () => {
    expect(surf({ waveHeightMaxM: null }).score).toBeNull();
  });
});
