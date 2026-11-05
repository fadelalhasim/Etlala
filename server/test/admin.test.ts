import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importProducts, parsePrice, detectCategory, detectColor } from '../src/services/importer.ts';
import { setup } from './helpers.ts';

const PRODUCT = {
  store_id: 'demo-store', section: 'women', category: 'dress', name_ar: 'فستان', name_en: 'Dress', brand: 'B', price: 150,
  currency: 'SAR', color: 'navy', silhouette: 'a_line', length: 'midi', formality: 3, occasions: ['work'], modest: false,
  image_url: 'https://cdn.example.test/a.jpg', buy_url: 'https://store.example.test/a', status: 'active',
};

async function admin() {
  const context = await setup();
  const cookie = await context.adminCookie();
  const call = async (method: string, url: string, payload?: object) => {
    const response = await context.app.inject({ method: method as 'GET', url, payload, headers: { cookie } });
    return { status: response.statusCode, body: response.json() };
  };
  return { ...context, call };
}

test('the admin API is closed to everyone but signed-in admins', async () => {
  const { app, newUser, api, adminCookie } = await setup();
  const paths = ['overview', 'products', 'users', 'payments', 'stores', 'settings', 'packs', 'currencies'];
  for (const path of paths) {
    assert.equal((await app.inject({ url: `/admin/api/${path}` })).statusCode, 401, path);
  }
  // A customer's token is not an admin session, even in the admin cookie.
  const { token } = await newUser();
  const asCookie = await app.inject({ url: '/admin/api/overview', headers: { cookie: `admin_session=${token}` } });
  assert.equal(asCookie.statusCode, 401);
  assert.equal((await api('POST', '/admin/api/login', undefined, { email: 'x@example.test', password: 'y' })).status, 401);

  const cookie = await adminCookie();
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
});

test('an admin session cannot be used as a customer token', async () => {
  const { api, adminCookie } = await setup();
  const cookie = await adminCookie();
  const token = cookie.match(/admin_session=([^;]+)/)![1];
  assert.equal((await api('GET', '/v1/me', token)).status, 401);
});

test('products: create, validate and hide', async () => {
  const { call } = await admin();
  const created = await call('POST', '/admin/api/products', PRODUCT);
  assert.equal(created.status, 201);

  assert.equal((await call('POST', '/admin/api/products', { ...PRODUCT, buy_url: 'javascript:alert(1)' })).body.error, 'invalid_buy_url');
  assert.equal((await call('POST', '/admin/api/products', { ...PRODUCT, color: 'plaid' })).body.error, 'invalid_color');
  assert.equal((await call('POST', '/admin/api/products', { ...PRODUCT, occasions: [] })).body.error, 'occasions_required');

  const updated = await call('PUT', `/admin/api/products/${created.body.id}`, { ...PRODUCT, price: 99, status: 'hidden' });
  assert.equal(updated.status, 200);
  const list = await call('GET', '/admin/api/products?q=Dress&status=hidden');
  assert.equal(list.body.total, 1);
  assert.equal(list.body.products[0].price, 99);
});

test('hidden products disappear from new looks', async () => {
  const { call, ctx, api, newUser } = await admin();
  const ids = ctx.db.all<{ id: string }>(`SELECT id FROM products WHERE category = 'shoes' AND section = 'women'`).map((row) => row.id);
  assert.equal((await call('POST', '/admin/api/products/bulk', { ids, status: 'hidden' })).body.updated, ids.length);
  const { token } = await newUser();
  const response = await api('POST', '/v1/looks', token, { occasion: 'work', budget: 5000, currency: 'SAR' });
  assert.equal(response.status, 422, 'a look cannot be built without shoes');
});

test('the customer list never includes body measurements', async () => {
  const { call, newUser } = await admin();
  await newUser();
  const { body } = await call('GET', '/admin/api/users');
  const text = JSON.stringify(body);
  for (const field of ['height', 'weight', 'skin', 'body_shape', 'password']) assert.ok(!text.includes(field), field);
});

test('admins can change prices, free credits and grant credits', async () => {
  const { call, api, newUser } = await admin();
  const packs = (await call('GET', '/admin/api/packs')).body.packs;
  const pack = packs.find((candidate: { id: string }) => candidate.id === 'pack_5');
  await call('PUT', '/admin/api/packs/pack_5', { ...pack, prices: { SAR: 49.5 } });
  const priced = (await api('GET', '/v1/packs?currency=SAR')).body.packs.find((candidate: { id: string }) => candidate.id === 'pack_5');
  assert.equal(priced.amountMinor, 4950);

  await call('PUT', '/admin/api/settings', { free_credits: 3 });
  const { token, id } = await newUser();
  assert.equal((await api('GET', '/v1/me', token)).body.credits, 3);

  await call('POST', `/admin/api/users/${id}/credits`, { delta: 2 });
  assert.equal((await api('GET', '/v1/me', token)).body.credits, 5);
});

test('overview reports activity and clearing demo data removes it all', async () => {
  const { call, api, newUser, ctx } = await admin();
  const { token } = await newUser();
  await api('POST', '/v1/looks', token, { occasion: 'work', budget: 3000, currency: 'SAR' });

  const overview = (await call('GET', '/admin/api/overview')).body;
  assert.equal(overview.users, 1);
  assert.equal(overview.looks, 1);
  assert.equal(overview.hasDemoData, true);
  assert.ok(overview.products.active > 150);

  const cleared = await call('POST', '/admin/api/demo/clear');
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body.looks, 1);
  assert.equal(ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM products')!.n, 0);
  assert.equal(ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM stores')!.n, 0);
  assert.equal((await call('GET', '/admin/api/overview')).body.hasDemoData, false);
  assert.equal((await api('GET', '/v1/me', token)).status, 200, 'customers stay');
});

test('affiliate templates and feed links are validated', async () => {
  const { call } = await admin();
  const store = { name_ar: 'م', name_en: 'S', active: true };
  assert.equal((await call('POST', '/admin/api/stores', { ...store, affiliate_template: 'https://x.test' })).body.error, 'invalid_affiliate_template');
  assert.equal((await call('POST', '/admin/api/stores', { ...store, feed_url: 'http://x.test/f.csv' })).body.error, 'invalid_feed_url');
  assert.equal((await call('POST', '/admin/api/stores', { ...store, affiliate_template: 'https://x.test?u={url}' })).status, 201);
});

const FEED = `id,title,brand,gender,product_type,price,color,image_link,link,availability
A1,Navy Wrap Dress,Acme,female,Dresses,199.00 SAR,Navy,https://cdn.example.test/1.jpg,https://shop.example.test/1,in stock
A2,Mystery Item,Acme,,Things,50 SAR,,https://cdn.example.test/2.jpg,https://shop.example.test/2,in stock
A3,Bad Price,Acme,female,Dresses,free,Red,https://cdn.example.test/3.jpg,https://shop.example.test/3,in stock
A4,Bad Link,Acme,female,Dresses,10 SAR,Red,https://cdn.example.test/4.jpg,javascript:alert(1),in stock
A5,Sold Out Skirt,Acme,female,Skirts,120 SAR,Red,https://cdn.example.test/5.jpg,https://shop.example.test/5,out of stock
`;

test('feed import: unfinished products wait for review and bad rows are reported', async () => {
  const { ctx, call } = await admin();
  const report = importProducts(ctx, 'demo-store', FEED, 'feed.csv');
  assert.equal(report.created, 3);
  assert.equal(report.inReview, 2, 'A1 has no occasion yet, A2 has almost nothing');
  assert.equal(report.hidden, 1);
  assert.deepEqual(report.errors.map((error) => error.reason), ['invalid_price', 'invalid_buy_url']);

  const dress = ctx.db.get<{ id: string; status: string; category: string; color: string; section: string; price_minor: number; review_notes: string }>(
    `SELECT * FROM products WHERE external_id = 'A1'`,
  )!;
  assert.equal(dress.status, 'review');
  assert.equal(dress.category, 'dress');
  assert.equal(dress.color, 'navy');
  assert.equal(dress.section, 'women');
  assert.equal(dress.price_minor, 19900);
  assert.match(dress.review_notes, /occasions/);

  // Approving without a color or category is refused, so bad data cannot go live.
  const mystery = ctx.db.get<{ id: string }>(`SELECT id FROM products WHERE external_id = 'A2'`)!;
  const bulk = await call('POST', '/admin/api/products/bulk', { ids: [dress.id, mystery.id], status: 'active', occasions: ['work'] });
  assert.equal(bulk.body.updated, 1);
  assert.deepEqual(bulk.body.skipped, [mystery.id]);
  assert.equal(ctx.db.get<{ status: string }>('SELECT status FROM products WHERE id = ?', dress.id)!.status, 'active');
});

test('feed import: a re-import refreshes store facts and keeps the team\'s tags', async () => {
  const { ctx, call } = await admin();
  importProducts(ctx, 'demo-store', FEED, 'feed.csv');
  const { id } = ctx.db.get<{ id: string }>(`SELECT id FROM products WHERE external_id = 'A1'`)!;
  await call('POST', '/admin/api/products/bulk', { ids: [id], status: 'active', occasions: ['eid'] });

  const update = FEED.replace('199.00 SAR', '149.00 SAR').replace('Sold Out Skirt,Acme,female,Skirts,120 SAR,Red,https://cdn.example.test/5.jpg,https://shop.example.test/5,out of stock', 'Sold Out Skirt,Acme,female,Skirts,120 SAR,Red,https://cdn.example.test/5.jpg,https://shop.example.test/5,in stock');
  const report = importProducts(ctx, 'demo-store', update, 'feed.csv');
  assert.equal(report.created, 0);
  assert.equal(report.updated, 3);

  const dress = ctx.db.get<{ price_minor: number; occasions: string; status: string }>('SELECT * FROM products WHERE id = ?', id)!;
  assert.equal(dress.price_minor, 14900);
  assert.equal(dress.occasions, '["eid"]');
  assert.equal(dress.status, 'active');
  assert.equal(ctx.db.get<{ status: string }>(`SELECT status FROM products WHERE external_id = 'A5'`)!.status, 'active', 'back in stock');

  const sold = update.replace('in stock\nA2', 'out of stock\nA2');
  importProducts(ctx, 'demo-store', sold, 'feed.csv');
  assert.equal(ctx.db.get<{ status: string }>('SELECT status FROM products WHERE id = ?', id)!.status, 'hidden');
});

test('feed import: missing products can be hidden', async () => {
  const { ctx, call } = await admin();
  importProducts(ctx, 'demo-store', FEED, 'feed.csv');
  const { id } = ctx.db.get<{ id: string }>(`SELECT id FROM products WHERE external_id = 'A1'`)!;
  await call('POST', '/admin/api/products/bulk', { ids: [id], status: 'active', occasions: ['eid'] });
  const withoutDress = FEED.split('\n').filter((line) => !line.startsWith('A1')).join('\n');
  const report = importProducts(ctx, 'demo-store', withoutDress, 'feed.csv', { hideMissing: true });
  assert.equal(report.hidden, 1);
  assert.equal(ctx.db.get<{ status: string }>('SELECT status FROM products WHERE id = ?', id)!.status, 'hidden');
});

test('feed import through the admin upload endpoint', async () => {
  const { app, adminCookie } = await setup();
  const cookie = await adminCookie();
  const boundary = 'testboundary';
  const part = (name: string, value: string) => `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;
  const payload = part('storeId', 'demo-store')
    + `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="feed.csv"\r\nContent-Type: text/csv\r\n\r\n${FEED}\r\n--${boundary}--\r\n`;
  const response = await app.inject({
    method: 'POST', url: '/admin/api/import', payload,
    headers: { cookie, 'content-type': `multipart/form-data; boundary=${boundary}` },
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().created, 3);
});

test('reading feed values', () => {
  assert.deepEqual(parsePrice('199.00 SAR'), { amount: 199, currency: 'SAR' });
  assert.deepEqual(parsePrice('SAR 1,250'), { amount: 1250, currency: 'SAR' });
  assert.equal(parsePrice('free'), null);
  assert.equal(detectCategory('Shirt Dress'), 'dress');
  assert.equal(detectCategory('فستان سهرة'), 'dress');
  assert.equal(detectCategory('عباية سوداء'), 'abaya');
  assert.equal(detectColor('Navy Blue'), 'navy');
  assert.equal(detectColor('أزرق'), 'blue');
  assert.equal(detectColor('light blue'), 'sky');
});
