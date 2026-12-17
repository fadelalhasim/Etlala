import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { PROFILE, setup } from './helpers.ts';

const LOOK = { occasion: 'work', budget: 3000, currency: 'SAR' };

test('a new customer gets the free credit, spends it on a look, then must pay', async () => {
  const { api, newUser } = await setup();
  const { token } = await newUser();

  const before = await api('GET', '/v1/me', token);
  assert.equal(before.body.credits, 1);

  const look = await api('POST', '/v1/looks', token, LOOK);
  assert.equal(look.status, 201);
  assert.ok(look.body.items.length >= 3);
  assert.ok(look.body.totalMinor <= 300_000);
  assert.equal(look.body.reasons.find((reason: { key: string }) => reason.key === 'body').ar.length > 0, true);
  assert.match(look.body.items[0].buyUrl, /\/r\/.+\?l=/);

  assert.equal((await api('GET', '/v1/me', token)).body.credits, 0);

  const blocked = await api('POST', '/v1/looks', token, LOOK);
  assert.equal(blocked.status, 402);
  assert.equal(blocked.body.error, 'no_credits');
});

test('no credit is spent when no look can be built', async () => {
  const { api, newUser } = await setup();
  const { token } = await newUser();
  const response = await api('POST', '/v1/looks', token, { ...LOOK, budget: 1 });
  assert.equal(response.status, 422);
  assert.equal(response.body.error, 'no_look');
  assert.ok(response.body.minBudgetMinor > 100);
  assert.equal((await api('GET', '/v1/me', token)).body.credits, 1);
});

test('looks need a profile, and budgets work in other currencies', async () => {
  const { api, newUser } = await setup();
  const { token } = await newUser(false);
  assert.equal((await api('POST', '/v1/looks', token, LOOK)).status, 409);

  await api('PUT', '/v1/me/profile', token, PROFILE);
  // KWD has three decimals and a very different value from the SAR catalog.
  const response = await api('POST', '/v1/looks', token, { occasion: 'work', budget: 250, currency: 'KWD' });
  assert.equal(response.status, 201);
  assert.equal(response.body.currency, 'KWD');
  assert.ok(response.body.totalMinor <= 250_000);
});

test('profile input is validated', async () => {
  const { api, newUser } = await setup();
  const { token } = await newUser(false);
  const put = (changes: object) => api('PUT', '/v1/me/profile', token, { ...PROFILE, ...changes });
  assert.equal((await put({ heightCm: 20 })).status, 400);
  assert.equal((await put({ skinDepth: 9 })).status, 400);
  assert.equal((await put({ section: 'men', bodyShape: 'hourglass' })).status, 400);
  assert.equal((await put({})).status, 200);
});

test('customers cannot reach each other\'s data', async () => {
  const { api, newUser } = await setup();
  const alice = await newUser();
  const bob = await newUser();
  const look = await api('POST', '/v1/looks', alice.token, LOOK);
  assert.equal((await api('GET', `/v1/looks/${look.body.id}`, bob.token)).status, 404);
  assert.equal((await api('DELETE', `/v1/looks/${look.body.id}`, bob.token)).status, 404);

  const checkout = await api('POST', '/v1/payments/checkout', alice.token, { packId: 'pack_5', currency: 'SAR' });
  assert.equal((await api('GET', `/v1/payments/${checkout.body.paymentId}`, bob.token)).status, 404);
  assert.equal((await api('GET', '/v1/me')).status, 401);
  assert.equal((await api('GET', '/v1/me', 'not-a-token')).status, 401);
});

test('swapping stays within the alternatives and the budget, and can be undone', async () => {
  const { api, newUser } = await setup();
  const { token } = await newUser();
  const look = (await api('POST', '/v1/looks', token, LOOK)).body;
  const item = look.items.find((candidate: { alternatives: unknown[] }) => candidate.alternatives.length > 0);
  const replacement = item.alternatives[0];

  const swapped = await api('POST', `/v1/looks/${look.id}/swap`, token, { slot: item.slot, productId: replacement.productId });
  assert.equal(swapped.status, 200);
  const updated = swapped.body.items.find((candidate: { slot: string }) => candidate.slot === item.slot);
  assert.equal(updated.productId, replacement.productId);
  assert.equal(swapped.body.totalMinor, look.totalMinor - item.priceMinor + replacement.priceMinor);
  assert.ok(updated.alternatives.some((alternative: { productId: string }) => alternative.productId === item.productId));

  const invalid = await api('POST', `/v1/looks/${look.id}/swap`, token, { slot: item.slot, productId: 'demo-0-navy-nope' });
  assert.equal(invalid.status, 400);
  assert.equal((await api('GET', '/v1/me', token)).body.credits, 0, 'swaps are free and do not refund');
});

test('swapping the main piece updates the color named in the explanation', async () => {
  const { api, newUser } = await setup();
  const { token } = await newUser();
  const look = (await api('POST', '/v1/looks', token, LOOK)).body;
  const main = look.items[0];
  const replacement = main.alternatives.find((option: { color: string }) => option.color !== main.color);
  assert.ok(replacement, 'needs an alternative in another color');
  const swapped = (await api('POST', `/v1/looks/${look.id}/swap`, token, { slot: main.slot, productId: replacement.productId })).body;
  const before = look.reasons.find((reason: { key: string }) => reason.key === 'skin').en;
  const after = swapped.reasons.find((reason: { key: string }) => reason.key === 'skin').en;
  assert.notEqual(after, before);
  assert.ok(!after.toLowerCase().startsWith(main.color));
});

test('buy links count the click and add the affiliate tag', async () => {
  const { ctx, api, newUser } = await setup();
  const { token } = await newUser();
  ctx.db.run(`UPDATE stores SET affiliate_template = 'https://aff.example.test/?u={encoded_url}&id=42'`);
  const look = (await api('POST', '/v1/looks', token, LOOK)).body;
  const path = new URL(look.items[0].buyUrl).pathname + new URL(look.items[0].buyUrl).search;
  const response = await api('GET', path);
  assert.equal(response.status, 302);
  assert.match(response.headers.location as string, /^https:\/\/aff\.example\.test\/\?u=https%3A%2F%2Fexample\.com/);
  assert.equal(ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM clicks')!.n, 1);
  const click = ctx.db.get<{ look_id: string }>('SELECT look_id FROM clicks')!;
  assert.equal(click.look_id, look.id);
});

test('passwords: wrong logins fail, resets work once and end old sessions', async () => {
  const { ctx, api, newUser } = await setup();
  const mails: string[] = [];
  ctx.mailer = async (mail) => void mails.push(mail.text);
  const { email, token } = await newUser();

  assert.equal((await api('POST', '/v1/auth/login', undefined, { email, password: 'wrong' })).status, 401);
  assert.equal((await api('POST', '/v1/auth/login', undefined, { email: 'nobody@example.test', password: 'wrong' })).status, 401);
  assert.equal((await api('POST', '/v1/auth/login', undefined, { email, password: 'correct horse' })).status, 200);
  assert.equal((await api('POST', '/v1/auth/register', undefined, { email, password: 'correct horse' })).status, 409);

  assert.equal((await api('POST', '/v1/auth/forgot', undefined, { email: 'nobody@example.test' })).status, 200);
  assert.equal(mails.length, 0);
  await api('POST', '/v1/auth/forgot', undefined, { email });
  const code = mails[0].match(/\d{6}/)![0];
  const wrong = code === '000000' ? '000001' : '000000';

  assert.equal((await api('POST', '/v1/auth/reset', undefined, { email, code: wrong, password: 'new password' })).status, 400);
  const reset = await api('POST', '/v1/auth/reset', undefined, { email, code, password: 'new password' });
  assert.equal(reset.status, 200);
  assert.equal((await api('GET', '/v1/me', token)).status, 401, 'the old session ended');
  assert.equal((await api('GET', '/v1/me', reset.body.token)).status, 200);
  assert.equal((await api('POST', '/v1/auth/reset', undefined, { email, code, password: 'again again' })).status, 400);
});

test('reset codes lock after repeated wrong guesses', async () => {
  const { ctx, api, newUser } = await setup();
  const mails: string[] = [];
  ctx.mailer = async (mail) => void mails.push(mail.text);
  const { email } = await newUser();
  await api('POST', '/v1/auth/forgot', undefined, { email });
  const code = mails[0].match(/\d{6}/)![0];
  const wrong = code === '000000' ? '000001' : '000000';
  for (let i = 0; i < 5; i++) await api('POST', '/v1/auth/reset', undefined, { email, code: wrong, password: 'new password' });
  assert.equal((await api('POST', '/v1/auth/reset', undefined, { email, code, password: 'new password' })).status, 400);
});

test('sign-in attempts are rate limited', async () => {
  const { api } = await setup({ AUTH_RATE_LIMIT: '3' });
  const attempt = () => api('POST', '/v1/auth/login', undefined, { email: 'a@example.test', password: 'x' });
  await attempt();
  await attempt();
  await attempt();
  const limited = await attempt();
  assert.equal(limited.status, 429);
  assert.equal(limited.body.error, 'rate_limited');
});

test('deleting an account removes personal data but keeps payment records', async () => {
  const { ctx, api, app, newUser } = await setup();
  const { token, id } = await newUser();
  await api('POST', '/v1/looks', token, LOOK);
  const checkout = await api('POST', '/v1/payments/checkout', token, { packId: 'pack_1', currency: 'SAR' });
  await app.inject({ method: 'POST', url: `/mock-pay/${checkout.body.paymentId}/CAPTURED` });
  await api('GET', `/v1/payments/${checkout.body.paymentId}`, token);

  assert.equal((await api('DELETE', '/v1/me', token, { password: 'wrong' })).status, 401);
  assert.equal((await api('DELETE', '/v1/me', token, { password: 'correct horse' })).status, 204);

  const count = (table: string) => ctx.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`, id)!.n;
  for (const table of ['profiles', 'looks', 'credit_ledger']) assert.equal(count(table), 0, table);
  assert.equal(ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM users WHERE id = ?', id)!.n, 0);

  const payment = ctx.db.get<{ user_id: string | null; status: string }>('SELECT user_id, status FROM payments')!;
  assert.deepEqual({ ...payment }, { user_id: null, status: 'paid' });
  assert.equal((await api('GET', '/v1/me', token)).status, 401);
});

test('unsafe production settings stop the server from starting', () => {
  const base = { NODE_ENV: 'production', JWT_SECRET: 'y'.repeat(40), PUBLIC_URL: 'https://api.example.test', RESEND_API_KEY: 'k', MAIL_FROM: 'a@example.test', REVENUECAT_SECRET_KEY: 'sk_rc', REVENUECAT_WEBHOOK_AUTH: 'w'.repeat(24) };
  assert.throws(() => loadConfig({ ...base, PAYMENT_PROVIDER: 'mock' } as NodeJS.ProcessEnv), /mock/);
  assert.throws(() => loadConfig({ ...base, TAP_SECRET_KEY: 'sk_test_123' } as NodeJS.ProcessEnv), /test key/);
  assert.throws(() => loadConfig({ ...base, TAP_SECRET_KEY: 'sk_live_1', JWT_SECRET: 'short' } as NodeJS.ProcessEnv), /JWT_SECRET/);
  assert.throws(() => loadConfig({ ...base, TAP_SECRET_KEY: 'sk_live_1', PUBLIC_URL: 'http://x.test' } as NodeJS.ProcessEnv), /https/);
  assert.throws(() => loadConfig({ ...base, TAP_SECRET_KEY: 'sk_live_1', REVENUECAT_SECRET_KEY: '' } as NodeJS.ProcessEnv), /REVENUECAT_SECRET_KEY/);
  assert.throws(() => loadConfig({ ...base, TAP_SECRET_KEY: 'sk_live_1', REVENUECAT_WEBHOOK_AUTH: 'short' } as NodeJS.ProcessEnv), /WEBHOOK_AUTH/);
  assert.equal(loadConfig({ ...base, TAP_SECRET_KEY: 'sk_live_1' } as NodeJS.ProcessEnv).payment.provider, 'tap');
});

test('a host that names its own address needs no PUBLIC_URL', () => {
  const site = { NODE_ENV: 'production', SITE_ONLY: '1', JWT_SECRET: 'y'.repeat(40) } as NodeJS.ProcessEnv;
  assert.equal(loadConfig({ ...site, RENDER_EXTERNAL_URL: 'https://shops.onrender.com' }).publicUrl, 'https://shops.onrender.com');
  assert.equal(loadConfig({ ...site, RAILWAY_PUBLIC_DOMAIN: 'shops.up.railway.app' }).publicUrl, 'https://shops.up.railway.app');
  assert.equal(loadConfig({ ...site, PUBLIC_URL: 'https://shops.example', RENDER_EXTERNAL_URL: 'https://x.onrender.com' }).publicUrl, 'https://shops.example');
  assert.throws(() => loadConfig(site), /PUBLIC_URL/);
});
