import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setup } from './helpers.ts';

const REQUEST = { gownId: 'yasmin', name: 'سارة', phone: '+970 59 000 0000', eventDate: '2027-06-01', color: 'ivory', veil: true };

async function start() {
  const context = await setup();
  const cookie = await context.adminCookie();
  const admin = async (method: string, url: string, payload?: object) => {
    const response = await context.app.inject({ method: method as 'GET', url: `/admin/api${url}`, payload, headers: { cookie } });
    return { status: response.statusCode, body: response.json() };
  };
  return { ...context, admin };
}

test('gowns are public, unpriced until staff set a price, and can be hidden', async () => {
  const { api, admin } = await start();
  const before = (await api('GET', '/v1/gowns')).body.gowns;
  assert.equal(before.length, 22);
  assert.ok(before.every((gown: { price: unknown }) => gown.price === null));

  assert.equal((await admin('PUT', '/gowns/lujain', { price: 450, currency: 'JOD', visible: true })).status, 200);
  assert.equal((await admin('PUT', '/gowns/toot', { price: null, currency: null, visible: false })).status, 200);
  const after = (await api('GET', '/v1/gowns')).body.gowns;
  assert.equal(after.length, 21);
  assert.equal(after.find((gown: { id: string }) => gown.id === 'lujain').price.amount, 450);

  assert.equal((await admin('PUT', '/gowns/lujain', { price: 450, currency: null, visible: true })).status, 400);
  assert.equal((await admin('PUT', '/gowns/nope', { price: null, currency: null, visible: true })).status, 404);
});

test('a fitting request reaches staff, who can update and delete it', async () => {
  const { api, admin } = await start();
  assert.equal((await api('POST', '/v1/fittings', undefined, REQUEST)).status, 201);
  const [fitting] = (await admin('GET', '/fittings')).body.fittings;
  assert.equal(fitting.phone, REQUEST.phone);
  assert.equal(fitting.veil, 1);
  assert.equal(fitting.name_ar, 'ياسمين');
  assert.equal(fitting.status, 'new');
  await admin('PUT', `/fittings/${fitting.id}`, { status: 'contacted' });
  assert.equal((await admin('GET', '/fittings')).body.fittings[0].status, 'contacted');
  await admin('DELETE', `/fittings/${fitting.id}`);
  assert.equal((await admin('GET', '/fittings')).body.fittings.length, 0);
});

test('bad fitting requests are refused, and the list is closed to the public', async () => {
  const { api } = await start();
  const send = (changes: object) => api('POST', '/v1/fittings', undefined, { ...REQUEST, ...changes });
  assert.equal((await send({ phone: 'call me' })).status, 400);
  assert.equal((await send({ name: '   ' })).status, 400);
  assert.equal((await send({ eventDate: 'soon' })).status, 400);
  assert.equal((await send({ gownId: 'missing' })).status, 404);
  assert.equal((await api('GET', '/admin/api/fittings')).status, 401);
});

test('adding the city dresses keeps earlier prices and requests', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const run = (file: string) => raw.exec(readFileSync(join(import.meta.dirname, '..', 'src', 'db', 'migrations', file), 'utf8'));
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  run('001_init.sql');
  run('003_gowns.sql');
  raw.exec(`
    INSERT INTO gowns (id, collection, name_ar, name_en, visible) VALUES ('lujain', 'wedding', 'ل', 'L', 0);
    INSERT INTO fitting_requests (id, gown_id, name, phone, created_at) VALUES ('f', 'lujain', 'س', '0590000000', 'now');
  `);
  raw.exec('BEGIN');
  run('004_heritage.sql');
  raw.exec('COMMIT');
  assert.equal(raw.prepare('SELECT visible FROM gowns').get()!.visible, 0);
  assert.equal(raw.prepare('SELECT gown_id FROM fitting_requests').get()!.gown_id, 'lujain');
  assert.equal(raw.prepare('PRAGMA foreign_key_check').all().length, 0);
  raw.exec("INSERT INTO gowns (id, collection, name_ar, name_en) VALUES ('x', 'heritage', 'غ', 'G')");
  raw.close();
});

test('fitting requests are rate limited', async () => {
  const { api } = await start();
  for (let i = 0; i < 5; i++) assert.equal((await api('POST', '/v1/fittings', undefined, REQUEST)).status, 201);
  assert.equal((await api('POST', '/v1/fittings', undefined, REQUEST)).status, 429);
});
