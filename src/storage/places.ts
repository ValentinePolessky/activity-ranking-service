import type { Pool } from 'pg';

export interface Terrain {
  skiGroundElevationM: number;
  lowestElevationM: number;
}

export interface Place {
  id: number;
  name: string;
  region: string | null;
  country: string | null;
  latitude: number;
  longitude: number;
  timezone: string;
}

export interface StoredPlace extends Place {
  /** Null until the terrain lookup has succeeded once. */
  terrain: Terrain | null;
}

export class PlaceStore {
  readonly #pool: Pool;

  constructor(pool: Pool) {
    this.#pool = pool;
  }

  async find(id: number): Promise<StoredPlace | null> {
    const { rows } = await this.#pool.query('SELECT * FROM place WHERE id = $1', [id]);
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      region: row.region,
      country: row.country,
      latitude: row.latitude,
      longitude: row.longitude,
      timezone: row.timezone,
      terrain:
        row.ski_ground_elevation_m === null
          ? null
          : {
              skiGroundElevationM: row.ski_ground_elevation_m,
              lowestElevationM: row.lowest_elevation_m,
            },
    };
  }

  async save({ terrain, ...place }: StoredPlace): Promise<void> {
    await this.#pool.query(
      `INSERT INTO place (id, name, region, country, latitude, longitude, timezone,
                          ski_ground_elevation_m, lowest_elevation_m)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE
         SET ski_ground_elevation_m = EXCLUDED.ski_ground_elevation_m,
             lowest_elevation_m = EXCLUDED.lowest_elevation_m`,
      [
        place.id,
        place.name,
        place.region,
        place.country,
        place.latitude,
        place.longitude,
        place.timezone,
        terrain?.skiGroundElevationM ?? null,
        terrain?.lowestElevationM ?? null,
      ],
    );
  }
}
