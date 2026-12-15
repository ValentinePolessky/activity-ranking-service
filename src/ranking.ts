import { FRESH_FOR_MS, type ForecastService } from './forecast/service.ts';
import { UpstreamError } from './openmeteo/client.ts';
import type { PlaceService } from './places/service.ts';
import { hasSkiRelief } from './places/terrain.ts';
import { rankWeek, type ActivityScore, type SourceWeather } from './scoring/week.ts';
import type { Forecast, Source } from './storage/forecasts.ts';
import type { Place, StoredPlace } from './storage/places.ts';

const SHOWN_DAYS = 7;
const DAY_MS = 86_400_000;

export interface ActivityRanking {
  place: Place;
  /** When the oldest forecast used here was fetched. */
  fetchedAt: Date;
  isStale: boolean;
  activities: ActivityScore[];
}

interface PlaceWeather {
  place: StoredPlace;
  forecasts: Map<Source, Forecast>;
}

export class RankingService {
  readonly #places: PlaceService;
  readonly #forecasts: ForecastService;
  readonly #now: () => Date;
  readonly #loading = new Map<number, Promise<PlaceWeather>>();

  constructor(places: PlaceService, forecasts: ForecastService, now: () => Date) {
    this.#places = places;
    this.#forecasts = forecasts;
    this.#now = now;
  }

  async rank(placeId: number): Promise<ActivityRanking> {
    const { place, forecasts } = await this.#loadOnce(placeId);

    const now = this.#now();
    const week = weekFrom(localDate(now, place.timezone));
    const town = forecasts.get('TOWN')?.days.filter(({ date }) => week.has(date)) ?? [];
    // Both kinds of sightseeing need the town forecast, so there is nothing useful to rank without it.
    if (town.length === 0) throw new UpstreamError('No usable forecast for this place');

    const fetchedAt = new Date(Math.min(...[...forecasts.values()].map((f) => f.fetchedAt.getTime())));
    return {
      place,
      fetchedAt,
      isStale: now.getTime() - fetchedAt.getTime() >= FRESH_FOR_MS,
      activities: rankWeek({
        town,
        skiGround: skiWeather(place, forecasts.get('SKI_GROUND')),
        sea: seaWeather(forecasts.get('SEA')),
      }),
    };
  }

  /** Simultaneous requests for one place share a single load, and so a single fetch. */
  #loadOnce(placeId: number): Promise<PlaceWeather> {
    const running = this.#loading.get(placeId);
    if (running) return running;
    const loading = this.#load(placeId).finally(() => this.#loading.delete(placeId));
    this.#loading.set(placeId, loading);
    return loading;
  }

  async #load(placeId: number): Promise<PlaceWeather> {
    const place = await this.#places.resolve(placeId);
    return { place, forecasts: await this.#forecasts.load(place) };
  }
}

function skiWeather(place: StoredPlace, forecast?: Forecast): SourceWeather {
  if (place.terrain && !hasSkiRelief(place.terrain)) return { unavailable: 'NOT_ENOUGH_RELIEF' };
  return forecast ? { days: forecast.days } : { unavailable: 'DATA_UNAVAILABLE' };
}

function seaWeather(forecast?: Forecast): SourceWeather {
  if (!forecast) return { unavailable: 'DATA_UNAVAILABLE' };
  const inland = forecast.days.every(({ waveHeightMaxM }) => waveHeightMaxM === null);
  return inland ? { unavailable: 'NO_MARINE_DATA' } : { days: forecast.days };
}

/** Today's date where the place is, as YYYY-MM-DD. */
function localDate(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' }).format(now);
}

function weekFrom(today: string): Set<string> {
  const start = Date.parse(today);
  return new Set(
    Array.from({ length: SHOWN_DAYS }, (_, index) =>
      new Date(start + index * DAY_MS).toISOString().slice(0, 10),
    ),
  );
}
