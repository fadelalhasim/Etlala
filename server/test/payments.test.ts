import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { setup } from './helpers.ts';

const SECRET = 'sk_test_fake_key';

interface FakeCharge {
  id: string;
  status: string;
  amount: number;
  currency: string;
  reference: { order: string; gateway: string; payment: string };
  transaction: { url: string; created: string };
}

/** A local stand-in for api.tap.company that follows its documented responses. */
function fakeTap() {
  const charges = new Map<string, FakeCharge>();
  const requests: { method: string; auth?: string; body?: Record<string, unknown> }[] = [];
  const server = createServer((request, response) => {
    let raw = '';
    request.on('data', (chunk) => (raw += chunk));
    request.on('end', () => {
      const body = raw ? JSON.parse(raw) : undefined;
      requests.push({ method: request.method!, auth: request.headers.authorization, body });
      response.setHeader('content-type', 'application/json');
      if (request.method === 'POST' && request.url === '/charges') {
        const id = `chg_${charges.size + 1}`;
        const charge: FakeCharge = {
          id,
          status: 'INITIATED',
          amount: body.amount,
          currency: body.currency,
          reference: { order: body.reference.order, gateway: '123', payment: '456' },
          transaction: { url: `https://checkout.example.test/${id}`, created: '1700000000000' },
        };
        charges.set(id, charge);
        return response.end(JSON.stringify(charge));
      }
      const charge = charges.get(request.url!.replace('/charges/', ''));
      response.statusCode = charge ? 200 : 404;
      response.end(JSON.stringify(charge ?? { error: 'not found' }));
    });
  });
  return { server, charges, requests };
}

const tap = fakeTap();
await new Promise<void>((resolve) => tap.server.listen(0, '127.0.0.1', resolve));
const apiBase = `http://127.0.0.1:${(tap.server.address() as AddressInfo).port}`;
after(() => tap.server.close());

const tapEnv = { PAYMENT_PROVIDER: 'tap', TAP_SECRET_KEY: SECRET, TAP_API_BASE: apiBase };

function sign(charge: FakeCharge, decimals = 2) {
  const text = `x_id${charge.id}x_amount${charge.amount.toFixed(decimals)}x_currency${charge.currency}`
    + `x_gateway_reference${charge.reference.gateway}x_payment_reference${charge.reference.payment}`
    + `x_status${charge.status}x_created${charge.transaction.created}`;
  return createHmac('sha256', SECRET).update(text).digest('hex');
}

async function tapCheckout(currency = 'SAR') {
  const context = await setup(tapEnv);
  const user = await context.newUser();
  const checkout = await context.api('POST', '/v1/payments/checkout', user.token, { packId: 'pack_5', currency });
  const ref = context.ctx.db.get<{ provider_ref: string }>('SELECT provider_ref FROM payments WHERE id = ?', checkout.body.paymentId)!.provider_ref;
  return { ...context, user, checkout, charge: tap.charges.get(ref)! };
}

const credits = async (context: Awaited<ReturnType<typeof tapCheckout>>) =>
  (await context.api('GET', '/v1/me', context.user.token)).body.credits as number;

test('the charge sent to Tap uses our price and hosted page', async () => {
  const { checkout, ctx } = await tapCheckout();
  assert.equal(checkout.status, 201);
  assert.match(checkout.body.url, /^https:\/\/checkout\.example\.test\//);

  const sent = tap.requests.at(-1)!;
  assert.equal(sent.auth, `Bearer ${SECRET}`);
  const expected = ctx.db.get<{ amount_minor: number }>(`SELECT amount_minor FROM pack_prices WHERE pack_id = 'pack_5' AND currency = 'SAR'`)!;
  assert.equal(sent.body!.amount, expected.amount_minor / 100);
  assert.deepEqual(sent.body!.source, { id: 'src_all' });
  assert.match((sent.body!.redirect as { url: string }).url, /\/payments\/return\//);
  assert.match((sent.body!.post as { url: string }).url, /\/webhooks\/tap$/);
});

test('the client cannot set the price', async () => {
  const { api, newUser, ctx } = await setup(tapEnv);
  const { token } = await newUser();
  const response = await api('POST', '/v1/payments/checkout', token, {
    packId: 'pack_5', currency: 'SAR', amount: 1, amount_minor: 1, credits: 1000,
  });
  assert.equal(response.status, 201);

  const price = ctx.db.get<{ amount_minor: number }>(`SELECT amount_minor FROM pack_prices WHERE pack_id = 'pack_5' AND currency = 'SAR'`)!;
  assert.equal(tap.requests.at(-1)!.body!.amount, price.amount_minor / 100, 'Tap receives our price');
  const payment = ctx.db.get<{ amount_minor: number; credits: number }>('SELECT amount_minor, credits FROM payments WHERE id = ?', response.body.paymentId)!;
  assert.deepEqual({ ...payment }, { amount_minor: price.amount_minor, credits: 5 });
});

test('a captured charge grants credits exactly once, however many signals arrive', async () => {
  const context = await tapCheckout();
  const { charge, api, checkout, user } = context;
  assert.equal(await credits(context), 1);

  charge.status = 'CAPTURED';
  const webhook = await api('POST', '/webhooks/tap', undefined, charge, { hashstring: sign(charge) });
  assert.equal(webhook.status, 200);
  assert.equal(await credits(context), 6);

  // A retried webhook, the browser return and app polling must not add more.
  await api('POST', '/webhooks/tap', undefined, charge, { hashstring: sign(charge) });
  await api('GET', `/payments/return/${checkout.body.paymentId}`);
  const polled = await api('GET', `/v1/payments/${checkout.body.paymentId}`, user.token);
  assert.equal(polled.body.status, 'paid');
  assert.equal(await credits(context), 6);
});

test('a forged webhook is rejected and grants nothing', async () => {
  const context = await tapCheckout();
  const { charge, api } = context;
  const forged = { ...charge, status: 'CAPTURED' };
  const response = await api('POST', '/webhooks/tap', undefined, forged, { hashstring: 'deadbeef'.repeat(8) });
  assert.equal(response.status, 401);
  assert.equal((await api('POST', '/webhooks/tap', undefined, forged)).status, 401);
  assert.equal(await credits(context), 1);
});

test('a correctly signed webhook still cannot override what Tap reports', async () => {
  const context = await tapCheckout();
  const { charge, api, checkout, ctx } = context;
  // Signed as captured, but Tap's own record still says the charge is unpaid.
  const claimed = { ...charge, status: 'CAPTURED' };
  assert.equal((await api('POST', '/webhooks/tap', undefined, claimed, { hashstring: sign(claimed) })).status, 200);
  assert.equal(await credits(context), 1);
  const row = ctx.db.get<{ status: string }>('SELECT status FROM payments WHERE id = ?', checkout.body.paymentId)!;
  assert.equal(row.status, 'pending');
});

test('a paid amount that differs from our price is flagged, not credited', async () => {
  const context = await tapCheckout();
  const { charge, api, checkout, user, ctx } = context;
  charge.status = 'CAPTURED';
  charge.amount = 0.1;
  const polled = await api('GET', `/v1/payments/${checkout.body.paymentId}`, user.token);
  assert.equal(polled.body.status, 'mismatch');
  assert.equal(await credits(context), 1);
  assert.equal(ctx.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM payments WHERE status = 'mismatch'`)!.n, 1);
});

test('three-decimal currencies verify correctly', async () => {
  const context = await tapCheckout('KWD');
  const { charge, api } = context;
  charge.status = 'CAPTURED';
  const webhook = await api('POST', '/webhooks/tap', undefined, charge, { hashstring: sign(charge, 3) });
  assert.equal(webhook.status, 200);
  assert.equal(await credits(context), 6);
});

test('declined charges stay unpaid and a later capture still counts', async () => {
  const context = await tapCheckout();
  const { charge, api, checkout, user } = context;
  charge.status = 'DECLINED';
  assert.equal((await api('GET', `/v1/payments/${checkout.body.paymentId}`, user.token)).body.status, 'failed');
  assert.equal(await credits(context), 1);
  charge.status = 'CAPTURED';
  assert.equal((await api('GET', `/v1/payments/${checkout.body.paymentId}`, user.token)).body.status, 'paid');
  assert.equal(await credits(context), 6);
});

test('a gateway outage fails cleanly', async () => {
  const context = await setup({ ...tapEnv, TAP_API_BASE: 'http://127.0.0.1:9' });
  const { token } = await context.newUser();
  const error = console.error;
  console.error = () => {};
  const response = await context.api('POST', '/v1/payments/checkout', token, { packId: 'pack_1', currency: 'SAR' });
  console.error = error;
  assert.equal(response.status, 502);
  assert.equal(response.body.error, 'payment_unavailable');
});

test('development payments: pay and cancel both work, and the page is absent with a real gateway', async () => {
  const { api, app, newUser } = await setup();
  const { token } = await newUser();

  const paid = await api('POST', '/v1/payments/checkout', token, { packId: 'pack_5', currency: 'SAR', returnTo: 'web' });
  assert.match((await api('GET', `/mock-pay/${paid.body.paymentId}`)).body, /Test page/);
  // Sent the way a browser submits the page's form.
  const done = await app.inject({
    method: 'POST', url: `/mock-pay/${paid.body.paymentId}/CAPTURED`, payload: '',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
  });
  assert.equal(done.statusCode, 303);
  const back = await api('GET', done.headers.location as string);
  assert.equal(back.status, 302);
  assert.match(back.headers.location as string, /\/payment-result\?id=/);
  assert.equal((await api('GET', '/v1/me', token)).body.credits, 6);

  const cancelled = await api('POST', '/v1/payments/checkout', token, { packId: 'pack_5', currency: 'SAR' });
  await app.inject({ method: 'POST', url: `/mock-pay/${cancelled.body.paymentId}/CANCELLED` });
  assert.equal((await api('GET', `/v1/payments/${cancelled.body.paymentId}`, token)).body.status, 'failed');
  assert.equal((await api('GET', '/v1/me', token)).body.credits, 6);

  const real = await setup(tapEnv);
  assert.equal((await real.api('GET', '/mock-pay/anything')).status, 404);
});
