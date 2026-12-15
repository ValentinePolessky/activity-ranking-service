/** One local calendar day of weather. Open-Meteo can return null for any value. */
export interface WeatherDay {
  date: string;
  weatherCode: number | null;
  temperatureMaxC: number | null;
  apparentTemperatureMaxC: number | null;
  precipitationMm: number | null;
  snowfallCm: number | null;
  snowDepthM: number | null;
  windGustMaxKmh: number | null;
  sunshineSeconds: number | null;
  daylightSeconds: number | null;
  waveHeightMaxM: number | null;
  wavePeriodMaxS: number | null;
}

export type Activity = 'SKIING' | 'SURFING' | 'OUTDOOR_SIGHTSEEING' | 'INDOOR_SIGHTSEEING';

export type UnavailableReason = 'NO_MARINE_DATA' | 'NOT_ENOUGH_RELIEF' | 'DATA_UNAVAILABLE';

export type ReasonCode =
  | 'GOOD_CONDITIONS'
  | 'LITTLE_SNOW'
  | 'TOO_WARM'
  | 'TOO_COLD'
  | 'TOO_HOT'
  | 'STRONG_WIND'
  | 'WAVES_TOO_SMALL'
  | 'WAVES_TOO_BIG'
  | 'SHORT_WAVE_PERIOD'
  | 'EXPERIENCED_SURFERS_ONLY'
  | 'RAIN'
  | 'THUNDERSTORM'
  | 'OVERCAST'
  | 'POOR_OUTDOOR_WEATHER'
  | 'UNSAFE_TRAVEL';

export type Conditions = Partial<Omit<WeatherDay, 'date'>>;

export interface DayScore {
  date: string;
  /** 0-100, or null when a value the score depends on is missing. */
  score: number | null;
  reasons: ReasonCode[];
  conditions: Conditions;
}
