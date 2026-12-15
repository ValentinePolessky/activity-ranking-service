import { describe, expect, test } from 'vitest';
import { weatherDay } from '../../test/weather.ts';
import { scoreIndoor, scoreOutdoor } from './days.ts';
import type { WeatherDay } from './types.ts';
import { rankWeek, weeklyScore } from './week.ts';

const outdoor = (changes: Partial<WeatherDay>) => scoreOutdoor(weatherDay(changes));
const indoor = (changes: Partial<WeatherDay>) =>
  scoreIndoor(weatherDay(changes), scoreOutdoor(weatherDay(changes)));

describe('outdoor sightseeing', () => {
  test.each([
    [{}, 100],
    [{ apparentTemperatureMaxC: -10 }, 0],
    [{ apparentTemperatureMaxC: 0 }, 40],
    [{ apparentTemperatureMaxC: 15 }, 100],
    [{ apparentTemperatureMaxC: 25 }, 100],
    [{ apparentTemperatureMaxC: 38 }, 0],
    [{ precipitationMm: 15 }, 20],
    [{ windGustMaxKmh: 30 }, 100],
    [{ windGustMaxKmh: 80 }, 0],
    [{ weatherCode: 95 }, 0],
    [{ sunshineSeconds: 0 }, 60],
    [{ sunshineSeconds: 0, daylightSeconds: 0 }, 60],
  ])('%o scores %i', (changes, score) => {
    expect(outdoor(changes).score).toBe(score);
  });

  test('names what is wrong', () => {
    expect(outdoor({ apparentTemperatureMaxC: 35, precipitationMm: 15 }).reasons).toEqual(['TOO_HOT', 'RAIN']);
    expect(outdoor({ apparentTemperatureMaxC: 2 }).reasons).toEqual(['TOO_COLD']);
  });
});

describe('indoor sightseeing', () => {
  test.each([
    [{}, 45, 'GOOD_CONDITIONS'],
    [{ precipitationMm: 15 }, 65, 'POOR_OUTDOOR_WEATHER'],
    [{ windGustMaxKmh: 85 }, 70, 'POOR_OUTDOOR_WEATHER'],
    [{ windGustMaxKmh: 91 }, 20, 'UNSAFE_TRAVEL'],
    [{ snowfallCm: 20 }, 20, 'UNSAFE_TRAVEL'],
    [{ weatherCode: 99 }, 20, 'UNSAFE_TRAVEL'],
  ])('%o scores %i', (changes, score, reason) => {
    expect(indoor(changes)).toMatchObject({ score, reasons: [reason] });
  });

  test('has no score when the outdoor score is unknown', () => {
    expect(indoor({ precipitationMm: null }).score).toBeNull();
  });
});

describe('weekly score', () => {
  test('is the average of the best three days', () => {
    expect(weeklyScore([10, 95, 10, 10, 10, 10, 10])).toBe(38);
    expect(weeklyScore([0, 90, 60, null, 30, 0, 0])).toBe(60);
  });

  test('needs three scored days', () => {
    expect(weeklyScore([90, 80, null, null])).toBeNull();
  });
});

describe('ranking', () => {
  const dates = ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];
  const week = (changes: Partial<WeatherDay> = {}) => dates.map((date) => weatherDay({ date, ...changes }));

  test('puts the best first and activities without a score last', () => {
    const ranking = rankWeek({
      town: week({ precipitationMm: 15 }),
      skiGround: { days: week() },
      sea: { unavailable: 'NO_MARINE_DATA' },
    });
    expect(ranking.map(({ activity, score }) => [activity, score])).toEqual([
      ['SKIING', 100],
      ['INDOOR_SIGHTSEEING', 65],
      ['OUTDOOR_SIGHTSEEING', 20],
      ['SURFING', null],
    ]);
    expect(ranking[3]).toMatchObject({ unavailableReason: 'NO_MARINE_DATA', days: [] });
  });

  test('settles ties the same way every time', () => {
    const ranking = rankWeek({ town: week(), skiGround: { days: week() }, sea: { days: week() } });
    expect(ranking.map(({ activity }) => activity)).toEqual([
      'OUTDOOR_SIGHTSEEING',
      'SKIING',
      'SURFING',
      'INDOOR_SIGHTSEEING',
    ]);
  });

  test('keeps a day without sea data in place, unscored', () => {
    const ranking = rankWeek({
      town: week(),
      skiGround: { days: week() },
      sea: { days: week().slice(1) },
    });
    const surfing = ranking.find(({ activity }) => activity === 'SURFING');
    expect(surfing?.score).toBe(100);
    expect(surfing?.days.map(({ score }) => score)).toEqual([null, 100, 100, 100]);
  });
});
