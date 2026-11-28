import { Router } from 'express';
import crypto from 'node:crypto';
import { all, get, run, tx } from '../db.js';
import { rateLimit, sameOriginOnly } from '../auth.js';
import { foodOut, orderOut, restaurantOut, settingsOut, omr } from '../serialize.js';

const router = Router();
const now = () => new Date().toISOString();
const digits = (value) => String(value ?? '').replace(/\D/g, '');
const settingsRow = () => get('SELECT * FROM business_settings WHERE id = 1');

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

router.post('/orders', rateLimit({ key: 'create-order', limit: 30, windowMs: 10 * 60 * 1000 }), sameOriginOnly, (req, res) => {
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
         delivery_address, notes, admin_notes, subtotal_baisa, delivery_fee_baisa, total_baisa, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'NEW', ?, ?, ?, ?, '', ?, ?, ?, ?, ?)`,
      [
        orderNumber,
        customerId,
        restaurant.id,
        restaurant.name,
        customerName,
        phoneDigits,
        deliveryAddress,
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

  const items = all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [order.id]);
  const events = all('SELECT * FROM order_events WHERE order_id = ? ORDER BY id', [order.id]);
  res.status(201).json({ order: orderOut(order, items, events) });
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
  const items = all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [order.id]);
  const events = all('SELECT * FROM order_events WHERE order_id = ? ORDER BY id', [order.id]);
  res.json({ order: orderOut(order, items, events) });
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
