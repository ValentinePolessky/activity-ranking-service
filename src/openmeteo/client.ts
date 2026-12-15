import type { WeatherDay } from '../scoring/types.ts';
import type { Place } from '../storage/places.ts';

/** Any reason Open-Meteo could not give us usable data: outage, rate limit, timeout, bad response. */
export class UpstreamError extends Error {
  override name = 'UpstreamError';
}

export interface OpenMeteoUrls {
  geocoding: string;
  forecast: string;
  marine: string;
}

export interface Point {
  latitude: number;
  longitude: number;
}

const PUBLIC_URLS: OpenMeteoUrls = {
  geocoding: 'https://geocoding-api.open-meteo.com',
  forecast: 'https://api.open-meteo.com',
  marine: 'https://marine-api.open-meteo.com',
};

/** One more than we show, so a forecast that outlives local midnight still covers the week. */
export const FETCHED_DAYS = 8;

type WeatherField = keyof Omit<WeatherDay, 'date'>;
type Variables = Partial<Record<WeatherField, string>>;

// Keep each list to 10 or fewer: longer ones count as more than one call.
const TOWN_VARIABLES: Variables = {
  weatherCode: 'weather_code',
  apparentTemperatureMaxC: 'apparent_temperature_max',
  precipitationMm: 'precipitation_sum',
  snowfallCm: 'snowfall_sum',
  windGustMaxKmh: 'wind_gusts_10m_max',
  sunshineSeconds: 'sunshine_duration',
  daylightSeconds: 'daylight_duration',
};
const SKI_VARIABLES: Variables = {
  temperatureMaxC: 'temperature_2m_max',
  snowfallCm: 'snowfall_sum',
  snowDepthM: 'snow_depth_max',
  windGustMaxKmh: 'wind_gusts_10m_max',
};
const SEA_VARIABLES: Variables = {
  waveHeightMaxM: 'wave_height_max',
  wavePeriodMaxS: 'wave_period_max',
};

const EMPTY_DAY: Omit<WeatherDay, 'date'> = {
  weatherCode: null,
  temperatureMaxC: null,
  apparentTemperatureMaxC: null,
  precipitationMm: null,
  snowfallCm: null,
  snowDepthM: null,
  windGustMaxKmh: null,
  sunshineSeconds: null,
  daylightSeconds: null,
  waveHeightMaxM: null,
  wavePeriodMaxS: null,
};

type Json = Record<string, unknown>;

export class OpenMeteoClient {
  readonly #urls: OpenMeteoUrls;
  readonly #timeoutMs: number;

  constructor({ urls = PUBLIC_URLS, timeoutMs = 5_000 }: { urls?: OpenMeteoUrls; timeoutMs?: number } = {}) {
    this.#urls = urls;
    this.#timeoutMs = timeoutMs;
  }

  async searchPlaces(name: string): Promise<Place[]> {
    const { body } = await this.#get(this.#urls.geocoding, '/v1/search', { name, count: '10' });
    // The geocoder leaves `results` out when nothing matches.
    if (body.results === undefined) return [];
    if (!Array.isArray(body.results)) throw new UpstreamError('Place search returned no list');
    return body.results.map(toPlace);
  }

  async getPlace(id: number): Promise<Place | null> {
    const { status, body } = await this.#get(this.#urls.geocoding, '/v1/get', { id: String(id) }, [400, 404]);
    return status === 200 ? toPlace(body) : null;
  }

  async elevations(points: Point[]): Promise<number[]> {
    const { body } = await this.#get(this.#urls.forecast, '/v1/elevation', {
      latitude: points.map((point) => point.latitude.toFixed(4)).join(','),
      longitude: points.map((point) => point.longitude.toFixed(4)).join(','),
    });
    const { elevation } = body;
    if (!Array.isArray(elevation) || elevation.length !== points.length || !elevation.every(Number.isFinite)) {
      throw new UpstreamError('Elevation response does not match the request');
    }
    return elevation;
  }

  townForecast(place: Place): Promise<WeatherDay[]> {
    return this.#daily(this.#urls.forecast, '/v1/forecast', place, TOWN_VARIABLES);
  }

  skiForecast(place: Place, elevationM: number): Promise<WeatherDay[]> {
    return this.#daily(this.#urls.forecast, '/v1/forecast', place, SKI_VARIABLES, {
      elevation: String(elevationM),
    });
  }

  /** Inland, Open-Meteo answers normally but every wave value is null. */
  seaForecast(place: Place): Promise<WeatherDay[]> {
    return this.#daily(this.#urls.marine, '/v1/marine', place, SEA_VARIABLES);
  }

  async #daily(
    baseUrl: string,
    path: string,
    place: Place,
    variables: Variables,
    extra: Record<string, string> = {},
  ): Promise<WeatherDay[]> {
    const { body } = await this.#get(baseUrl, path, {
      latitude: String(place.latitude),
      longitude: String(place.longitude),
      timezone: place.timezone,
      forecast_days: String(FETCHED_DAYS),
      daily: Object.values(variables).join(','),
      ...extra,
    });
    return toDays(body.daily, variables);
  }

  async #get(
    baseUrl: string,
    path: string,
    query: Record<string, string>,
    alsoAccept: number[] = [],
  ): Promise<{ status: number; body: Json }> {
    const url = new URL(path, baseUrl);
    url.search = new URLSearchParams(query).toString();
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(this.#timeoutMs) });
      if (!response.ok && !alsoAccept.includes(response.status)) {
        throw new UpstreamError(`Open-Meteo answered ${response.status} for ${path}`);
      }
      const body: unknown = await response.json();
      if (!isObject(body)) throw new UpstreamError(`Open-Meteo sent an unexpected body for ${path}`);
      return { status: response.status, body };
    } catch (error) {
      if (error instanceof UpstreamError) throw error;
      throw new UpstreamError(`Open-Meteo request failed for ${path}`, { cause: error });
    }
  }
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toPlace(value: unknown): Place {
  if (
    !isObject(value) ||
    typeof value.id !== 'number' ||
    typeof value.name !== 'string' ||
    typeof value.latitude !== 'number' ||
    typeof value.longitude !== 'number' ||
    typeof value.timezone !== 'string'
  ) {
    throw new UpstreamError('Open-Meteo sent an incomplete place');
  }
  return {
    id: value.id,
    name: value.name,
    region: typeof value.admin1 === 'string' ? value.admin1 : null,
    country: typeof value.country === 'string' ? value.country : null,
    latitude: value.latitude,
    longitude: value.longitude,
    timezone: value.timezone,
  };
}

/** Turns Open-Meteo's one-array-per-variable layout into one object per day. */
function toDays(daily: unknown, variables: Variables): WeatherDay[] {
  if (!isObject(daily) || !Array.isArray(daily.time)) throw new UpstreamError('Forecast has no days');
  const days = daily.time.map((date): WeatherDay => ({ date, ...EMPTY_DAY }));
  for (const [field, variable] of Object.entries(variables)) {
    const values = daily[variable];
    if (!Array.isArray(values) || values.length !== days.length) {
      throw new UpstreamError(`Forecast is missing ${variable}`);
    }
    days.forEach((day, index) => {
      const value: unknown = values[index];
      if (value !== null && typeof value !== 'number') throw new UpstreamError(`Bad value in ${variable}`);
      day[field as WeatherField] = value;
    });
  }
  return days;
}
