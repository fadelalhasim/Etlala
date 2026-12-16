import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { Db } from '../src/db/index.ts';
import { shareTags } from '../src/routes/share.ts';
import { backup } from '../src/services/backup.ts';
import { setup } from './helpers.ts';

const REQUEST = { gownId: 'yasmin', name: 'سارة', phone: '+970 59 000 0000', eventDate: '2027-06-01', color: 'ivory', veil: true };

async function start(env: Record<string, string> = {}) {
  const context = await setup(env);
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

test('the shop is told about a new request, and a mail failure does not lose it', async () => {
  const { api, admin, ctx } = await start({ BOOKING_EMAIL: 'shop@example.test' });
  const sent: { to: string; subject: string; text: string }[] = [];
  ctx.mailer = async (mail) => void sent.push(mail);
  assert.equal((await api('POST', '/v1/fittings', undefined, REQUEST)).status, 201);
  assert.equal(sent[0].to, 'shop@example.test');
  assert.match(sent[0].subject, /ياسمين/);
  assert.match(sent[0].text, /سارة[^]*\+970 59 000 0000[^]*2027-06-01/);
  ctx.mailer = async () => { throw new Error('mail is down'); };
  assert.equal((await api('POST', '/v1/fittings', undefined, REQUEST)).status, 201);
  assert.equal((await admin('GET', '/fittings/new')).body.count, 2);
  assert.equal((await api('GET', '/admin/api/fittings/new')).status, 401);
});

test('the website can run alone, without the app and its payments', async () => {
  const { api, admin } = await start({ SITE_ONLY: '1' });
  assert.equal((await api('GET', '/v1/gowns')).status, 200);
  assert.equal((await api('POST', '/v1/auth/register', undefined, {})).status, 404);
  assert.equal((await api('POST', '/v1/payments/checkout', undefined, {})).status, 404);
  assert.equal((await admin('GET', '/me')).body.siteOnly, true);

  const base = { NODE_ENV: 'production', SITE_ONLY: '1', JWT_SECRET: 'x'.repeat(40), PUBLIC_URL: 'https://x.test' } as NodeJS.ProcessEnv;
  assert.equal(loadConfig(base).siteOnly, true);
  assert.throws(() => loadConfig({ ...base, JWT_SECRET: '' }), /JWT_SECRET/);
  assert.throws(() => loadConfig({ ...base, BOOKING_EMAIL: 'shop@x.test' }), /BOOKING_EMAIL/);
  assert.throws(() => loadConfig({ ...base, SITE_ONLY: '' }), /TAP_SECRET_KEY/);
});

test('backups open as a full copy and only the newest fourteen are kept', async () => {
  const { api, ctx } = await start();
  await api('POST', '/v1/fittings', undefined, REQUEST);
  const dir = mkdtempSync(join(tmpdir(), 'etlala-backup-'));
  try {
    for (let day = 1; day <= 16; day++) backup(ctx.db, dir, `2027-01-${String(day).padStart(2, '0')}`);
    const files = readdirSync(dir).sort();
    assert.equal(files.length, 14);
    assert.equal(files[0], 'app-2027-01-03.db');
    const copy = new Db(join(dir, files[13]));
    assert.equal(copy.get<{ name: string }>('SELECT name FROM fitting_requests')!.name, 'سارة');
    copy.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('fitting requests are rate limited', async () => {
  const { api } = await start();
  for (let i = 0; i < 5; i++) assert.equal((await api('POST', '/v1/fittings', undefined, REQUEST)).status, 201);
  assert.equal((await api('POST', '/v1/fittings', undefined, REQUEST)).status, 429);
});

test('a shared gown link shows its own name and picture, and never a hidden gown', async () => {
  const { ctx, admin } = await start();
  const tags = (query: object) => shareTags(ctx, query, () => true);
  assert.match(tags({ gown: 'yasmin' }), /og:title" content="ياسمين/);
  assert.match(tags({ gown: 'yasmin' }), /og:image" content="http:\/\/localhost:4000\/share\/yasmin\.jpg"/);
  assert.match(tags({ gown: 'yasmin', lang: 'en' }), /og:title" content="Yasmin/);
  for (const gown of ['"><script>', ['yasmin', 'toot'], undefined]) {
    assert.match(tags({ gown }), /share\/lujain\.jpg/);
    assert.doesNotMatch(tags({ gown }), /<script/);
  }
  await admin('PUT', '/gowns/toot', { price: null, currency: null, visible: false });
  assert.doesNotMatch(tags({ gown: 'toot' }), /toot/);
  assert.doesNotMatch(shareTags(ctx, { gown: 'yasmin' }, () => false), /og:image/);
});
