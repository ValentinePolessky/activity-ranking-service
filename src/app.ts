import type { Pool } from 'pg';
import { ForecastService } from './forecast/service.ts';
import { createGraphqlServer } from './graphql/server.ts';
import type { OpenMeteoClient } from './openmeteo/client.ts';
import { PlaceService } from './places/service.ts';
import { RankingService } from './ranking.ts';
import { ForecastStore } from './storage/forecasts.ts';
import { PlaceStore } from './storage/places.ts';

export function createApp(pool: Pool, client: OpenMeteoClient, now: () => Date = () => new Date()) {
  const places = new PlaceService(client, new PlaceStore(pool));
  const forecasts = new ForecastService(client, new ForecastStore(pool), now);
  return createGraphqlServer(places, new RankingService(places, forecasts, now));
}
