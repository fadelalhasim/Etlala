import { randomUUID } from 'node:crypto';
import { now, type Db } from '../db/index.ts';
import { hashPassword } from '../lib/security.ts';

/** Creates an admin, or resets the password of an existing one (ending their sessions). */
export async function createAdmin(db: Db, email: string, password: string) {
  if (password.length < 10) throw new Error('Admin passwords need at least 10 characters');
  const hash = await hashPassword(password);
  db.run(
    `INSERT INTO admins (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (email) DO UPDATE SET password_hash = excluded.password_hash, token_version = token_version + 1`,
    randomUUID(), email, hash, now(),
  );
}

/**
 * Creates the admin named in ADMIN_EMAIL on first boot, so a hosted server needs no shell.
 * An existing admin is left alone: changing ADMIN_PASSWORD later does not reset it.
 */
export async function ensureAdmin(db: Db, email: string | undefined, password: string | undefined) {
  if (!email || !password) return false;
  if (db.get('SELECT 1 FROM admins WHERE email = ?', email)) return false;
  await createAdmin(db, email, password);
  return true;
}
