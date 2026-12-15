import { UpstreamError, type OpenMeteoClient } from '../openmeteo/client.ts';
import type { Place, PlaceStore, StoredPlace } from '../storage/places.ts';
import { describeTerrain, samplePoints } from './terrain.ts';

export class PlaceNotFoundError extends Error {
  override name = 'PlaceNotFoundError';
}

export class PlaceService {
  readonly #client: OpenMeteoClient;
  readonly #store: PlaceStore;

  constructor(client: OpenMeteoClient, store: PlaceStore) {
    this.#client = client;
    this.#store = store;
  }

  /** Always live: only places that someone ranks are stored. */
  search(name: string): Promise<Place[]> {
    return this.#client.searchPlaces(name);
  }

  /** Looks a place and its terrain up once, then serves both from storage. */
  async resolve(id: number): Promise<StoredPlace> {
    const stored = await this.#store.find(id);
    if (stored?.terrain) return stored;

    const place = stored ?? (await this.#client.getPlace(id));
    if (!place) throw new PlaceNotFoundError(`No place has the ID ${id}`);

    const resolved = { ...place, terrain: await this.#lookUpTerrain(place) };
    await this.#store.save(resolved);
    return resolved;
  }

  /** Terrain only matters for skiing, so losing it must not fail the place. The next request retries. */
  async #lookUpTerrain(place: Place) {
    try {
      return describeTerrain(await this.#client.elevations(samplePoints(place)));
    } catch (error) {
      if (error instanceof UpstreamError) return null;
      throw error;
    }
  }
}
