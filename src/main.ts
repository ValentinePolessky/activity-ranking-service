import { createServer } from 'node:http';
import { loadConfig } from './config.ts';

const config = loadConfig();
// Replaced by the GraphQL server once there is something to serve.
createServer((_req, res) => res.end('ok')).listen(config.port, () => {
  console.log(`Listening on http://localhost:${config.port}`);
});
