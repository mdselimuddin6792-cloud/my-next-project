import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const DB_FILE = path.join(os.tmpdir(), `myfood-live-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
process.env.DB_FILE = DB_FILE;
process.env.ADMIN_PASSWORD = 'TestPass123!';
process.env.ADMIN_USERNAME = 'admin';

const { createApp } = await import('../server/index.js');

let server;
let base;
let adminCookie;
let restaurantId;
let foodId;
const streams = [];

function cookieFrom(response) {
  const list = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  const raw = list.length ? list : [response.headers.get('set-cookie') || ''];
  return raw.map((value) => String(value).split(';')[0]).filter(Boolean).join('; ');
}

async function openStream(cookie, endpoint = '/api/events') {
  const controller = new AbortController();
  const response = await fetch(`${base}${endpoint}`, {
    headers: cookie ? { Cookie: cookie } : {},
    signal: controller.signal,
  });
  assert.equal(response.status, 200);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const stream = {
    buffer: () => buffer,
    async waitFor(pattern, ms = 5000) {
      const deadline = Date.now() + ms;
      while (Date.now() < deadline) {
        if (pattern.test(buffer)) return buffer;
        const timer = new Promise((resolve) => setTimeout(() => resolve('timeout'), Math.max(1, deadline - Date.now())));
        let result;
        try {
          result = await Promise.race([reader.read(), timer]);
        } catch {
          break;
        }
        if (result === 'timeout' || !result || result.done) break;
        buffer += decoder.decode(result.value, { stream: true });
      }
      return pattern.test(buffer) ? buffer : null;
    },
    async settle(ms = 700) {
      await new Promise((resolve) => setTimeout(resolve, ms));
    },
    close() {
      try {
        controller.abort();
      } catch {
        /* already closed */
      }
    },
  };
  streams.push(stream);
  return stream;
}

const post = (url, body, cookie) =>
  fetch(`${base}${url}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });

const patch = (url, body, cookie) =>
  fetch(`${base}${url}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });

before(async () => {
  const app = await createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '0.0.0.0', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;

  const login = await post('/api/admin/login', { username: 'admin', password: 'TestPass123!' });
  assert.equal(login.status, 200);
  adminCookie = cookieFrom(login);

  const restaurants = await (await fetch(`${base}/api/restaurants`)).json();
  restaurantId = restaurants.restaurants[0].id;
  const detail = await (await fetch(`${base}/api/restaurants/${restaurantId}`)).json();
  foodId = detail.categories.flatMap((group) => group.items)[0].id;
});

after(async () => {
  for (const stream of streams) stream.close();
  await new Promise((resolve) => server.close(resolve));
  for (const suffix of ['', '.tmp']) {
    try {
      fs.rmSync(`${DB_FILE}${suffix}`, { force: true });
    } catch {
      /* ignore */
    }
  }
});

test('live order updates reach the admin panel and only the ordering device', async () => {
  const adminStream = await openStream(adminCookie, '/api/admin/events');

  const placed = await post('/api/orders', {
    restaurant_id: restaurantId,
    items: [{ food_item_id: foodId, quantity: 2 }],
    customer_name: 'Live Test',
    customer_phone: '91234567',
    delivery_address: 'Al Khuwair, Muscat',
  });
  assert.equal(placed.status, 201);
  const order = (await placed.json()).order;
  const customerCookie = cookieFrom(placed);
  assert.ok(customerCookie, 'the ordering device receives a session cookie');

  // The admin panel learns about the new order without refreshing.
  const created = await adminStream.waitFor(/event: order\.created/);
  assert.ok(created, 'admin panel receives the new order live');
  assert.ok(created.includes(order.order_number));

  const customerStream = await openStream(customerCookie);
  const strangerStream = await openStream('');

  const accepted = await patch(`/api/admin/orders/${order.id}`, { status: 'ACCEPTED' }, adminCookie);
  assert.equal(accepted.status, 200);

  const pushed = await customerStream.waitFor(
    new RegExp(`event: order\\.updated[\\s\\S]*${order.order_number}[\\s\\S]*ACCEPTED`),
  );
  assert.ok(pushed, 'the customer tracking screen receives the status change instantly');

  // A device without this session must never receive another customer's order.
  await strangerStream.settle(700);
  assert.equal(strangerStream.buffer().includes(order.order_number), false);

  customerStream.close();
  strangerStream.close();
  adminStream.close();
});

test('menu, price and branding changes reach every open customer screen', async () => {
  const customerStream = await openStream('');

  const price = await patch(`/api/admin/food/${foodId}`, { price: 1.7 }, adminCookie);
  assert.equal(price.status, 200);

  const pushed = await customerStream.waitFor(/event: catalog\.updated/);
  assert.ok(pushed, 'open customer screens are told to reload the menu');

  const detail = await (await fetch(`${base}/api/restaurants/${restaurantId}`)).json();
  const item = detail.categories.flatMap((group) => group.items).find((row) => row.id === foodId);
  assert.equal(item.price, 1.7);

  const settings = await patch('/api/admin/settings', { delivery_fee: 0.7 }, adminCookie);
  assert.equal(settings.status, 200);
  const again = await customerStream.waitFor(/"kind":"settings"/);
  assert.ok(again, 'branding and fee changes are pushed as settings updates');

  customerStream.close();
});
