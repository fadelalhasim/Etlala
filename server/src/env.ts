import { existsSync } from 'node:fs';

/** Loads .env for local runs. Hosting platforms set real environment variables. */
export function loadEnvFile() {
  if (existsSync('.env')) process.loadEnvFile('.env');
}
