import { readCurve } from './curve.ts';
import {
  EXPERIENCED_WAVE_HEIGHT_M,
  INDOOR,
  OUTDOOR,
  SKIING,
  SURFING,
  THUNDERSTORM_CODES,
  WEAK_FACTOR,
} from './thresholds.ts';
import type { Conditions, DayScore, ReasonCode, WeatherDay } from './types.ts';

interface Factor {
  value: number;
  /** Named as a reason when the factor is weak. */
  reason: ReasonCode;
}

/** Factors multiply, so one terrible factor cannot be averaged away by good ones. */
function combine(
  date: string,
  conditions: Conditions,
  factors: Factor[],
  notices: ReasonCode[] = [],
): DayScore {
  const score = Math.round(100 * factors.reduce((product, factor) => product * factor.value, 1));
  const weak = factors.filter((factor) => factor.value < WEAK_FACTOR).map((factor) => factor.reason);
  const reasons = [...weak, ...notices];
  return { date, conditions, score, reasons: reasons.length > 0 ? reasons : ['GOOD_CONDITIONS'] };
}

function unscored(date: string, conditions: Conditions): DayScore {
  return { date, conditions, score: null, reasons: [] };
}

/** `day` is the forecast at the ski ground, not in the town. */
export function scoreSkiing(day: WeatherDay): DayScore {
  const { date, snowDepthM, snowfallCm, temperatureMaxC, windGustMaxKmh } = day;
  const conditions = { snowDepthM, snowfallCm, temperatureMaxC, windGustMaxKmh };
  if (snowDepthM === null || temperatureMaxC === null || windGustMaxKmh === null) {
    return unscored(date, conditions);
  }
  return combine(date, conditions, [
    { value: readCurve(SKIING.snowDepthM, snowDepthM), reason: 'LITTLE_SNOW' },
    { value: readCurve(SKIING.gustKmh, windGustMaxKmh), reason: 'STRONG_WIND' },
    { value: readCurve(SKIING.temperatureMaxC, temperatureMaxC), reason: 'TOO_WARM' },
  ]);
}

/** Waves come from the sea forecast and wind from the town forecast. */
export function scoreSurfing(sea: WeatherDay, town: WeatherDay): DayScore {
  const { date, waveHeightMaxM, wavePeriodMaxS } = sea;
  const { windGustMaxKmh } = town;
  const conditions = { waveHeightMaxM, wavePeriodMaxS, windGustMaxKmh };
  if (waveHeightMaxM === null || wavePeriodMaxS === null || windGustMaxKmh === null) {
    return unscored(date, conditions);
  }
  return combine(
    date,
    conditions,
    [
      {
        value: readCurve(SURFING.waveHeightM, waveHeightMaxM),
        reason: waveHeightMaxM < 1 ? 'WAVES_TOO_SMALL' : 'WAVES_TOO_BIG',
      },
      { value: readCurve(SURFING.wavePeriodS, wavePeriodMaxS), reason: 'SHORT_WAVE_PERIOD' },
      { value: readCurve(SURFING.gustKmh, windGustMaxKmh), reason: 'STRONG_WIND' },
    ],
    waveHeightMaxM >= EXPERIENCED_WAVE_HEIGHT_M ? ['EXPERIENCED_SURFERS_ONLY'] : [],
  );
}

function isThunderstorm(weatherCode: number): boolean {
  return THUNDERSTORM_CODES.includes(weatherCode);
}

export function scoreOutdoor(town: WeatherDay): DayScore {
  const { date, weatherCode, apparentTemperatureMaxC, precipitationMm, windGustMaxKmh } = town;
  const { sunshineSeconds, daylightSeconds } = town;
  const conditions = {
    weatherCode,
    apparentTemperatureMaxC,
    precipitationMm,
    windGustMaxKmh,
    sunshineSeconds,
    daylightSeconds,
  };
  if (
    weatherCode === null ||
    apparentTemperatureMaxC === null ||
    precipitationMm === null ||
    windGustMaxKmh === null ||
    sunshineSeconds === null ||
    daylightSeconds === null
  ) {
    return unscored(date, conditions);
  }
  // Polar night has no daylight at all, which counts as no sun.
  const sunshineShare = daylightSeconds > 0 ? sunshineSeconds / daylightSeconds : 0;
  return combine(date, conditions, [
    { value: isThunderstorm(weatherCode) ? 0 : 1, reason: 'THUNDERSTORM' },
    {
      value: readCurve(OUTDOOR.apparentTemperatureC, apparentTemperatureMaxC),
      reason: apparentTemperatureMaxC < 20 ? 'TOO_COLD' : 'TOO_HOT',
    },
    { value: readCurve(OUTDOOR.precipitationMm, precipitationMm), reason: 'RAIN' },
    { value: readCurve(OUTDOOR.gustKmh, windGustMaxKmh), reason: 'STRONG_WIND' },
    { value: readCurve(OUTDOOR.sunshineShare, sunshineShare), reason: 'OVERCAST' },
  ]);
}

/** Indoor plans are always fair, better when it is poor outside, and bad only when travel is unsafe. */
export function scoreIndoor(town: WeatherDay, outdoor: DayScore): DayScore {
  const { date, weatherCode, snowfallCm, windGustMaxKmh } = town;
  const conditions = { weatherCode, snowfallCm, windGustMaxKmh };
  if (
    outdoor.score === null ||
    weatherCode === null ||
    snowfallCm === null ||
    windGustMaxKmh === null
  ) {
    return unscored(date, conditions);
  }
  const score = Math.round(INDOOR.base + INDOOR.badWeatherBoost * (1 - outdoor.score / 100));
  const unsafe =
    isThunderstorm(weatherCode) ||
    windGustMaxKmh > INDOOR.unsafeGustKmh ||
    snowfallCm >= INDOOR.unsafeSnowfallCm;
  if (unsafe) {
    return { date, conditions, score: Math.min(score, INDOOR.unsafeCap), reasons: ['UNSAFE_TRAVEL'] };
  }
  const poorOutside = outdoor.score < INDOOR.poorOutdoorScore;
  return { date, conditions, score, reasons: [poorOutside ? 'POOR_OUTDOOR_WEATHER' : 'GOOD_CONDITIONS'] };
}
