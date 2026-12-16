import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { framePath } from '../src/routes/rentals.ts';
import { shareTags } from '../src/routes/share.ts';
import { setup } from './helpers.ts';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

/** A multipart body with one picture per frame, in order. */
function frames(files: Buffer[]) {
  const boundary = 'frames-boundary';
  const parts = files.map((data, i) => Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="frame"; filename="${i}.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
    data,
    Buffer.from('\r\n'),
  ]));
  return { payload: Buffer.concat([...parts, Buffer.from(`--${boundary}--\r\n`)]), type: `multipart/form-data; boundary=${boundary}` };
}

/** The platform with its owner signed in, able to open shops and sign in as their staff. */
async function platform() {
  const context = await setup();
  const ownerCookie = await context.adminCookie();
  const as = (cookie: string, shopId?: string) => (method: string, url: string, payload?: unknown) =>
    context.api(method, `/admin/api${url}`, undefined, payload, { cookie, ...(shopId ? { 'x-shop-id': shopId } : {}) });
  const owner = as(ownerCookie);

  const openShop = async (slug: string, name = 'دار العروس', kind = 'rental') => {
    const email = `${slug}@example.test`;
    const created = await owner('POST', '/shops', { name, slug, kind, email, password: 'shop-password' });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const login = await context.app.inject({ method: 'POST', url: '/admin/api/login', payload: { email, password: 'shop-password' } });
    const cookie = login.headers['set-cookie'] as string;
    const staff = as(cookie);
    const upload = (id: string, files: Buffer[]) => {
      const body = frames(files);
      return context.app.inject({ method: 'POST', url: `/admin/api/items/${id}/frames`, payload: body.payload, headers: { cookie, 'content-type': body.type } });
    };
    const addItem = async (name = 'فستان لؤلؤ') => {
      const { body } = await staff('POST', '/items', { category: 'زفاف', name, sizes: '38, 40', rent: 450, deposit: 300 });
      await upload(body.id, [JPEG, JPEG, JPEG]);
      return body.id as string;
    };
    /** The shop's settings as they are, with some changed. */
    const settings = async (changes: object) => {
      const { body } = await staff('GET', '/shop');
      return staff('PUT', '/shop', {
        name: body.name, whatsapp: body.whatsapp, address: body.address, email: body.email, currency: body.currency.code, rentDays: body.rentDays,
        color: body.look.color, font: body.look.font, tagline: body.look.tagline, categories: body.categories, modes: body.modes,
        optionsLabel: body.optionsLabel, ...changes,
      });
    };
    const logo = (data: Buffer) => context.app.inject({
      method: 'POST', url: '/admin/api/shop/logo', payload: Buffer.concat([
        Buffer.from('--b\r\nContent-Disposition: form-data; name="logo"; filename="logo.png"\r\nContent-Type: image/png\r\n\r\n'), data, Buffer.from('\r\n--b--\r\n'),
      ]), headers: { cookie, 'content-type': 'multipart/form-data; boundary=b' },
    });
    return { id: created.body.id as string, slug, staff, upload, addItem, settings, logo };
  };
  return { ...context, owner, as, ownerCookie, openShop };
}

test('an item shows on its shop page only once it has pictures', async () => {
  const { api, openShop } = await platform();
  const shop = await openShop('dar-alarous');
  const { status, body } = await shop.staff('POST', '/items', { category: 'سهرة', name: 'فستان سهرة', rent: 200 });
  assert.equal(status, 201);
  assert.equal((await api('GET', '/v1/shops/dar-alarous/items')).body.items.length, 0);

  assert.equal((await shop.upload(body.id, [JPEG, JPEG])).statusCode, 200);
  const [item] = (await api('GET', '/v1/shops/dar-alarous/items')).body.items;
  assert.equal(item.frames, 2);
  assert.equal(item.rent, 200);
  assert.equal(item.sale, null);
  assert.deepEqual(item.held, []);
  assert.equal((await api('GET', '/v1/shops/nowhere/items')).status, 404);
});

test('pictures are kept as files, replaced as a set and served for good', async () => {
  const { ctx, app, openShop } = await platform();
  const shop = await openShop('lulu');
  const id = await shop.addItem();
  const first = framePath(ctx.config.mediaDir, { id, version: 1 }, 0);
  assert.ok(existsSync(first));

  assert.equal((await shop.upload(id, [JPEG])).statusCode, 200);
  assert.ok(!existsSync(first), 'the old set is removed');
  const served = await app.inject({ method: 'GET', url: `/media/${id}/2/0.jpg` });
  assert.equal(served.statusCode, 200);
  assert.match(String(served.headers['cache-control']), /immutable/);
  assert.deepEqual(served.rawPayload, readFileSync(framePath(ctx.config.mediaDir, { id, version: 2 }, 0)));

  assert.equal((await shop.upload(id, [Buffer.from('not a picture')])).statusCode, 400);
  assert.equal((await shop.staff('GET', '/items')).body.items[0].frames, 1, 'a failed upload keeps the pictures');

  await shop.staff('DELETE', `/items/${id}`);
  assert.equal((await app.inject({ method: 'GET', url: `/media/${id}/2/0.jpg` })).statusCode, 404);
});

test('a full set of phone-sized pictures fits in one upload', async () => {
  const { openShop } = await platform();
  const shop = await openShop('suits');
  const { body } = await shop.staff('POST', '/items', { category: 'بدل', name: 'بدلة سوداء' });
  const big = Buffer.concat([JPEG, Buffer.alloc(400 * 1024, 7)]);
  const response = await shop.upload(body.id, Array.from({ length: 36 }, () => big));
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(JSON.parse(response.body).frames, 36);
  assert.equal((await shop.upload(body.id, Array.from({ length: 73 }, () => JPEG))).statusCode, 413);
});

test('a confirmed rental holds its days and blocks overlapping ones', async () => {
  const { api, openShop } = await platform();
  const shop = await openShop('dar-alarous');
  const id = await shop.addItem();
  const ask = (from: string, to: string) => api('POST', '/v1/reservations', undefined, { itemId: id, kind: 'rent', name: 'سلمى', phone: '+970599000000', from, to, size: '38' });

  assert.equal((await ask(day(10), day(12))).status, 201);
  assert.equal((await ask(day(11), day(13))).status, 201, 'unconfirmed requests do not hold days');
  const list = (await shop.staff('GET', '/reservations')).body.reservations;
  const first = list.find((row: { from_date: string }) => row.from_date === day(10));
  const later = list.find((row: { from_date: string }) => row.from_date === day(11));
  assert.equal((await shop.staff('GET', '/reservations/new')).body.count, 2);

  assert.equal((await shop.staff('PUT', `/reservations/${first.id}`, { status: 'confirmed' })).status, 200);
  assert.equal((await shop.staff('PUT', `/reservations/${later.id}`, { status: 'confirmed' })).status, 409);
  assert.equal((await ask(day(12), day(14))).status, 409);
  assert.equal((await ask(day(13), day(14))).status, 201);

  const [item] = (await api('GET', '/v1/shops/dar-alarous/items')).body.items;
  assert.deepEqual(item.held, [{ from: day(10), to: day(12) }]);
  assert.ok(!JSON.stringify(item).includes('سلمى'), 'customer details stay private');
});

test('rental dates must make sense', async () => {
  const { api, openShop } = await platform();
  const id = await (await openShop('dates')).addItem();
  const ask = (body: object) => api('POST', '/v1/reservations', undefined, { itemId: id, name: 'سلمى', phone: '0599000000', ...body });
  assert.equal((await ask({ kind: 'rent' })).status, 400);
  assert.equal((await ask({ kind: 'rent', from: day(-2), to: day(1) })).status, 400);
  assert.equal((await ask({ kind: 'rent', from: day(5), to: day(3) })).status, 400);
  assert.equal((await ask({ kind: 'rent', from: day(1), to: day(40) })).status, 400);
});

test('buying and fittings need no rental days', async () => {
  const { api, openShop } = await platform();
  const id = await (await openShop('fittings')).addItem();
  const ask = (body: object) => api('POST', '/v1/reservations', undefined, { itemId: id, name: 'سلمى', phone: '0599000000', ...body });
  assert.equal((await ask({ kind: 'buy' })).status, 201);
  assert.equal((await ask({ kind: 'fitting', from: day(2) })).status, 201);
  assert.equal((await ask({ kind: 'fitting', from: day(-1) })).status, 400);
});

test('a shop sets its own name, number and currency', async () => {
  const { ctx, api, openShop } = await platform();
  const shop = await openShop('nablus-bride', 'عروس نابلس');
  assert.equal((await api('GET', '/v1/shops/nablus-bride')).body.name, 'عروس نابلس');
  const saved = await shop.settings({ name: 'دار العروس', whatsapp: '+970599111222', address: 'نابلس', currency: 'JOD', rentDays: 4 });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const { body } = await api('GET', '/v1/shops/nablus-bride');
  assert.equal(body.name, 'دار العروس');
  assert.equal(body.currency.code, 'JOD');
  assert.equal(body.rentDays, 4);
  assert.equal(body.open, true);
  assert.equal((await shop.settings({ currency: 'XXX' })).status, 400);

  const id = await shop.addItem();
  const tags = shareTags(ctx, 'nablus-bride', { item: id });
  assert.match(tags, /فستان لؤلؤ \| دار العروس/);
  assert.match(tags, new RegExp(`/media/${id}/1/0\\.jpg`));
  assert.match(tags, /\/nablus-bride\?item=/);
});

test('each kind of shop starts with its own categories and requests', async () => {
  const { api, openShop } = await platform();
  const beauty = await openShop('glow', 'جلو', 'cosmetics');
  const { body } = await api('GET', '/v1/shops/glow');
  assert.ok(body.categories.includes('مكياج'));
  assert.deepEqual(body.modes, { rent: false, sell: true, fit: false });
  assert.equal(body.optionsLabel, 'الدرجات');

  assert.equal((await beauty.staff('POST', '/items', { category: 'زفاف', name: 'أحمر شفاه' })).status, 400, 'not one of its categories');
  const made = await beauty.staff('POST', '/items', { category: 'مكياج', name: 'أحمر شفاه', sale: 45, sizes: 'وردي، أحمر' });
  assert.equal(made.status, 201);
  await beauty.upload(made.body.id, [JPEG]);
  const ask = (more: object) => api('POST', '/v1/reservations', undefined, { itemId: made.body.id, name: 'ريم', phone: '0599000000', ...more });
  assert.equal((await ask({ kind: 'rent', from: day(2), to: day(3) })).status, 400, 'a cosmetics shop does not rent');
  assert.equal((await ask({ kind: 'fitting' })).status, 400);
  assert.equal((await ask({ kind: 'buy', quantity: 3, size: 'وردي' })).status, 201);
  const [order] = (await beauty.staff('GET', '/reservations')).body.reservations;
  assert.equal(order.quantity, 3);

  // A shop can change its categories, but not drop one that still holds pieces.
  assert.equal((await beauty.settings({ categories: ['عطور'] })).status, 409);
  assert.equal((await beauty.settings({ categories: ['مكياج', 'عطور', 'مكياج'] })).status, 200);
  assert.deepEqual((await api('GET', '/v1/shops/glow')).body.categories, ['مكياج', 'عطور']);
  assert.equal((await beauty.settings({ modes: { rent: false, sell: false, fit: false } })).status, 400);
});

test('a shop has its own color, lettering and logo', async () => {
  const { ctx, app, api, openShop } = await platform();
  const shop = await openShop('anaqa', 'بدل الأناقة', 'clothing');
  assert.equal((await shop.settings({ color: '#f4e9d8' })).status, 400, 'too light to read');
  assert.equal((await shop.settings({ color: '#1F4E5F', font: 'kufi', tagline: 'ملابس شبابية في رام الله' })).status, 200);

  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(50, 1)]);
  assert.equal((await shop.logo(Buffer.from('not a png'))).statusCode, 400);
  const uploaded = await shop.logo(png);
  assert.equal(uploaded.statusCode, 200, uploaded.body);
  const { logo } = JSON.parse(uploaded.body);
  assert.deepEqual((await app.inject({ method: 'GET', url: logo })).rawPayload, png);

  const { body } = await api('GET', '/v1/shops/anaqa');
  assert.deepEqual(body.look, { color: '#1f4e5f', font: 'kufi', tagline: 'ملابس شبابية في رام الله', logo });
  const tags = shareTags(ctx, 'anaqa', {});
  assert.match(tags, /--brand: #1f4e5f/);
  assert.match(tags, /'Reem Kufi'/);
  assert.match(tags, new RegExp(`rel="icon" href="${logo}"`));
  assert.match(tags, /ملابس شبابية في رام الله/);

  assert.equal((await shop.staff('DELETE', '/shop/logo')).status, 200);
  assert.equal((await app.inject({ method: 'GET', url: logo })).statusCode, 404);
  assert.equal((await api('GET', '/v1/shops/anaqa')).body.look.logo, null);
});

test('one shop never sees or changes another shop', async () => {
  const { api, openShop } = await platform();
  const first = await openShop('first-shop');
  const second = await openShop('second-shop');
  const id = await first.addItem();
  await api('POST', '/v1/reservations', undefined, { itemId: id, kind: 'buy', name: 'سلمى', phone: '0599000000' });
  const [request] = (await first.staff('GET', '/reservations')).body.reservations;

  assert.equal((await second.staff('GET', '/items')).body.items.length, 0);
  assert.equal((await second.staff('GET', '/reservations')).body.reservations.length, 0);
  assert.equal((await second.staff('PUT', `/items/${id}`, { category: 'سهرة', name: 'مسروق' })).status, 404);
  assert.equal((await second.staff('DELETE', `/items/${id}`)).status, 404);
  assert.equal((await second.upload(id, [JPEG])).statusCode, 404);
  assert.equal((await second.staff('PUT', `/reservations/${request.id}`, { status: 'done' })).status, 404);
  assert.equal((await second.staff('DELETE', `/reservations/${request.id}`)).status, 404);
  assert.equal((await first.staff('GET', '/items')).body.items[0].name, 'فستان لؤلؤ');

  // Owner pages, and the app's own pages, are closed to shop staff.
  assert.equal((await second.staff('GET', '/shops')).status, 403);
  assert.equal((await second.staff('GET', '/overview')).status, 403);
  assert.equal((await second.staff('GET', '/me')).body.shop.slug, 'second-shop');
});

test('the owner manages any shop by picking it', async () => {
  const { as, ownerCookie, owner, openShop } = await platform();
  const shop = await openShop('owner-view');
  await shop.addItem();
  assert.equal((await owner('GET', '/items')).status, 400, 'no shop picked');
  const inside = as(ownerCookie, shop.id);
  assert.equal((await inside('GET', '/items')).body.items.length, 1);
  assert.equal((await inside('GET', '/me')).body.owner, true);
  const [listed] = (await owner('GET', '/shops')).body.shops;
  assert.equal(listed.items, 1);
  assert.equal(listed.staff, 'owner-view@example.test');
});

test('a paused or unpaid shop stops taking requests', async () => {
  const { api, owner, openShop } = await platform();
  const shop = await openShop('paused');
  const id = await shop.addItem();
  const ask = () => api('POST', '/v1/reservations', undefined, { itemId: id, kind: 'buy', name: 'سلمى', phone: '0599000000' });

  assert.equal((await owner('PUT', `/shops/${shop.id}`, { name: 'متوقف', slug: 'paused', active: false, paidUntil: null })).status, 200);
  assert.equal((await api('GET', '/v1/shops/paused')).body.open, false);
  assert.equal((await api('GET', '/v1/shops/paused/items')).body.items.length, 0);
  assert.equal((await ask()).status, 403);

  await owner('PUT', `/shops/${shop.id}`, { name: 'متوقف', slug: 'paused', active: true, paidUntil: day(-1) });
  assert.equal((await ask()).status, 403, 'past its paid date');
  await owner('PUT', `/shops/${shop.id}`, { name: 'متوقف', slug: 'paused', active: true, paidUntil: day(30) });
  assert.equal((await ask()).status, 201);
  assert.equal((await shop.staff('GET', '/items')).status, 200, 'staff can still sign in and see their stock');
});

test('shop addresses and accounts stay unique', async () => {
  const { owner, openShop } = await platform();
  await openShop('taken');
  const make = (slug: string, email: string) => owner('POST', '/shops', { name: 'محل', slug, email, password: 'shop-password' });
  assert.equal((await make('taken', 'new@example.test')).status, 409);
  assert.equal((await make('admin', 'new@example.test')).status, 400);
  assert.equal((await make('Bad Slug', 'new@example.test')).status, 400);
  assert.equal((await make('fresh', 'taken@example.test')).status, 409);
  assert.equal((await make('fresh', 'admin@example.test')).status, 409, 'the owner account cannot be handed to a shop');
  assert.equal((await owner('GET', '/shops')).body.shops.length, 1);
});

test('staff pages need a signed-in admin', async () => {
  const { api } = await platform();
  assert.equal((await api('GET', '/admin/api/items')).status, 401);
  assert.equal((await api('GET', '/admin/api/reservations')).status, 401);
  assert.equal((await api('GET', '/admin/api/shops')).status, 401);
});
