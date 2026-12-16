import { loadConfig } from '../config.ts';
import { Db } from '../db/index.ts';
import { loadEnvFile } from '../env.ts';
import { backup, backupDir } from '../services/backup.ts';

/** Usage: npm run backup. Safe while the server is running. */
loadEnvFile();
const { dbPath } = loadConfig();
const db = new Db(dbPath);
console.log(`Saved ${backup(db, backupDir(dbPath), undefined, true)}`);
db.close();
