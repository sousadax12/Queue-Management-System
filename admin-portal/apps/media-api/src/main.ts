import { serve } from '@hono/node-server';
import { connect } from '@qms/contract/admin';
import { createApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const { auth, db, close } = connect(config.target);
const app = createApp({ auth, db, config, now: () => Date.now() });

const server = serve({ fetch: app.fetch, port: config.port }, ({ port }) => {
  console.log(`media-api listening on :${port} (${config.target.kind} ${config.target.projectId})`);
});

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    server.close(() => {
      void close().then(() => process.exit(0));
    });
  });
}
