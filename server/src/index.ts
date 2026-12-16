import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createContext } from './context.ts';
import { loadEnvFile } from './env.ts';
import { backup, backupDir } from './services/backup.ts';

loadEnvFile();
const config = loadConfig();
const ctx = createContext(config);
const app = await buildApp(ctx);

await app.listen({ port: config.port, host: config.host });

// One copy a day. Checked hourly so a restart or a failed try does not skip a day.
if (config.env === 'production') {
  const save = () => {
    try {
      backup(ctx.db, backupDir(config.dbPath));
    } catch (error) {
      app.log.error(error, 'The database backup failed');
    }
  };
  save();
  setInterval(save, 3_600_000).unref();
}

const shutdown = async () => {
  await app.close();
  ctx.db.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
