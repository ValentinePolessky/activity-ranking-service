import { GraphQLError } from 'graphql';
import { createSchema, createYoga } from 'graphql-yoga';
import { UpstreamError } from '../openmeteo/client.ts';
import { PlaceNotFoundError, type PlaceService } from '../places/service.ts';
import type { RankingService } from '../ranking.ts';
import { typeDefs } from './schema.ts';

const ATTRIBUTION = 'Weather data by Open-Meteo.com (CC BY 4.0)';
const MAX_POSTGRES_INTEGER = 2_147_483_647;

export function createGraphqlServer(places: PlaceService, ranking: RankingService) {
  return createYoga({
    logging: 'warn',
    schema: createSchema({
      typeDefs,
      resolvers: {
        Query: {
          searchPlaces: (_: unknown, { name }: { name: string }) => withErrorCodes(() => places.search(name)),
          activityRanking: (_: unknown, { placeId }: { placeId: string }) =>
            withErrorCodes(async () => {
              const result = await ranking.rank(parsePlaceId(placeId));
              return { ...result, fetchedAt: result.fetchedAt.toISOString(), attribution: ATTRIBUTION };
            }),
        },
      },
    }),
  });
}

function parsePlaceId(value: string): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1 || id > MAX_POSTGRES_INTEGER) {
    throw new PlaceNotFoundError(`No place has the ID ${value}`);
  }
  return id;
}

/** Expected failures get a code clients can act on. Anything else is masked by Yoga. */
async function withErrorCodes<T>(resolve: () => Promise<T>): Promise<T> {
  try {
    return await resolve();
  } catch (error) {
    if (error instanceof PlaceNotFoundError) {
      throw new GraphQLError(error.message, { extensions: { code: 'PLACE_NOT_FOUND' } });
    }
    if (error instanceof UpstreamError) {
      console.warn(error.message);
      throw new GraphQLError('Weather data is unavailable right now. Please try again later.', {
        extensions: { code: 'UPSTREAM_UNAVAILABLE' },
      });
    }
    throw error;
  }
}
