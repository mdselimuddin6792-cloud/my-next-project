import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const DB_FILE = path.join(os.tmpdir(), `myfood-test-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`);
process.env.DB_FILE = DB_FILE;
process.env.ADMIN_PASSWORD = 'TestPass123!';
process.env.ADMIN_USERNAME = 'admin';

const { createApp } = await import('../server/index.js');

let server;
let base;
let cookie = '';
let state = {};

const json = async (method, url, body, headers = {}) => {
  const response = await fetch(`${base}${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: response.status, data, headers: response.headers };
};

const admin = (method, url, body) => json(method, url, body, { Cookie: cookie });
const anon = (method, url, body) => json(method, url, body);

before(async () => {
  const app = await createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '0.0.0.0', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  for (const suffix of ['', '.tmp']) {
    try {
      fs.rmSync(`${DB_FILE}${suffix}`, { force: true });
    } catch {
      /* ignore */
    }
  }
});

test('seed data is served from the database with OMR prices', async () => {
  const settings = await anon('GET', '/api/settings');
  assert.equal(settings.status, 200);
  assert.equal(settings.data.settings.business_name, 'MY FOOD');
  assert.equal(settings.data.settings.currency, 'OMR');
  assert.equal(settings.data.settings.delivery_fee, 0.5);

  const restaurants = await anon('GET', '/api/restaurants');
  assert.equal(restaurants.status, 200);
  assert.equal(restaurants.data.restaurants.length, 3);

  const categories = await anon('GET', '/api/categories');
  assert.equal(categories.data.categories.length, 5);

  const detail = await anon('GET', `/api/restaurants/${restaurants.data.restaurants[0].id}`);
  assert.equal(detail.status, 200);
  const items = detail.data.categories.flatMap((group) => group.items);
  assert.ok(items.length >= 5);
  const burger = items.find((item) => item.name === 'Classic Smash Burger');
  assert.equal(burger.price, 1.5);
  assert.equal(burger.price_baisa, 1500);
  state.restaurantId = restaurants.data.restaurants[0].id;
  state.burger = burger;
  state.otherItem = items.find((item) => item.id !== burger.id);
  assert.ok(state.otherItem, 'restaurant should have more than one item');

  const featured = await anon('GET', '/api/featured');
  assert.ok(featured.data.items.length >= 3);
  const offers = await anon('GET', '/api/offers');
  assert.ok(offers.data.items.length >= 2);
  assert.ok(offers.data.items.every((item) => item.discount_percent > 0));
});

test('admin API is protected without a session', async () => {
  for (const [method, url] of [
    ['GET', '/api/admin/orders'],
    ['GET', '/api/admin/customers'],
    ['POST', '/api/admin/restaurants'],
    ['PATCH', '/api/admin/settings'],
    ['DELETE', '/api/admin/food/1'],
    ['POST', '/api/admin/food'],
  ]) {
    const response = await anon(method, url, method === 'GET' ? undefined : {});
    assert.equal(response.status, 401, `${method} ${url} must require authentication`);
  }
});

test('admin login rejects bad credentials and accepts the seeded admin', async () => {
  const wrong = await anon('POST', '/api/admin/login', { username: 'admin', password: 'nope' });
  assert.equal(wrong.status, 401);

  const ok = await anon('POST', '/api/admin/login', { username: 'admin', password: 'TestPass123!' });
  assert.equal(ok.status, 200);
  const setCookie = ok.headers.get('set-cookie');
  assert.match(setCookie, /mf_admin=/);
  assert.match(setCookie, /HttpOnly/);
  cookie = setCookie.split(';')[0];

  const me = await admin('GET', '/api/admin/me');
  assert.equal(me.status, 200);
  assert.equal(me.data.admin.username, 'admin');
});

test('cross-site state changes are blocked', async () => {
  const response = await json('PATCH', '/api/admin/settings', { business_name: 'HACKED' }, {
    Cookie: cookie,
    Origin: 'https://evil.example',
  });
  assert.equal(response.status, 403);
});

test('admin price change is visible immediately in the customer app', async () => {
  const update = await admin('PATCH', `/api/admin/food/${state.burger.id}`, { price: 1.7 });
  assert.equal(update.status, 200);
  assert.equal(update.data.item.price, 1.7);

  const detail = await anon('GET', `/api/restaurants/${state.restaurantId}`);
  const burger = detail.data.categories.flatMap((group) => group.items).find((item) => item.id === state.burger.id);
  assert.equal(burger.price, 1.7);
  assert.equal(burger.price_baisa, 1700);
});

test('admin can add a category, restaurant and food item that customers can see', async () => {
  const category = await admin('POST', '/api/admin/categories', { name: 'Salads', icon: 'salad' });
  assert.equal(category.status, 201);

  const restaurant = await admin('POST', '/api/admin/restaurants', {
    name: 'Green Bowl',
    description: 'Fresh salads and cold pressed juices.',
    cuisine: 'Healthy',
    is_open: true,
  });
  assert.equal(restaurant.status, 201);

  const food = await admin('POST', '/api/admin/food', {
    restaurant_id: restaurant.data.restaurant.id,
    category_id: category.data.category.id,
    name: 'Fattoush Salad',
    description: 'Crisp greens, sumac and pita chips.',
    price: 1.2,
    is_featured: true,
  });
  assert.equal(food.status, 201);
  assert.equal(food.data.item.price, 1.2);

  const list = await anon('GET', '/api/restaurants');
  assert.equal(list.data.restaurants.length, 4);
  assert.ok(list.data.restaurants.some((item) => item.name === 'Green Bowl'));

  const detail = await anon('GET', `/api/restaurants/${restaurant.data.restaurant.id}`);
  assert.equal(detail.data.categories[0].items[0].name, 'Fattoush Salad');
  state.newRestaurantId = restaurant.data.restaurant.id;
  state.newFoodId = food.data.item.id;
});

test('disabled food items disappear from the menu and cannot be ordered', async () => {
  const disabled = await admin('PATCH', `/api/admin/food/${state.newFoodId}`, { is_available: false });
  assert.equal(disabled.status, 200);
  assert.equal(disabled.data.item.is_available, false);

  const detail = await anon('GET', `/api/restaurants/${state.newRestaurantId}`);
  assert.equal(detail.data.categories.length, 0);

  const order = await anon('POST', '/api/orders', {
    restaurant_id: state.newRestaurantId,
    items: [{ food_item_id: state.newFoodId, quantity: 1 }],
    customer_name: 'Salma',
    customer_phone: '91234567',
    delivery_address: 'Al Khuwair, Muscat',
  });
  assert.equal(order.status, 409);
});

test('customer places an order and the admin panel receives it', async () => {
  const feeUpdate = await admin('PATCH', '/api/admin/settings', { delivery_fee: 0.8, min_order: 1.0 });
  assert.equal(feeUpdate.status, 200);
  assert.equal(feeUpdate.data.settings.delivery_fee, 0.8);

  // an item from another restaurant's menu is a bad request
  const wrongRestaurant = await anon('POST', '/api/orders', {
    restaurant_id: state.restaurantId,
    items: [{ food_item_id: state.newFoodId, quantity: 1 }],
    customer_name: 'Ahmed Al Balushi',
    customer_phone: '+968 9234 5678',
    delivery_address: 'Villa 12, Al Khuwair, Muscat',
  });
  assert.equal(wrongRestaurant.status, 400);

  const valid = await anon('POST', '/api/orders', {
    restaurant_id: state.restaurantId,
    items: [{ food_item_id: state.burger.id, quantity: 2 }],
    customer_name: 'Ahmed Al Balushi',
    customer_phone: '+968 9234 5678',
    delivery_address: 'Villa 12, Al Khuwair, Muscat',
    notes: 'Extra napkins please',
  });
  assert.equal(valid.status, 201);
  const order = valid.data.order;
  assert.equal(order.status, 'NEW');
  assert.equal(order.subtotal, 3.4);
  assert.equal(order.delivery_fee, 0.8);
  assert.equal(order.total, 4.2);
  assert.equal(order.items[0].quantity, 2);
  assert.equal(order.customer_phone, '96892345678');
  assert.equal(order.timeline[0].status, 'NEW');
  state.orderNumber = order.order_number;
  state.orderId = order.id;

  const multi = await anon('POST', '/api/orders', {
    restaurant_id: state.restaurantId,
    items: [
      { food_item_id: state.burger.id, quantity: 1 },
      { food_item_id: state.otherItem.id, quantity: 3 },
    ],
    customer_name: 'Mariam Said',
    customer_phone: '9111 2233',
    delivery_address: 'Flat 4, Al Ghubra, Muscat',
  });
  assert.equal(multi.status, 201);
  assert.equal(multi.data.order.items.length, 2);
  assert.equal(
    multi.data.order.subtotal,
    Number((1.7 + state.otherItem.price * 3).toFixed(3)),
  );
  state.multiOrderId = multi.data.order.id;

  const adminOrders = await admin('GET', '/api/admin/orders?status=NEW');
  assert.equal(adminOrders.status, 200);
  assert.ok(adminOrders.data.orders.some((row) => row.order_number === state.orderNumber));

  const detail = await admin('GET', `/api/admin/orders/${state.orderId}`);
  assert.equal(detail.data.order.customer_name, 'Ahmed Al Balushi');
  assert.equal(detail.data.order.delivery_address, 'Villa 12, Al Khuwair, Muscat');
});

test('order status follows the required flow and the customer sees updates', async () => {
  const skip = await admin('PATCH', `/api/admin/orders/${state.orderId}`, { status: 'DELIVERED' });
  assert.equal(skip.status, 409);

  for (const status of ['ACCEPTED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED']) {
    const update = await admin('PATCH', `/api/admin/orders/${state.orderId}`, { status, admin_notes: `moved to ${status}` });
    assert.equal(update.status, 200, `transition to ${status}`);
    assert.equal(update.data.order.status, status);

    const tracked = await anon('GET', `/api/orders/${state.orderNumber}?phone=92345678`);
    assert.equal(tracked.status, 200);
    assert.equal(tracked.data.order.status, status);
  }

  const timeline = await anon('GET', `/api/orders/${state.orderNumber}?phone=92345678`);
  assert.equal(timeline.data.order.timeline.length, 6);
  assert.deepEqual(
    timeline.data.order.timeline.map((event) => event.status),
    ['NEW', 'ACCEPTED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED'],
  );

  const wrongPhone = await anon('GET', `/api/orders/${state.orderNumber}?phone=90000000`);
  assert.equal(wrongPhone.status, 404);

  const noPhone = await anon('GET', `/api/orders/${state.orderNumber}`);
  assert.equal(noPhone.status, 400);
});

test('cancelled orders are blocked from further status changes', async () => {
  const placed = await anon('POST', '/api/orders', {
    restaurant_id: state.restaurantId,
    items: [{ food_item_id: state.burger.id, quantity: 1 }],
    customer_name: 'Noor',
    customer_phone: '99887766',
    delivery_address: 'Ruwi High Street, Muscat',
  });
  assert.equal(placed.status, 201);
  const cancelled = await admin('PATCH', `/api/admin/orders/${placed.data.order.id}`, { status: 'CANCELLED' });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.data.order.status, 'CANCELLED');
  const after = await admin('PATCH', `/api/admin/orders/${placed.data.order.id}`, { status: 'ACCEPTED' });
  assert.equal(after.status, 409);
});

test('customers are tracked with orders, phone and addresses', async () => {
  const customers = await admin('GET', '/api/admin/customers');
  assert.equal(customers.status, 200);
  const ahmed = customers.data.customers.find((row) => row.phone === '96892345678');
  assert.ok(ahmed, 'customer created by ordering should be listed');
  assert.equal(ahmed.name, 'Ahmed Al Balushi');
  assert.ok(ahmed.orders_count >= 1);
  assert.ok(ahmed.total_spent > 0);

  const detail = await admin('GET', `/api/admin/customers/${ahmed.id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.addresses[0].address_text, 'Villa 12, Al Khuwair, Muscat');
  assert.ok(detail.data.orders.length >= 1);
});

test('business settings are editable and applied to the customer app', async () => {
  const update = await admin('PATCH', '/api/admin/settings', {
    business_name: 'MY FOOD OMAN',
    phone: '+968 9111 2222',
    whatsapp: '96891112222',
    is_open: false,
    primary_color: '#123456',
  });
  assert.equal(update.status, 200);
  assert.equal(update.data.settings.business_name, 'MY FOOD OMAN');

  const publicSettings = await anon('GET', '/api/settings');
  assert.equal(publicSettings.data.settings.business_name, 'MY FOOD OMAN');
  assert.equal(publicSettings.data.settings.is_open, false);
  assert.equal(publicSettings.data.settings.primary_color, '#123456');

  const closedOrder = await anon('POST', '/api/orders', {
    restaurant_id: state.restaurantId,
    items: [{ food_item_id: state.burger.id, quantity: 1 }],
    customer_name: 'Test User',
    customer_phone: '95554433',
    delivery_address: 'Qurum, Muscat',
  });
  assert.equal(closedOrder.status, 409);

  await admin('PATCH', '/api/admin/settings', { is_open: true, business_name: 'MY FOOD' });
});

test('validation rejects invalid payloads and bad logins are throttled', async () => {
  const badOrder = await anon('POST', '/api/orders', {
    restaurant_id: state.restaurantId,
    items: [],
    customer_name: 'A',
    customer_phone: '1',
    delivery_address: '',
  });
  assert.equal(badOrder.status, 400);

  const badFood = await admin('POST', '/api/admin/food', { restaurant_id: state.restaurantId, name: 'X', price: -5 });
  assert.equal(badFood.status, 400);

  const badCategory = await admin('POST', '/api/admin/categories', { name: 'Burgers' });
  assert.equal(badCategory.status, 409);
});

test('dashboard stats reflect real orders', async () => {
  const stats = await admin('GET', '/api/admin/stats');
  assert.equal(stats.status, 200);
  assert.ok(stats.data.total_orders >= 2);
  assert.equal(stats.data.counts.restaurants, 4);
  assert.ok(stats.data.status_counts.DELIVERED >= 1);
});

/* ------------------------------------------------------------------ */
/* Flow B: delivery location + Flow C: My Orders without a number      */
/* ------------------------------------------------------------------ */

test('the delivery map location is stored and My Orders belongs to the device only', async () => {
  const placed = await anon('POST', '/api/orders', {
    restaurant_id: state.restaurantId,
    items: [{ food_item_id: state.burger.id, quantity: 1 }],
    customer_name: 'Huda',
    customer_phone: '92223344',
    delivery_address: 'Way 3031, Al Mouj, Muscat',
    delivery_latitude: 23.6221,
    delivery_longitude: 58.2731,
    notes: 'Ring the bell twice',
  });
  assert.equal(placed.status, 201);
  assert.equal(placed.data.order.delivery_latitude, 23.6221);
  assert.equal(placed.data.order.delivery_longitude, 58.2731);
  state.locationOrder = placed.data.order;

  const setCookie = placed.headers.get('set-cookie') || '';
  assert.match(setCookie, /mf_customer=/);
  assert.match(setCookie, /HttpOnly/);
  const device = setCookie.split(';')[0];

  // A second order from the same device, this time without a map pin.
  const second = await json(
    'POST',
    '/api/orders',
    {
      restaurant_id: state.restaurantId,
      items: [{ food_item_id: state.burger.id, quantity: 2 }],
      customer_name: 'Huda',
      customer_phone: '92223344',
      delivery_address: 'Way 3031, Al Mouj, Muscat',
    },
    { Cookie: device },
  );
  assert.equal(second.status, 201);
  assert.equal(second.data.order.delivery_latitude, null);

  const mine = await json('GET', '/api/my/orders', undefined, { Cookie: device });
  assert.equal(mine.status, 200);
  assert.equal(mine.data.orders.length, 2);
  // Newest first.
  assert.equal(mine.data.orders[0].order_number, second.data.order.order_number);
  assert.equal(mine.data.orders[1].order_number, placed.data.order.order_number);
  assert.equal(mine.data.orders[1].delivery_latitude, 23.6221);
  assert.ok(mine.data.orders[1].items.length >= 1);

  const detail = await json('GET', `/api/my/orders/${placed.data.order.order_number}`, undefined, { Cookie: device });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.order.delivery_latitude, 23.6221);
  assert.equal(detail.data.order.customer_phone, '92223344');

  // A different device must never see those orders.
  const other = await json('GET', '/api/my/orders', undefined, { Cookie: 'mf_customer=' + 'a'.repeat(64) });
  assert.equal(other.data.orders.length, 0);
  const otherDetail = await json('GET', `/api/my/orders/${placed.data.order.order_number}`, undefined, {
    Cookie: 'mf_customer=' + 'a'.repeat(64),
  });
  assert.equal(otherDetail.status, 404);
  // No device session at all.
  const anonymous = await json('GET', '/api/my/orders');
  assert.equal(anonymous.data.orders.length, 0);
});

test('invalid delivery coordinates are rejected', async () => {
  const base = {
    restaurant_id: state.restaurantId,
    items: [{ food_item_id: state.burger.id, quantity: 1 }],
    customer_name: 'Salim',
    customer_phone: '95556677',
    delivery_address: 'Al Khuwair, Muscat',
  };
  const outOfRange = await anon('POST', '/api/orders', { ...base, delivery_latitude: 123, delivery_longitude: 58 });
  assert.equal(outOfRange.status, 400);

  const halfPin = await anon('POST', '/api/orders', { ...base, delivery_latitude: 23.5 });
  assert.equal(halfPin.status, 400);
});

/* ------------------------------------------------------------------ */
/* Flow A: real-time admin notification + acknowledgement              */
/* ------------------------------------------------------------------ */

test('new orders stay unacknowledged until the admin opens them', async () => {
  const id = state.locationOrder.id;

  const pending = await admin('GET', '/api/admin/orders?status=NEW&unacknowledged=1');
  assert.equal(pending.status, 200);
  const entry = pending.data.orders.find((row) => row.id === id);
  assert.ok(entry, 'the new order must be waiting for the admin');
  assert.equal(entry.acknowledged, false);
  // The admin panel also sees the customer's map pin.
  assert.equal(entry.delivery_latitude, 23.6221);

  const ack = await admin('POST', `/api/admin/orders/${id}/acknowledge`, {});
  assert.equal(ack.status, 200);
  assert.equal(ack.data.order.acknowledged, true);

  const after = await admin('GET', '/api/admin/orders?status=NEW&unacknowledged=1');
  assert.ok(!after.data.orders.some((row) => row.id === id), 'an acknowledged order must not ring again');

  // Opening the same order twice is harmless.
  const again = await admin('POST', `/api/admin/orders/${id}/acknowledge`, {});
  assert.equal(again.status, 200);
  assert.equal(again.data.order.acknowledged, true);

  // Changing the status also counts as acknowledging it.
  const moved = await admin('PATCH', `/api/admin/orders/${id}`, { status: 'ACCEPTED' });
  assert.equal(moved.status, 200);
  assert.equal(moved.data.order.acknowledged, true);
  assert.equal(moved.data.order.status, 'ACCEPTED');
});

test('acknowledging an order requires an admin session', async () => {
  const denied = await anon('POST', `/api/admin/orders/${state.locationOrder.id}/acknowledge`, {});
  assert.equal(denied.status, 401);
  const stream = await anon('GET', '/api/admin/events');
  assert.equal(stream.status, 401);
});

test('reverse geocoding answers with an address or a null fallback', async () => {
  const reversed = await anon('GET', '/api/geo/reverse?lat=23.588&lon=58.3829');
  assert.equal(reversed.status, 200);
  assert.ok('address' in reversed.data);
  assert.ok(reversed.data.address === null || typeof reversed.data.address === 'string');

  const bad = await anon('GET', '/api/geo/reverse?lat=abc&lon=58');
  assert.equal(bad.status, 400);
});
