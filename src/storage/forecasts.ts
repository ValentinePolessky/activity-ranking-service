import type { Pool } from 'pg';
import type { WeatherDay } from '../scoring/types.ts';

export type Source = 'TOWN' | 'SKI_GROUND' | 'SEA';

export interface Forecast {
  fetchedAt: Date;
  days: WeatherDay[];
}

const COLUMNS = {
  weatherCode: 'weather_code',
  temperatureMaxC: 'temperature_max_c',
  apparentTemperatureMaxC: 'apparent_temperature_max_c',
  precipitationMm: 'precipitation_mm',
  snowfallCm: 'snowfall_cm',
  snowDepthM: 'snow_depth_m',
  windGustMaxKmh: 'wind_gust_max_kmh',
  sunshineSeconds: 'sunshine_seconds',
  daylightSeconds: 'daylight_seconds',
  waveHeightMaxM: 'wave_height_max_m',
  wavePeriodMaxS: 'wave_period_max_s',
} satisfies Record<keyof Omit<WeatherDay, 'date'>, string>;

const FIELDS = Object.keys(COLUMNS) as (keyof typeof COLUMNS)[];

const SELECT_DAYS = FIELDS.map((field) => `w.${COLUMNS[field]} AS "${field}"`).join(', ');

const INSERT_DAY = `
  INSERT INTO daily_weather (place_id, source, date, ${FIELDS.map((field) => COLUMNS[field]).join(', ')})
  VALUES ($1, $2, $3, ${FIELDS.map((_, index) => `$${index + 4}`).join(', ')})`;

export class ForecastStore {
  readonly #pool: Pool;

  constructor(pool: Pool) {
    this.#pool = pool;
  }

  /** One query, so a refresh in progress can never be seen half done. */
  async load(placeId: number): Promise<Map<Source, Forecast>> {
    const { rows } = await this.#pool.query(
      `SELECT f.source, f.fetched_at AS "fetchedAt", w.date::text AS date, ${SELECT_DAYS}
       FROM forecast_fetch f
       JOIN daily_weather w USING (place_id, source)
       WHERE f.place_id = $1
       ORDER BY w.date`,
      [placeId],
    );
    const forecasts = new Map<Source, Forecast>();
    for (const { source, fetchedAt, ...day } of rows) {
      const forecast: Forecast = forecasts.get(source) ?? { fetchedAt, days: [] };
      forecast.days.push(day);
      forecasts.set(source, forecast);
    }
    return forecasts;
  }

  /** Swaps in a new forecast for one source. If anything fails, the old one stays. */
  async replace(placeId: number, source: Source, { fetchedAt, days }: Forecast): Promise<void> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO forecast_fetch (place_id, source, fetched_at) VALUES ($1, $2, $3)
         ON CONFLICT (place_id, source) DO UPDATE SET fetched_at = EXCLUDED.fetched_at`,
        [placeId, source, fetchedAt],
      );
      await client.query('DELETE FROM daily_weather WHERE place_id = $1 AND source = $2', [placeId, source]);
      for (const day of days) {
        await client.query(INSERT_DAY, [placeId, source, day.date, ...FIELDS.map((field) => day[field])]);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
