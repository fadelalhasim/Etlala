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
