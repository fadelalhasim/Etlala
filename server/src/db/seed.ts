import { loadConfig } from '../config.ts';
import { loadEnvFile } from '../env.ts';
import { createAdmin } from '../cli/admin.ts';
import { seedDemoCatalog } from './demoCatalog.ts';
import { Db } from './index.ts';
import { seedReference } from './reference.ts';

/** Development setup: reference data, the demo catalog and the first admin account. */
loadEnvFile();
const config = loadConfig();
if (config.env === 'production') throw new Error('The demo catalog must not be added to production');

const db = new Db(config.dbPath);
seedReference(db);
console.log(`Demo products added: ${seedDemoCatalog(db)}`);

const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
if (email && password) {
  await createAdmin(db, email, password);
  console.log(`Admin ready: ${email}`);
} else {
  console.log('Set ADMIN_EMAIL and ADMIN_PASSWORD in .env to create the first admin.');
}
db.close();
