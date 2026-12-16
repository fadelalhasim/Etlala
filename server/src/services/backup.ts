import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Db } from '../db/index.ts';

const KEEP = 14;
const NAME = /^app-\d{4}-\d{2}-\d{2}\.db$/;

export const backupDir = (dbPath: string) => join(dirname(dbPath), 'backups');

/** Writes today's copy of the live database, unless it exists, and keeps the newest fourteen. */
export function backup(db: Db, dir: string, day = new Date().toISOString().slice(0, 10), replace = false) {
  mkdirSync(dir, { recursive: true });
  const name = `app-${day}.db`;
  const file = join(dir, name);
  if (!replace && readdirSync(dir).includes(name)) return file;
  // Written under another name first, so a copy cut short is never taken for a good one.
  const draft = `${file}.part`;
  rmSync(draft, { force: true });
  db.raw.prepare('VACUUM INTO ?').run(draft);
  renameSync(draft, file);
  const old = readdirSync(dir).filter((item) => NAME.test(item)).sort().slice(0, -KEEP);
  for (const item of old) rmSync(join(dir, item));
  return file;
}
