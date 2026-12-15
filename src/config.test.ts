import { expect, test } from 'vitest';
import { loadConfig } from './config.ts';

test('reads the port and database from the environment', () => {
  const config = loadConfig({ PORT: '5000', DATABASE_URL: 'postgres://db/x' });
  expect(config).toEqual({ port: 5000, databaseUrl: 'postgres://db/x' });
});
