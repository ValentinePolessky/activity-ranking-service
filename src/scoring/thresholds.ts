import type { Curve } from './curve.ts';

/**
 * Every scoring judgement lives here. The evidence is in DECISIONS.md, section 3.
 * A curve is a list of [value, factor] points with straight lines between them.
 */
export const SKIING = {
  snowDepthM: [[0.1, 0], [0.6, 1]],
  gustKmh: [[40, 1], [80, 0]],
  temperatureMaxC: [[2, 1], [12, 0.4]],
} satisfies Record<string, Curve>;

export const SURFING = {
  waveHeightM: [[0.3, 0], [1, 1], [2, 1], [4, 0]],
  wavePeriodS: [[4, 0.3], [10, 1]],
  gustKmh: [[25, 1], [60, 0.2]],
} satisfies Record<string, Curve>;

export const OUTDOOR = {
  apparentTemperatureC: [[-10, 0], [15, 1], [25, 1], [38, 0]],
  precipitationMm: [[1, 1], [15, 0.2]],
  sunshineShare: [[0, 0.6], [0.6, 1]],
  gustKmh: [[30, 1], [80, 0]],
} satisfies Record<string, Curve>;

/** Above this, waves are flagged even when the score is still good. */
export const EXPERIENCED_WAVE_HEIGHT_M = 2.5;

export const INDOOR = {
  base: 60,
  badWeatherBoost: 25,
  poorOutdoorScore: 50,
  unsafeCap: 20,
  unsafeGustKmh: 90,
  unsafeSnowfallCm: 20,
};

/** WMO codes for thunderstorms, as used by Open-Meteo. */
export const THUNDERSTORM_CODES = [95, 96, 99];

/** A factor below this is worth naming as a reason. */
export const WEAK_FACTOR = 0.7;

export const BEST_DAYS_PER_WEEK = 3;
