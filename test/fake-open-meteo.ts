import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { OpenMeteoClient } from '../src/openmeteo/client.ts';

type Path = '/v1/search' | '/v1/get' | '/v1/elevation' | '/v1/forecast' | '/v1/marine';
type Failure = number | 'hang' | 'malformed';

export const LISBON = {
  id: 2267057,
  name: 'Lisbon',
  admin1: 'Lisbon District',
  country: 'Portugal',
  latitude: 38.71667,
  longitude: -9.13333,
  timezone: 'Europe/Lisbon',
};
export const DENVER = {
  id: 5419384,
  name: 'Denver',
  admin1: 'Colorado',
  country: 'United States',
  latitude: 39.73915,
  longitude: -104.9847,
  timezone: 'America/Denver',
};

/** A local HTTP server that answers like Open-Meteo, counts calls and can be told to fail. */
export class FakeOpenMeteo {
  readonly calls: { path: Path; query: URLSearchParams }[] = [];
  readonly failures = new Map<Path, Failure>();
  /** First forecast day. */
  today = '2026-12-15';
  /** Heights handed out in turn to the sampled points. */
  elevations = [100, 200, 900, 1500];
  #server: Server;

  constructor() {
    this.#server = createServer((request, response) => {
      const url = new URL(request.url!, 'http://fake');
      const path = url.pathname as Path;
      this.calls.push({ path, query: url.searchParams });
      const failure = this.failures.get(path);
      if (failure === 'hang') return;
      if (failure === 'malformed') return void response.end('{"daily": {"time": ["2026-12-15"]}}');
      const { status, body } =
        failure === undefined ? this.#answer(path, url.searchParams) : { status: failure, body: {} };
      response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    });
  }

  async start(): Promise<void> {
    await new Promise<void>((resolve) => this.#server.listen(0, '127.0.0.1', resolve));
  }

  async stop(): Promise<void> {
    this.#server.closeAllConnections();
    await new Promise((resolve) => this.#server.close(resolve));
  }

  client(timeoutMs = 1_000): OpenMeteoClient {
    const url = `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
    return new OpenMeteoClient({ urls: { geocoding: url, forecast: url, marine: url }, timeoutMs });
  }

  count(path: Path): number {
    return this.calls.filter((call) => call.path === path).length;
  }

  failAll(failure: Failure): void {
    for (const path of ['/v1/search', '/v1/get', '/v1/elevation', '/v1/forecast', '/v1/marine'] as const) {
      this.failures.set(path, failure);
    }
  }

  #answer(path: Path, query: URLSearchParams): { status: number; body: unknown } {
    const places = [LISBON, DENVER];
    switch (path) {
      case '/v1/search': {
        const results = places.filter((place) => place.name === query.get('name'));
        return { status: 200, body: results.length > 0 ? { results } : {} };
      }
      case '/v1/get': {
        const place = places.find(({ id }) => String(id) === query.get('id'));
        return place ? { status: 200, body: place } : { status: 400, body: { error: true } };
      }
      case '/v1/elevation': {
        const points = query.get('latitude')!.split(',');
        return {
          status: 200,
          body: { elevation: points.map((_, index) => this.elevations[index % this.elevations.length]) },
        };
      }
      case '/v1/forecast':
      case '/v1/marine': {
        const inland = query.get('latitude') === String(DENVER.latitude);
        const time = Array.from({ length: Number(query.get('forecast_days')) }, (_, index) =>
          new Date(Date.parse(this.today) + index * 86_400_000).toISOString().slice(0, 10),
        );
        const values: Record<string, number | null> = {
          weather_code: 1,
          temperature_2m_max: -2,
          apparent_temperature_max: 18,
          precipitation_sum: 0,
          snowfall_sum: 0,
          snow_depth_max: 0.5,
          wind_gusts_10m_max: 20,
          sunshine_duration: 30_000,
          daylight_duration: 34_000,
          wave_height_max: inland ? null : 1.5,
          wave_period_max: inland ? null : 12,
        };
        const daily = Object.fromEntries(
          query.get('daily')!.split(',').map((name) => [name, time.map(() => values[name])]),
        );
        return { status: 200, body: { daily: { time, ...daily } } };
      }
    }
  }
}
