import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { setup } from './helpers.ts';

const WEBHOOK_AUTH = 'webhook-auth-value-for-tests-1234';
const SECRET = 'sk_rc_fake';

interface Transaction {
  id: string;
  is_sandbox: boolean;
  purchase_date: string;
  store: string;
  store_transaction_id: string;
}

/** A local stand-in for api.revenuecat.com that follows its documented responses. */
const purchases = new Map<string, Record<string, Transaction[]>>();
const deleted: string[] = [];
const auth: (string | undefined)[] = [];
let failing = false;

const server = createServer((request, response) => {
  auth.push(request.headers.authorization);
  const userId = decodeURIComponent(request.url!.replace('/subscribers/', ''));
  response.setHeader('content-type', 'application/json');
  if (failing) {
    response.statusCode = 500;
    return response.end('{}');
  }
  if (request.method === 'DELETE') {
    deleted.push(userId);
    return response.end(JSON.stringify({ app_user_id: userId, deleted: true }));
  }
  response.end(JSON.stringify({ subscriber: { non_subscriptions: purchases.get(userId) ?? {} } }));
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
after(() => server.close());

const env = {
  REVENUECAT_SECRET_KEY: SECRET,
  REVENUECAT_WEBHOOK_AUTH: WEBHOOK_AUTH,
  REVENUECAT_API_BASE: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
};

async function store() {
  const context = await setup(env);
  context.ctx.db.run(`UPDATE credit_packs SET store_product_id = 'etlala_looks_5' WHERE id = 'pack_5'`);
  const user = await context.newUser();
  const buy = (id: string, sandbox = false) => {
    const list = purchases.get(user.id) ?? {};
    const transaction = {
      id, is_sandbox: sandbox, purchase_date: new Date().toISOString(), store: 'app_store', store_transaction_id: `store-${id}`,
    };
    list.etlala_looks_5 = [...(list.etlala_looks_5 ?? []), transaction];
    purchases.set(user.id, list);
  };
  const sync = () => context.api('POST', '/v1/payments/store/sync', user.token);
  const credits = async () => (await context.api('GET', '/v1/me', user.token)).body.credits as number;
  const webhook = (event: object, authorization = WEBHOOK_AUTH) =>
    context.api('POST', '/webhooks/revenuecat', undefined, { api_version: '1.0', event }, { authorization });
  const purchaseEvent = (id: string) => ({
    id: `evt-${id}`, type: 'NON_RENEWING_PURCHASE', app_user_id: user.id, product_id: 'etlala_looks_5', transaction_id: `store-${id}`,
    original_transaction_id: `store-${id}`, price: 9.99, price_in_purchased_currency: 37.99, currency: 'SAR', environment: 'PRODUCTION',
  });
  return { ...context, user, buy, sync, credits, webhook, purchaseEvent };
}

test('a verified store purchase grants its credits once, whichever signal comes first', async () => {
  const context = await store();
  const { buy, sync, credits, webhook, purchaseEvent, ctx } = context;
  assert.equal(await credits(), 1);

  buy('t1');
  const first = await sync();
  assert.equal(first.status, 200);
  assert.deepEqual(first.body, { granted: 5, credits: 6 });
  assert.equal(auth.at(-1), `Bearer ${SECRET}`);

  assert.equal((await sync()).body.granted, 0);
  assert.equal((await webhook(purchaseEvent('t1'))).status, 200);
  assert.equal((await webhook(purchaseEvent('t1'))).status, 200, 'webhooks can repeat');
  assert.equal(await credits(), 6);

  const payment = ctx.db.get<{ amount_minor: number; currency: string; status: string }>('SELECT * FROM payments')!;
  assert.equal(payment.status, 'paid');
  assert.equal(payment.amount_minor, 3799, 'the price comes from the event');
  assert.equal(payment.currency, 'SAR');
});

test('the webhook alone is enough when the app never reports back', async () => {
  const { buy, credits, webhook, purchaseEvent } = await store();
  buy('t2');
  await webhook(purchaseEvent('t2'));
  assert.equal(await credits(), 6);
});

test('buying the same pack twice grants twice', async () => {
  const { buy, sync, credits } = await store();
  buy('t3');
  await sync();
  buy('t4');
  await sync();
  assert.equal(await credits(), 11);
});

test('nothing is granted without a purchase RevenueCat confirms', async () => {
  const { sync, credits, webhook, purchaseEvent } = await store();
  assert.equal((await sync()).body.granted, 0);

  // A correctly authorized event still cannot create credits by itself.
  await webhook(purchaseEvent('never-bought'));
  assert.equal(await credits(), 1);
});

test('webhooks with a wrong or missing authorization are rejected', async () => {
  const { buy, credits, webhook, purchaseEvent, api } = await store();
  buy('t5');
  assert.equal((await webhook(purchaseEvent('t5'), 'wrong')).status, 401);
  assert.equal((await api('POST', '/webhooks/revenuecat', undefined, { event: purchaseEvent('t5') })).status, 401);
  assert.equal(await credits(), 1);
});

test('one transaction cannot be credited to a second account', async () => {
  const { buy, sync, newUser, api, credits, user } = await store();
  buy('t6');
  await sync();
  const other = await newUser();
  purchases.set(other.id, purchases.get(user.id)!);
  const second = await api('POST', '/v1/payments/store/sync', other.token);
  assert.equal(second.body.granted, 0);
  assert.equal(await credits(), 6);
});

test('a refund takes the credits back once, and other cancellations do nothing', async () => {
  const { buy, sync, credits, webhook, ctx, user } = await store();
  buy('t7');
  await sync();
  const cancellation = { type: 'CANCELLATION', app_user_id: user.id, product_id: 'etlala_looks_5', transaction_id: 'store-t7' };

  await webhook({ ...cancellation, cancel_reason: 'UNSUBSCRIBE' });
  assert.equal(await credits(), 6);

  await webhook({ ...cancellation, cancel_reason: 'CUSTOMER_SUPPORT' });
  await webhook({ ...cancellation, cancel_reason: 'CUSTOMER_SUPPORT' });
  assert.equal(await credits(), 1);
  assert.equal(ctx.db.get<{ status: string }>('SELECT status FROM payments')!.status, 'refunded');

  // The transaction is still listed by RevenueCat, and must not be granted again.
  assert.equal((await sync()).body.granted, 0);
  assert.equal(await credits(), 1);
});

test('a refund after the credits are spent leaves a negative balance that blocks new looks', async () => {
  const { buy, sync, credits, webhook, api, user } = await store();
  buy('t8');
  await sync();
  for (let i = 0; i < 6; i++) await api('POST', '/v1/looks', user.token, { occasion: 'work', budget: 3000, currency: 'SAR' });
  assert.equal(await credits(), 0);
  await webhook({ type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT', app_user_id: user.id, transaction_id: 'store-t8' });
  assert.equal(await credits(), -5);
  assert.equal((await api('POST', '/v1/looks', user.token, { occasion: 'work', budget: 3000, currency: 'SAR' })).status, 402);
});

test('sandbox purchases work for reviewers but are not revenue', async () => {
  const { buy, sync, credits, ctx, app, adminCookie } = await store();
  buy('t9', true);
  await sync();
  assert.equal(await credits(), 6);
  assert.equal(ctx.db.get<{ is_sandbox: number }>('SELECT is_sandbox FROM payments')!.is_sandbox, 1);
  const overview = await app.inject({ url: '/admin/api/overview', headers: { cookie: await adminCookie() } });
  assert.equal(overview.json().payments, 0);
});

test('purchases of unknown products grant nothing', async () => {
  const { sync, user } = await store();
  purchases.set(user.id, { unknown_product: [{ id: 'x', is_sandbox: false, purchase_date: '', store: 'play_store', store_transaction_id: 'y' }] });
  const error = console.error;
  console.error = () => {};
  const result = await sync();
  console.error = error;
  assert.equal(result.body.granted, 0);
});

test('an outage fails cleanly and a webhook is asked to retry', async () => {
  const { buy, sync, credits, webhook, purchaseEvent } = await store();
  buy('t10');
  failing = true;
  const error = console.error;
  console.error = () => {};
  const response = await sync();
  const hook = await webhook(purchaseEvent('t10'));
  console.error = error;
  failing = false;
  assert.equal(response.status, 502);
  assert.notEqual(hook.status, 200, 'a non-200 makes RevenueCat retry');
  assert.equal(await credits(), 1);
  assert.equal((await webhook(purchaseEvent('t10'))).status, 200);
  assert.equal(await credits(), 6);
});

test('the mobile apps cannot use the card gateway once store billing is on', async () => {
  const { api, user } = await store();
  const native = await api('POST', '/v1/payments/checkout', user.token, { packId: 'pack_5', currency: 'SAR', returnTo: 'native' });
  assert.equal(native.status, 403);
  assert.equal(native.body.error, 'store_billing_required');
  assert.equal((await api('POST', '/v1/payments/checkout', user.token, { packId: 'pack_5', currency: 'SAR' })).status, 403);
  assert.equal((await api('POST', '/v1/payments/checkout', user.token, { packId: 'pack_5', currency: 'SAR', returnTo: 'web' })).status, 201);
});

test('packs expose their store product, and sync needs a session', async () => {
  const { api } = await store();
  const { packs } = (await api('GET', '/v1/packs?currency=SAR')).body;
  assert.equal(packs.find((pack: { id: string }) => pack.id === 'pack_5').storeProductId, 'etlala_looks_5');
  assert.equal((await api('POST', '/v1/payments/store/sync')).status, 401);
});

test('deleting an account also removes the customer from RevenueCat and keeps the payment', async () => {
  const { buy, sync, api, user, ctx } = await store();
  buy('t11');
  await sync();
  assert.equal((await api('DELETE', '/v1/me', user.token, { password: 'correct horse' })).status, 204);
  assert.ok(deleted.includes(user.id));
  assert.equal(ctx.db.get<{ user_id: string | null }>('SELECT user_id FROM payments')!.user_id, null);
});

test('store endpoints are off when RevenueCat is not configured', async () => {
  const { api, newUser } = await setup();
  const { token } = await newUser();
  assert.equal((await api('POST', '/v1/payments/store/sync', token)).status, 404);
  assert.equal((await api('POST', '/webhooks/revenuecat', undefined, { event: {} })).status, 404);
  assert.equal((await api('POST', '/v1/payments/checkout', token, { packId: 'pack_5', currency: 'SAR' })).status, 201);
});

test('the billing migration keeps existing payments and credits', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const dir = join(import.meta.dirname, '..', 'src', 'db', 'migrations');
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(readFileSync(join(dir, '001_init.sql'), 'utf8'));
  raw.exec(`
    INSERT INTO currencies VALUES ('SAR', 2, 0.27, 'ر.س', 'SAR', 'ريال', 'Riyal', 1, 'now');
    INSERT INTO users (id, email, password_hash, created_at) VALUES ('u', 'a@b.test', 'h', 'now');
    INSERT INTO credit_packs (id, name_ar, name_en, credits) VALUES ('p', 'a', 'b', 5);
    INSERT INTO payments (id, user_id, pack_id, credits, amount_minor, currency, provider, status, created_at)
      VALUES ('pay', 'u', 'p', 5, 100, 'SAR', 'tap', 'paid', 'now');
    INSERT INTO credit_ledger (user_id, delta, reason, ref, created_at) VALUES ('u', 5, 'purchase', 'pay', 'now');
  `);
  raw.exec(readFileSync(join(dir, '002_store_billing.sql'), 'utf8'));
  const payment = raw.prepare('SELECT status, is_sandbox FROM payments').get();
  assert.deepEqual({ ...payment }, { status: 'paid', is_sandbox: 0 });
  assert.equal(raw.prepare('SELECT SUM(delta) AS n FROM credit_ledger').get()!.n, 5);
  raw.close();
});
