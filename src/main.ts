import { createServer } from 'node:http';
import pg from 'pg';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { OpenMeteoClient } from './openmeteo/client.ts';
import { migrate } from './storage/migrate.ts';

const config = loadConfig();
const pool = new pg.Pool({ connectionString: config.databaseUrl });
// Without a listener, a dropped idle connection would stop the process.
pool.on('error', (error) => console.error('Database connection lost:', error.message));
await migrate(pool);

const server = createServer(createApp(pool, new OpenMeteoClient()));
server.listen(config.port, () => {
  console.log(`GraphQL is ready at http://localhost:${config.port}/graphql`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => void pool.end());
    server.closeIdleConnections();
  });
}
