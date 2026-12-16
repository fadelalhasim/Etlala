import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ensureAdmin } from '../src/cli/admin.ts';
import { Db } from '../src/db/index.ts';

test('ensureAdmin creates the first admin once and never resets it', async () => {
  const db = new Db(':memory:');
  assert.equal(await ensureAdmin(db, undefined, undefined), false);
  assert.equal(await ensureAdmin(db, 'shop@example.test', 'first-password'), true);
  const before = db.get<{ password_hash: string; token_version: number }>('SELECT password_hash, token_version FROM admins');
  assert.equal(await ensureAdmin(db, 'shop@example.test', 'other-password'), false);
  const after = db.get<{ password_hash: string; token_version: number }>('SELECT password_hash, token_version FROM admins');
  assert.deepEqual(after, before);
  db.close();
});
