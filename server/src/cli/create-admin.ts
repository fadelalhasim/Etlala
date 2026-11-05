import { loadConfig } from '../config.ts';
import { Db } from '../db/index.ts';
import { loadEnvFile } from '../env.ts';
import { createAdmin } from './admin.ts';

/** Usage: ADMIN_EMAIL=you@company.com ADMIN_PASSWORD=... npm run admin:create */
loadEnvFile();
const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
if (!email || !password) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD first');

const db = new Db(loadConfig().dbPath);
await createAdmin(db, email, password);
db.close();
console.log(`Admin ready: ${email}`);
