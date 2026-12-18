import { createApp } from './app';
import { env } from './config/env';
import { runMigrations } from './db/migrate';
import { pool } from './db/pool';
import { closeQueues, initQueues } from './queues/crm.queue';

async function startServer() {
  try {
    const applied = await runMigrations();
    if (applied.length > 0) {
      console.log(`Applied DB migrations on startup: ${applied.join(', ')}`);
    }
    await initQueues();

    const app = createApp();
    const server = app.listen(env.PORT, () => {
      console.log(`ClientSphere Backend listening on http://localhost:${env.PORT}`);
      console.log(`Swagger Docs available at http://localhost:${env.PORT}/api/docs`);
    });

    const shutdown = async () => {
      console.log('Shutting down backend server...');
      server.close(async () => {
        await closeQueues();
        await pool.end();
        process.exit(0);
      });
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

startServer();
