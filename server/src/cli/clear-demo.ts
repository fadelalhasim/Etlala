import { loadConfig } from '../config.ts';
import { clearDemoCatalog } from '../db/demoCatalog.ts';
import { Db } from '../db/index.ts';
import { loadEnvFile } from '../env.ts';

loadEnvFile();
const db = new Db(loadConfig().dbPath);
const removed = clearDemoCatalog(db);
db.close();
console.log(`Removed ${removed.products} demo products and ${removed.looks} looks built from them.`);
