import { UpstreamError, type OpenMeteoClient } from '../openmeteo/client.ts';
import { hasSkiRelief } from '../places/terrain.ts';
import type { Forecast, ForecastStore, Source } from '../storage/forecasts.ts';
import type { StoredPlace } from '../storage/places.ts';

const HOUR_MS = 3_600_000;
/** Younger than this is used without asking Open-Meteo. */
export const FRESH_FOR_MS = 6 * HOUR_MS;
/** Up to this age is still served, marked stale, when Open-Meteo fails. */
export const USABLE_FOR_MS = 24 * HOUR_MS;

export class ForecastService {
  readonly #client: OpenMeteoClient;
  readonly #store: ForecastStore;
  readonly #now: () => Date;

  constructor(client: OpenMeteoClient, store: ForecastStore, now: () => Date) {
    this.#client = client;
    this.#store = store;
    this.#now = now;
  }

  /**
   * Returns usable forecasts for a place, refreshing any that are stale.
   * A source is left out when it cannot be fetched and nothing recent enough is stored.
   */
  async load(place: StoredPlace): Promise<Map<Source, Forecast>> {
    const stored = await this.#store.load(place.id);
    const usable = new Map<Source, Forecast>();
    await Promise.all(
      sourcesFor(place).map(async (source) => {
        const forecast = await this.#current(place, source, stored.get(source));
        if (forecast) usable.set(source, forecast);
      }),
    );
    return usable;
  }

  async #current(place: StoredPlace, source: Source, stored?: Forecast): Promise<Forecast | null> {
    if (stored && this.#age(stored) < FRESH_FOR_MS) return stored;
    try {
      const forecast = { fetchedAt: this.#now(), days: await this.#fetch(place, source) };
      await this.#store.replace(place.id, source, forecast);
      return forecast;
    } catch (error) {
      if (!(error instanceof UpstreamError)) throw error;
      console.warn(`Could not refresh ${source} for place ${place.id}: ${error.message}`);
      return stored && this.#age(stored) <= USABLE_FOR_MS ? stored : null;
    }
  }

  #fetch(place: StoredPlace, source: Source) {
    switch (source) {
      case 'TOWN':
        return this.#client.townForecast(place);
      case 'SKI_GROUND':
        return this.#client.skiForecast(place, place.terrain!.skiGroundElevationM);
      case 'SEA':
        return this.#client.seaForecast(place);
    }
  }

  #age(forecast: Forecast): number {
    return this.#now().getTime() - forecast.fetchedAt.getTime();
  }
}

/** Flat places never need a ski forecast, so we do not spend a call on one. */
function sourcesFor({ terrain }: StoredPlace): Source[] {
  return terrain && hasSkiRelief(terrain) ? ['TOWN', 'SEA', 'SKI_GROUND'] : ['TOWN', 'SEA'];
}
