import { Router } from 'express';
import crypto from 'node:crypto';
import { all, get, run, tx } from '../db.js';
import { isSecureRequest, parseCookies, rateLimit, sameOriginOnly } from '../auth.js';
import { foodOut, orderOut, restaurantOut, settingsOut, omr } from '../serialize.js';
import { broadcast, openEventStream } from '../events.js';
import { PAYMENT_METHODS } from '../constants.js';
import { cardPaymentsEnabled, createCheckoutSession, publicPaymentConfig, retrieveCheckoutSession } from '../payments.js';
import { notifyNewOrder } from '../push.js';

const router = Router();
const now = () => new Date().toISOString();
const digits = (value) => String(value ?? '').replace(/\D/g, '');
const settingsRow = () => get('SELECT * FROM business_settings WHERE id = 1');

/* ------------------------------------------------------------------ */
/* Guest device session                                               */
/* Customers order as guests, so "My Orders" identifies them with an  */
/* HttpOnly device cookie instead of asking for an order number.      */
/* Only a SHA-256 hash of the token is stored with the order.         */
/* ------------------------------------------------------------------ */

const CUSTOMER_COOKIE = 'mf_customer';
const CUSTOMER_TOKEN_PATTERN = /^[a-f0-9]{64}$/;
const CUSTOMER_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

const tokenHash = (token) => crypto.createHash('sha256').update(token).digest('hex');

function customerToken(req) {
  const value = parseCookies(req.headers.cookie || '')[CUSTOMER_COOKIE];
  return CUSTOMER_TOKEN_PATTERN.test(String(value || '')) ? String(value) : null;
}

function ensureCustomerToken(req, res) {
  const existing = customerToken(req);
  if (existing) return existing;
  const token = crypto.randomBytes(32).toString('hex');
  const parts = [
    `${CUSTOMER_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${CUSTOMER_COOKIE_MAX_AGE}`,
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
  return token;
}

/** Returns null when unset, NaN when invalid, otherwise a rounded number. */
function parseCoord(value, limit) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || Math.abs(number) > limit) return NaN;
  return Number(number.toFixed(6));
}

function orderDetail(row) {
  const items = all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [row.id]);
  const events = all('SELECT * FROM order_events WHERE order_id = ? ORDER BY id', [row.id]);
  return orderOut(row, items, events);
}

function formatAddress(payload) {
  const address = payload?.address || {};
  const parts = [
    [address.house_number, address.road].filter(Boolean).join(' '),
    address.neighbourhood || address.suburb || address.quarter,
    address.city || address.town || address.village || address.municipality || address.state_district,
    address.state,
    address.country,
  ]
    .map((part) => String(part || '').trim())
    .filter(Boolean);
  const unique = [...new Set(parts)];
  if (unique.length) return unique.slice(0, 4).join(', ');
  return String(payload?.display_name || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 4)
    .join(', ');
}

router.get('/health', (req, res) => {
  res.json({ ok: true, currency: 'OMR', time: now() });
});

router.get('/settings', (req, res) => {
  res.json({ settings: settingsOut(settingsRow()) });
});

router.get('/categories', (req, res) => {
  const rows = all(
    `SELECT c.*, (SELECT COUNT(*) FROM food_items f WHERE f.category_id = c.id AND f.is_available = 1) AS item_count
       FROM categories c ORDER BY c.sort_order, c.name`,
  );
  res.json({
    categories: rows.map((row) => ({
      id: row.id,
      name: row.name,
      icon: row.icon,
      sort_order: row.sort_order,
      item_count: Number(row.item_count),
    })),
  });
});

router.get('/restaurants', (req, res) => {
  const q = String(req.query.q || '').trim();
  const cuisine = String(req.query.cuisine || '').trim();
  const params = [];
  let where = 'WHERE r.is_active = 1';
  if (q) {
    where += ` AND (r.name LIKE ? OR r.cuisine LIKE ? OR r.description LIKE ?
      OR EXISTS (SELECT 1 FROM food_items f WHERE f.restaurant_id = r.id AND f.is_available = 1 AND f.name LIKE ?))`;
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  if (cuisine && cuisine.toLowerCase() !== 'all') {
    where += ' AND r.cuisine = ?';
    params.push(cuisine);
  }
  const rows = all(
    `SELECT r.*,
            (SELECT COUNT(*) FROM food_items f WHERE f.restaurant_id = r.id AND f.is_available = 1) AS item_count,
            (SELECT MIN(f.price_baisa) FROM food_items f WHERE f.restaurant_id = r.id AND f.is_available = 1) AS min_price
       FROM restaurants r ${where}
      ORDER BY r.sort_order, r.id`,
    params,
  );
  const cuisines = all(
    `SELECT DISTINCT cuisine FROM restaurants WHERE is_active = 1 AND cuisine IS NOT NULL AND cuisine <> '' ORDER BY cuisine`,
  ).map((row) => row.cuisine);
  res.json({ restaurants: rows.map(restaurantOut), cuisines });
});

router.get('/restaurants/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid restaurant id.' });
  const row = get(
    `SELECT r.*, (SELECT COUNT(*) FROM food_items f WHERE f.restaurant_id = r.id AND f.is_available = 1) AS item_count
       FROM restaurants r WHERE r.id = ? AND r.is_active = 1`,
    [id],
  );
  if (!row) return res.status(404).json({ error: 'Restaurant not found.' });

  const items = all(
    `SELECT f.*, c.name AS category_name, c.icon AS category_icon, c.sort_order AS category_sort
       FROM food_items f LEFT JOIN categories c ON c.id = f.category_id
      WHERE f.restaurant_id = ? AND f.is_available = 1
      ORDER BY COALESCE(c.sort_order, 9999), f.sort_order, f.id`,
    [id],
  );

  const groups = new Map();
  for (const item of items) {
    const key = item.category_id ?? 0;
    if (!groups.has(key)) {
      groups.set(key, {
        id: item.category_id ?? null,
        name: item.category_name || 'More',
        icon: item.category_icon || 'other',
        items: [],
      });
    }
    groups.get(key).items.push(foodOut(item));
  }

  res.json({ restaurant: restaurantOut(row), categories: [...groups.values()] });
});

router.get('/featured', (req, res) => {
  const rows = all(
    `SELECT f.*, r.name AS restaurant_name, c.name AS category_name
       FROM food_items f
       JOIN restaurants r ON r.id = f.restaurant_id
       LEFT JOIN categories c ON c.id = f.category_id
      WHERE f.is_featured = 1 AND f.is_available = 1 AND r.is_active = 1
      ORDER BY f.sort_order, f.id LIMIT 12`,
  );
  res.json({ items: rows.map(foodOut) });
});

router.get('/offers', (req, res) => {
  const rows = all(
    `SELECT f.*, r.name AS restaurant_name, c.name AS category_name
       FROM food_items f
       JOIN restaurants r ON r.id = f.restaurant_id
       LEFT JOIN categories c ON c.id = f.category_id
      WHERE f.is_available = 1 AND r.is_active = 1
        AND f.old_price_baisa IS NOT NULL AND f.old_price_baisa > f.price_baisa
      ORDER BY f.sort_order, f.id LIMIT 12`,
  );
  res.json({ items: rows.map(foodOut) });
});

router.get('/search', (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json({ items: [], restaurants: [] });
  const like = `%${q}%`;
  const items = all(
    `SELECT f.*, r.name AS restaurant_name, c.name AS category_name
       FROM food_items f
       JOIN restaurants r ON r.id = f.restaurant_id
       LEFT JOIN categories c ON c.id = f.category_id
      WHERE f.is_available = 1 AND r.is_active = 1
        AND (f.name LIKE ? OR f.description LIKE ? OR c.name LIKE ?)
      ORDER BY f.sort_order, f.id LIMIT 20`,
    [like, like, like],
  );
  const restaurants = all(
    `SELECT r.*, (SELECT COUNT(*) FROM food_items f WHERE f.restaurant_id = r.id AND f.is_available = 1) AS item_count
       FROM restaurants r
      WHERE r.is_active = 1 AND (r.name LIKE ? OR r.cuisine LIKE ? OR r.description LIKE ?)
      ORDER BY r.sort_order LIMIT 10`,
    [like, like, like],
  );
  res.json({ items: items.map(foodOut), restaurants: restaurants.map(restaurantOut) });
});

function generateOrderNumber() {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = `MF-${Date.now().toString(36).toUpperCase().slice(-4)}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    if (!get('SELECT id FROM orders WHERE order_number = ?', [candidate])) return candidate;
  }
  return `MF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

router.post('/orders', rateLimit({ key: 'create-order', limit: 30, windowMs: 10 * 60 * 1000 }), sameOriginOnly, async (req, res) => {
  const body = req.body || {};
  const settings = settingsRow();
  if (!settings) return res.status(503).json({ error: 'Store is not configured yet.' });
  if (!settings.is_open) return res.status(409).json({ error: 'We are currently closed and not accepting orders.' });

  const restaurant = get('SELECT * FROM restaurants WHERE id = ?', [Number(body.restaurant_id)]);
  if (!restaurant || !restaurant.is_active) return res.status(400).json({ error: 'Please choose a valid restaurant.' });
  if (!restaurant.is_open) return res.status(409).json({ error: `${restaurant.name} is currently closed.` });

  const customerName = String(body.customer_name || '').trim();
  const customerPhone = String(body.customer_phone || '').trim();
  const deliveryAddress = String(body.delivery_address || '').trim();
  const notes = String(body.notes || '').trim();
  const paymentMethod = String(body.payment_method || 'CASH').trim().toUpperCase();
  if (!PAYMENT_METHODS.includes(paymentMethod)) {
    return res.status(400).json({ error: 'Please choose Cash on Delivery or Card payment.' });
  }
  if (paymentMethod === 'CARD' && !cardPaymentsEnabled()) {
    return res.status(503).json({ error: 'Card payment is not available yet. Please choose Cash on Delivery.' });
  }

  const latitude = parseCoord(body.delivery_latitude, 90);
  const longitude = parseCoord(body.delivery_longitude, 180);
  if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
    return res.status(400).json({ error: 'The selected delivery location is not valid.' });
  }
  if ((latitude === null) !== (longitude === null)) {
    return res.status(400).json({ error: 'A map location needs both latitude and longitude.' });
  }

  if (customerName.length < 2 || customerName.length > 80) {
    return res.status(400).json({ error: 'Please enter your name (2-80 characters).' });
  }
  const phoneDigits = digits(customerPhone);
  if (phoneDigits.length < 7 || phoneDigits.length > 15) {
    return res.status(400).json({ error: 'Please enter a valid phone number.' });
  }
  if (deliveryAddress.length < 5 || deliveryAddress.length > 300) {
    return res.status(400).json({ error: 'Please enter a delivery address (5-300 characters).' });
  }
  if (notes.length > 500) return res.status(400).json({ error: 'Order notes must be 500 characters or fewer.' });

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (!rawItems.length) return res.status(400).json({ error: 'Your cart is empty.' });
  if (rawItems.length > 40) return res.status(400).json({ error: 'Too many different items in one order.' });

  const merged = new Map();
  for (const raw of rawItems) {
    const id = Number(raw?.food_item_id);
    const quantity = Number(raw?.quantity);
    if (!Number.isInteger(id) || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      return res.status(400).json({ error: 'Invalid item or quantity in your cart.' });
    }
    merged.set(id, (merged.get(id) || 0) + quantity);
  }

  const lines = [];
  let subtotalBaisa = 0;
  for (const [foodItemId, quantity] of merged) {
    if (quantity > 50) return res.status(400).json({ error: 'Maximum quantity per item is 50.' });
    const item = get('SELECT * FROM food_items WHERE id = ?', [foodItemId]);
    if (!item || item.restaurant_id !== restaurant.id) {
      return res.status(400).json({ error: 'One of the items is not on this restaurant menu.' });
    }
    if (!item.is_available) {
      return res.status(409).json({ error: `${item.name} is not available right now. Please remove it from your cart.` });
    }
    const lineTotal = item.price_baisa * quantity;
    subtotalBaisa += lineTotal;
    lines.push({ item, quantity, lineTotal });
  }

  const minOrder = Number(settings.min_order_baisa || 0);
  if (minOrder > 0 && subtotalBaisa < minOrder) {
    return res.status(400).json({ error: `Minimum order for delivery is ${omr(minOrder).toFixed(3)} OMR.` });
  }

  const deliveryFee = Number(settings.delivery_fee_baisa || 0);
  const totalBaisa = subtotalBaisa + deliveryFee;
  const deviceToken = ensureCustomerToken(req, res);

  const order = tx(() => {
    const existing = get('SELECT * FROM customers WHERE phone = ?', [phoneDigits]);
    let customerId;
    if (existing) {
      customerId = existing.id;
      run('UPDATE customers SET name = ?, updated_at = ? WHERE id = ?', [customerName, now(), customerId]);
    } else {
      customerId = run('INSERT INTO customers (name, phone, created_at, updated_at) VALUES (?, ?, ?, ?)', [
        customerName,
        phoneDigits,
        now(),
        now(),
      ]).lastInsertRowid;
    }

    const addressExists = get('SELECT id FROM delivery_addresses WHERE customer_id = ? AND address_text = ?', [
      customerId,
      deliveryAddress,
    ]);
    if (!addressExists) {
      run('INSERT INTO delivery_addresses (customer_id, label, address_text, created_at) VALUES (?, ?, ?, ?)', [
        customerId,
        'Delivery',
        deliveryAddress,
        now(),
      ]);
    }

    const orderNumber = generateOrderNumber();
    const orderId = run(
      `INSERT INTO orders
        (order_number, customer_id, restaurant_id, restaurant_name, status, customer_name, customer_phone,
         delivery_address, delivery_latitude, delivery_longitude, customer_token, payment_method, payment_status,
         notes, admin_notes, subtotal_baisa, delivery_fee_baisa, total_baisa, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'NEW', ?, ?, ?, ?, ?, ?, ?, 'UNPAID', ?, '', ?, ?, ?, ?, ?)`,
      [
        orderNumber,
        customerId,
        restaurant.id,
        restaurant.name,
        customerName,
        phoneDigits,
        deliveryAddress,
        latitude,
        longitude,
        tokenHash(deviceToken),
        paymentMethod,
        notes,
        subtotalBaisa,
        deliveryFee,
        totalBaisa,
        now(),
        now(),
      ],
    ).lastInsertRowid;

    for (const line of lines) {
      run(
        `INSERT INTO order_items (order_id, food_item_id, name, price_baisa, quantity, line_total_baisa)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [orderId, line.item.id, line.item.name, line.item.price_baisa, line.quantity, line.lineTotal],
      );
    }
    run('INSERT INTO order_events (order_id, status, note, created_at) VALUES (?, ?, ?, ?)', [
      orderId,
      'NEW',
      'Order placed by customer',
      now(),
    ]);

    return get('SELECT * FROM orders WHERE id = ?', [orderId]);
  });

  const payload = orderDetail(order);
  // Push the new order to every open admin panel (repeating alarm + banner).
  broadcast('order.created', { order: payload });
  // And straight to this customer's open screens (My Orders / tracking), so the
  // order appears there without waiting for a poll.
  if (order.customer_token) broadcast('order.updated', { order: payload }, order.customer_token);
  // Background alert for admin devices whose dashboard is closed or signed out.
  // Fire-and-forget: a push problem must never fail the customer's order.
  notifyNewOrder({ ...payload, total_omr: payload.total }).catch(() => {});

  let payment = null;
  if (paymentMethod === 'CARD') {
    try {
      const baseUrl = `${isSecureRequest(req) ? 'https' : 'http'}://${req.get('host')}`;
      const session = await createCheckoutSession({ order, baseUrl });
      if (session?.id) {
        run('UPDATE orders SET payment_reference = ? WHERE id = ?', [String(session.id), order.id]);
        payment = { provider: 'stripe', checkout_url: session.url, session_id: session.id };
      }
    } catch (error) {
      payment = {
        provider: 'stripe',
        error: String(error?.message || 'Could not start the card payment. Please retry from your order page.'),
      };
    }
  }

  return res.status(201).json({
    order: orderDetail(get('SELECT * FROM orders WHERE id = ?', [order.id])),
    payment,
  });
});

router.get('/orders/:orderNumber', (req, res) => {
  const orderNumber = String(req.params.orderNumber || '').trim().toUpperCase();
  const phoneDigits = digits(req.query.phone || '');
  if (!phoneDigits) return res.status(400).json({ error: 'Phone number is required to view this order.' });
  const order = get('SELECT * FROM orders WHERE UPPER(order_number) = ?', [orderNumber]);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  const stored = digits(order.customer_phone);
  const matches = stored === phoneDigits || (phoneDigits.length >= 7 && stored.endsWith(phoneDigits));
  if (!matches) return res.status(404).json({ error: 'Order not found.' });
  if (!order.customer_token) {
    // Legacy order: remember the device that proved ownership so it shows up
    // in "My Orders" without asking for the number again.
    run('UPDATE orders SET customer_token = ? WHERE id = ?', [tokenHash(ensureCustomerToken(req, res)), order.id]);
  }
  res.json({ order: orderDetail(get('SELECT * FROM orders WHERE id = ?', [order.id])) });
});

/* My Orders: identified by the device session cookie, never by an order number. */
router.get('/my/orders', (req, res) => {
  const token = customerToken(req);
  if (!token) return res.json({ orders: [] });
  const rows = all('SELECT * FROM orders WHERE customer_token = ? ORDER BY id DESC LIMIT 50', [tokenHash(token)]);
  res.json({ orders: rows.map(orderDetail) });
});

router.get('/my/orders/:orderNumber', (req, res) => {
  const token = customerToken(req);
  if (!token) return res.status(404).json({ error: 'Order not found.' });
  const orderNumber = String(req.params.orderNumber || '').trim().toUpperCase();
  const order = get('SELECT * FROM orders WHERE UPPER(order_number) = ? AND customer_token = ?', [
    orderNumber,
    tokenHash(token),
  ]);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  res.json({ order: orderDetail(order) });
});

/*
 * Live stream for the customer app.
 *
 * A device with a session cookie subscribes with its own key and receives only
 * its orders; without a cookie the stream still carries public menu/branding
 * updates but never another customer's order.
 */
router.get('/events', (req, res) => {
  const token = customerToken(req);
  openEventStream(req, res, { key: token ? tokenHash(token) : `anon:${crypto.randomUUID()}` });
});

/* Reverse geocoding proxy (OpenStreetMap Nominatim, no API key required). */
const geocodeCache = new Map();

router.get('/payment-config', (req, res) => {
  res.json(publicPaymentConfig());
});

/** Server-side confirmation that Stripe actually charged this order. */
router.get('/payments/verify', async (req, res) => {
  const sessionId = String(req.query.session_id || '').trim();
  const orderNumber = String(req.query.order_number || '').trim();
  if (!sessionId || !orderNumber) return res.status(400).json({ error: 'Missing payment reference.' });
  if (!cardPaymentsEnabled()) return res.status(503).json({ error: 'Card payments are not configured.' });
  const order = get('SELECT * FROM orders WHERE order_number = ?', [orderNumber]);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  try {
    const session = await retrieveCheckoutSession(sessionId);
    if (!session || String(session.client_reference_id) !== String(order.id)) {
      return res.status(400).json({ error: 'That payment does not belong to this order.' });
    }
    if (session.payment_status === 'paid' && order.payment_status !== 'PAID') {
      const at = now();
      run(
        "UPDATE orders SET payment_status = 'PAID', paid_at = ?, payment_reference = ?, updated_at = ? WHERE id = ?",
        [at, String(session.payment_intent || session.id || ''), at, order.id],
      );
      const updated = get('SELECT * FROM orders WHERE id = ?', [order.id]);
      broadcast('order.updated', { order: orderDetail(updated) });
      return res.json({ paid: true, order: orderDetail(updated) });
    }
    return res.json({
      paid: order.payment_status === 'PAID',
      payment_status: session.payment_status,
      order: orderDetail(order),
    });
  } catch (error) {
    return res.status(502).json({ error: String(error?.message || 'Could not confirm the card payment.') });
  }
});

/** Restart a card payment for an unpaid order. Ownership is proven with the
 *  order number plus the phone number used for the order. */
router.post(
  '/payments/checkout',
  rateLimit({ key: 'pay-checkout', limit: 20, windowMs: 10 * 60 * 1000 }),
  sameOriginOnly,
  async (req, res) => {
    if (!cardPaymentsEnabled()) return res.status(503).json({ error: 'Card payments are not configured.' });
    const orderNumber = String(req.body?.order_number || '').trim();
    const phone = digits(req.body?.phone);
    const order = get('SELECT * FROM orders WHERE order_number = ?', [orderNumber]);
    if (!order || !phone || digits(order.customer_phone) !== phone) {
      return res.status(404).json({ error: 'We could not find that order for this phone number.' });
    }
    if (order.payment_method !== 'CARD') return res.status(400).json({ error: 'This order is paid in cash on delivery.' });
    if (order.payment_status === 'PAID') return res.status(409).json({ error: 'This order is already paid.' });
    if (order.status === 'CANCELLED') return res.status(409).json({ error: 'This order was cancelled.' });
    try {
      const baseUrl = `${isSecureRequest(req) ? 'https' : 'http'}://${req.get('host')}`;
      const session = await createCheckoutSession({ order, baseUrl });
      run('UPDATE orders SET payment_reference = ? WHERE id = ?', [String(session.id), order.id]);
      return res.json({ checkout_url: session.url });
    } catch (error) {
      return res.status(502).json({ error: String(error?.message || 'Could not start the card payment.') });
    }
  },
);

router.get('/geo/reverse', rateLimit({ key: 'geo-reverse', limit: 90, windowMs: 10 * 60 * 1000 }), async (req, res) => {
  const latitude = parseCoord(req.query.lat, 90);
  const longitude = parseCoord(req.query.lon, 180);
  if (latitude === null || longitude === null || Number.isNaN(latitude) || Number.isNaN(longitude)) {
    return res.status(400).json({ error: 'Latitude and longitude are required.' });
  }

  const key = `${latitude.toFixed(5)},${longitude.toFixed(5)}`;
  const cached = geocodeCache.get(key);
  if (cached) return res.json({ address: cached, source: 'openstreetmap', cached: true });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const url = new URL('https://nominatim.openstreetmap.org/reverse');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('lat', String(latitude));
    url.searchParams.set('lon', String(longitude));
    url.searchParams.set('zoom', '18');
    url.searchParams.set('addressdetails', '1');
    const response = await fetch(url, {
      headers: { 'User-Agent': 'MYFOOD/1.0 (food delivery checkout)', Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`geocoder responded ${response.status}`);
    const payload = await response.json();
    const address = formatAddress(payload);
    if (!address) throw new Error('no address returned');
    geocodeCache.set(key, address);
    if (geocodeCache.size > 400) geocodeCache.delete(geocodeCache.keys().next().value);
    return res.json({ address, source: 'openstreetmap' });
  } catch {
    // The customer can always type the address themselves.
    return res.json({ address: '', source: 'unavailable', fallback: true });
  } finally {
    clearTimeout(timer);
  }
});

router.get('/uploads/:id', (req, res) => {
  const row = get('SELECT mime, data FROM uploads WHERE id = ?', [req.params.id]);
  if (!row) return res.status(404).json({ error: 'Not found.' });
  res.set('Content-Type', row.mime);
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.set('X-Content-Type-Options', 'nosniff');
  res.send(Buffer.from(row.data));
});

export default router;
