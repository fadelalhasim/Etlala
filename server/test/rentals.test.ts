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

async function shop() {
  const context = await setup({ BRAND_NAME_AR: 'محل الاختبار' });
  const cookie = await context.adminCookie();
  const staff = (method: string, url: string, payload?: unknown) => context.api(method, `/admin/api${url}`, undefined, payload, { cookie });
  const upload = (id: string, files: Buffer[]) => {
    const body = frames(files);
    return context.app.inject({ method: 'POST', url: `/admin/api/items/${id}/frames`, payload: body.payload, headers: { cookie, 'content-type': body.type } });
  };
  const addItem = async () => {
    const { body } = await staff('POST', '/items', { kind: 'wedding', name: 'فستان لؤلؤ', sizes: '38, 40', rent: 450, deposit: 300 });
    await upload(body.id, [JPEG, JPEG, JPEG]);
    return body.id as string;
  };
  return { ...context, staff, upload, addItem };
}

test('an item shows on the website only once it has pictures', async () => {
  const { api, staff, upload } = await shop();
  const { status, body } = await staff('POST', '/items', { kind: 'evening', name: 'فستان سهرة', rent: 200 });
  assert.equal(status, 201);
  assert.equal((await api('GET', '/v1/items')).body.items.length, 0);

  const uploaded = await upload(body.id, [JPEG, JPEG]);
  assert.equal(uploaded.statusCode, 200);
  const [item] = (await api('GET', '/v1/items')).body.items;
  assert.equal(item.frames, 2);
  assert.equal(item.rent, 200);
  assert.equal(item.sale, null);
  assert.deepEqual(item.held, []);
});

test('pictures are kept as files, replaced as a set and served for good', async () => {
  const { ctx, app, upload, staff, addItem } = await shop();
  const id = await addItem();
  const first = framePath(ctx.config.mediaDir, { id, version: 1 }, 0);
  assert.ok(existsSync(first));

  assert.equal((await upload(id, [JPEG])).statusCode, 200);
  assert.ok(!existsSync(first), 'the old set is removed');
  const served = await app.inject({ method: 'GET', url: `/media/${id}/2/0.jpg` });
  assert.equal(served.statusCode, 200);
  assert.match(String(served.headers['cache-control']), /immutable/);
  assert.deepEqual(served.rawPayload, readFileSync(framePath(ctx.config.mediaDir, { id, version: 2 }, 0)));

  assert.equal((await upload(id, [Buffer.from('not a picture')])).statusCode, 400);
  assert.equal((await staff('GET', '/items')).body.items[0].frames, 1, 'a failed upload keeps the pictures');

  await staff('DELETE', `/items/${id}`);
  assert.equal((await app.inject({ method: 'GET', url: `/media/${id}/2/0.jpg` })).statusCode, 404);
});

test('a full set of phone-sized pictures fits in one upload', async () => {
  const { staff, upload } = await shop();
  const { body } = await staff('POST', '/items', { kind: 'suit', name: 'بدلة سوداء' });
  const big = Buffer.concat([JPEG, Buffer.alloc(400 * 1024, 7)]);
  const response = await upload(body.id, Array.from({ length: 36 }, () => big));
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(JSON.parse(response.body).frames, 36);
  assert.equal((await upload(body.id, Array.from({ length: 73 }, () => JPEG))).statusCode, 413);
});

test('a confirmed rental holds its days and blocks overlapping ones', async () => {
  const { api, staff, addItem } = await shop();
  const id = await addItem();
  const ask = (from: string, to: string) => api('POST', '/v1/reservations', undefined, { itemId: id, kind: 'rent', name: 'سلمى', phone: '+970599000000', from, to, size: '38' });

  assert.equal((await ask(day(10), day(12))).status, 201);
  assert.equal((await ask(day(11), day(13))).status, 201, 'unconfirmed requests do not hold days');
  const list = (await staff('GET', '/reservations')).body.reservations;
  const first = list.find((row: { from_date: string }) => row.from_date === day(10));
  const later = list.find((row: { from_date: string }) => row.from_date === day(11));
  assert.equal((await staff('GET', '/reservations/new')).body.count, 2);

  assert.equal((await staff('PUT', `/reservations/${first.id}`, { status: 'confirmed' })).status, 200);
  assert.equal((await staff('PUT', `/reservations/${later.id}`, { status: 'confirmed' })).status, 409);
  assert.equal((await ask(day(12), day(14))).status, 409);
  assert.equal((await ask(day(13), day(14))).status, 201);

  const [item] = (await api('GET', '/v1/items')).body.items;
  assert.deepEqual(item.held, [{ from: day(10), to: day(12) }]);
  assert.ok(!JSON.stringify(item).includes('سلمى'), 'customer details stay private');
});

test('rental dates must make sense', async () => {
  const { api, addItem } = await shop();
  const id = await addItem();
  const ask = (body: object) => api('POST', '/v1/reservations', undefined, { itemId: id, name: 'سلمى', phone: '0599000000', ...body });
  assert.equal((await ask({ kind: 'rent' })).status, 400);
  assert.equal((await ask({ kind: 'rent', from: day(-2), to: day(1) })).status, 400);
  assert.equal((await ask({ kind: 'rent', from: day(5), to: day(3) })).status, 400);
  assert.equal((await ask({ kind: 'rent', from: day(1), to: day(40) })).status, 400);
});

test('buying and fittings need no rental days', async () => {
  const { api, addItem } = await shop();
  const id = await addItem();
  const ask = (body: object) => api('POST', '/v1/reservations', undefined, { itemId: id, name: 'سلمى', phone: '0599000000', ...body });
  assert.equal((await ask({ kind: 'buy' })).status, 201);
  assert.equal((await ask({ kind: 'fitting', from: day(2) })).status, 201);
  assert.equal((await ask({ kind: 'fitting', from: day(-1) })).status, 400);
});

test('the shop sets its own name, number and currency', async () => {
  const { ctx, api, staff, addItem } = await shop();
  assert.equal((await api('GET', '/v1/shop')).body.name, 'محل الاختبار');
  const saved = await staff('PUT', '/shop', { name: 'دار العروس', whatsapp: '+970599111222', address: 'نابلس', currency: 'JOD', rentDays: 4 });
  assert.equal(saved.status, 200);
  const { body } = await api('GET', '/v1/shop');
  assert.equal(body.name, 'دار العروس');
  assert.equal(body.currency.code, 'JOD');
  assert.equal(body.rentDays, 4);
  assert.equal((await staff('PUT', '/shop', { ...body, currency: 'XXX' })).status, 400);

  const id = await addItem();
  const tags = shareTags(ctx, { item: id });
  assert.match(tags, /فستان لؤلؤ \| دار العروس/);
  assert.match(tags, new RegExp(`/media/${id}/1/0\\.jpg`));
});

test('staff pages need a signed-in admin', async () => {
  const { api } = await shop();
  assert.equal((await api('GET', '/admin/api/items')).status, 401);
  assert.equal((await api('GET', '/admin/api/reservations')).status, 401);
  assert.equal((await api('GET', '/admin/api/shop')).status, 401);
});
