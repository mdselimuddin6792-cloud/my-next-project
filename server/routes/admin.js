import { Router } from 'express';
import crypto from 'node:crypto';
import multer from 'multer';
import { all, get, run, tx } from '../db.js';
import {
  clearSessionCookie,
  createSession,
  destroySession,
  hashPassword,
  rateLimit,
  requireAdmin,
  sameOriginOnly,
  sessionCookie,
  sessionFromRequest,
  verifyPassword,
} from '../auth.js';
import { foodOut, orderOut, restaurantOut, settingsOut } from '../serialize.js';
import { broadcast, openEventStream } from '../events.js';
import { ALARM_SOUNDS, THEME_PRESETS } from '../constants.js';
import { removeSubscription, saveSubscription, sendTestPush, subscriptionStatus } from '../push.js';
import { CATEGORY_ICONS, ORDER_STATUSES, STATUS_FLOW } from '../constants.js';

const router = Router();
const now = () => new Date().toISOString();
const str = (value) => (value === null || value === undefined ? '' : String(value).trim());
const bad = (res, message, status = 400) => res.status(status).json({ error: message });

/*
 * Any saved change to restaurants, food, categories, pricing or branding is
 * pushed to every open customer screen at once, so the customer app shows the
 * new price/menu/theme immediately instead of on the next poll.
 */
router.use((req, res, next) => {
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) return next();
  if (!/^\/(restaurants|food|categories|settings)(\/|$)/.test(req.path)) return next();
  const sendJson = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode < 400) {
      broadcast('catalog.updated', { kind: req.path.split('/')[1], at: now() }, 'all');
    }
    return sendJson(body);
  };
  next();
});

function toBaisa(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.round(number * 1000);
}

function boolInt(value, fallback) {
  if (value === undefined) return fallback;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return value ? 1 : 0;
  const text = String(value).toLowerCase();
  return text === 'true' || text === '1' || text === 'yes' ? 1 : 0;
}

function isAllowedImageUrl(value) {
  if (!value) return true;
  if (value.startsWith('data:image/')) return value.length < 3_000_000;
  if (value.startsWith('/api/uploads/') || value.startsWith('/brand/')) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Authentication (publicly reachable, throttled)                      */
/* ------------------------------------------------------------------ */

router.post('/login', rateLimit({ key: 'admin-login', limit: 10, windowMs: 10 * 60 * 1000 }), sameOriginOnly, (req, res) => {
  const username = str(req.body?.username);
  const password = String(req.body?.password ?? '');
  if (!username || !password) return bad(res, 'Username and password are required.');
  const admin = get('SELECT * FROM admins WHERE username = ?', [username]);
  if (!admin || !verifyPassword(password, admin.password_hash)) {
    return res.status(401).json({ error: 'Invalid username or password.' });
  }
  const { token } = createSession(admin.id);
  res.set('Set-Cookie', sessionCookie(req, token));
  return res.json({ admin: { id: admin.id, username: admin.username, display_name: admin.display_name } });
});

router.post('/logout', (req, res) => {
  const session = sessionFromRequest(req);
  if (session) destroySession(session.token);
  res.set('Set-Cookie', clearSessionCookie(req));
  res.json({ ok: true });
});

/* Everything below requires an authenticated administrator. */
router.use(requireAdmin);

router.get('/me', (req, res) => {
  res.json({ admin: { id: req.admin.adminId, username: req.admin.username, display_name: req.admin.displayName } });
});

router.post('/password', sameOriginOnly, (req, res) => {
  const current = String(req.body?.current_password ?? '');
  const next = String(req.body?.new_password ?? '');
  if (next.length < 8) return bad(res, 'New password must be at least 8 characters.');
  const admin = get('SELECT * FROM admins WHERE id = ?', [req.admin.adminId]);
  if (!admin || !verifyPassword(current, admin.password_hash)) return res.status(401).json({ error: 'Current password is incorrect.' });
  run('UPDATE admins SET password_hash = ? WHERE id = ?', [hashPassword(next), admin.id]);
  run('DELETE FROM sessions WHERE admin_id = ? AND token <> ?', [admin.id, req.admin.token]);
  return res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Dashboard                                                          */
/* ------------------------------------------------------------------ */

router.get('/stats', (req, res) => {
  const byStatus = all('SELECT status, COUNT(*) AS count FROM orders GROUP BY status');
  const statusCounts = Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0]));
  for (const row of byStatus) statusCounts[row.status] = Number(row.count);
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const today = get(
    `SELECT COUNT(*) AS orders, COALESCE(SUM(total_baisa), 0) AS revenue
       FROM orders WHERE created_at >= ? AND status <> 'CANCELLED'`,
    [startOfDay.toISOString()],
  );
  const totals = get(
    `SELECT COUNT(*) AS orders, COALESCE(SUM(CASE WHEN status = 'DELIVERED' THEN total_baisa ELSE 0 END), 0) AS revenue
       FROM orders`,
  );
  const counts = {
    restaurants: Number(get('SELECT COUNT(*) AS c FROM restaurants')?.c || 0),
    categories: Number(get('SELECT COUNT(*) AS c FROM categories')?.c || 0),
    food_items: Number(get('SELECT COUNT(*) AS c FROM food_items')?.c || 0),
    customers: Number(get('SELECT COUNT(*) AS c FROM customers')?.c || 0),
  };
  const recent = all('SELECT * FROM orders ORDER BY id DESC LIMIT 5');
  const paidRow = get(
    "SELECT COUNT(*) AS paid, COALESCE(SUM(total_baisa), 0) AS amount FROM orders WHERE payment_status = 'PAID'",
  );
  const unpaidRow = get(
    "SELECT COUNT(*) AS unpaid FROM orders WHERE payment_status <> 'PAID' AND status <> 'CANCELLED'",
  );
  const cashPendingRow = get(
    "SELECT COUNT(*) AS cash_pending FROM orders WHERE payment_status <> 'PAID' AND payment_method = 'CASH' AND status IN ('NEW','ACCEPTED','GOING_TO_RESTAURANT','ARRIVED_AT_RESTAURANT','PICKED_UP','GOING_TO_CUSTOMER','PREPARING','READY','OUT_FOR_DELIVERY')",
  );
  res.json({
    status_counts: statusCounts,
    payments: {
      paid_orders: Number(paidRow?.paid || 0),
      paid_amount: Number(paidRow?.amount || 0) / 1000,
      unpaid_orders: Number(unpaidRow?.unpaid || 0),
      cash_pending: Number(cashPendingRow?.cash_pending || 0),
    },
    active_orders:
      statusCounts.NEW +
      statusCounts.ACCEPTED +
      statusCounts.GOING_TO_RESTAURANT +
      statusCounts.ARRIVED_AT_RESTAURANT +
      statusCounts.PICKED_UP +
      statusCounts.GOING_TO_CUSTOMER +
      statusCounts.PREPARING +
      statusCounts.READY +
      statusCounts.OUT_FOR_DELIVERY,
    today_orders: Number(today?.orders || 0),
    today_revenue: Number(today?.revenue || 0) / 1000,
    total_orders: Number(totals?.orders || 0),
    total_revenue: Number(totals?.revenue || 0) / 1000,
    counts,
    recent_orders: recent.map((row) => orderOut(row)),
  });
});

/* ------------------------------------------------------------------ */
/* Restaurants                                                        */
/* ------------------------------------------------------------------ */

router.get('/restaurants', (req, res) => {
  const rows = all(
    `SELECT r.*, (SELECT COUNT(*) FROM food_items f WHERE f.restaurant_id = r.id) AS item_count
       FROM restaurants r ORDER BY r.sort_order, r.id`,
  );
  res.json({ restaurants: rows.map(restaurantOut) });
});

function validateRestaurant(body, { partial = false } = {}) {
  const errors = [];
  const values = {};
  if (!partial || body.name !== undefined) {
    const name = str(body.name);
    if (name.length < 2 || name.length > 80) errors.push('Restaurant name must be 2-80 characters.');
    values.name = name;
  }
  if (!partial || body.description !== undefined) {
    const description = str(body.description);
    if (description.length > 500) errors.push('Description must be 500 characters or fewer.');
    values.description = description;
  }
  if (!partial || body.image_url !== undefined) {
    const imageUrl = str(body.image_url);
    if (!isAllowedImageUrl(imageUrl)) errors.push('Image must be an uploaded file or an http(s) URL.');
    values.image_url = imageUrl;
  }
  if (!partial || body.cuisine !== undefined) {
    const cuisine = str(body.cuisine);
    if (cuisine.length > 40) errors.push('Cuisine must be 40 characters or fewer.');
    values.cuisine = cuisine;
  }
  // Pickup address for the rider, plus optional map coordinates.
  if (!partial || body.address !== undefined) {
    const address = str(body.address);
    if (address.length > 200) errors.push('Address must be 200 characters or fewer.');
    values.address = address;
  }
  if (!partial || body.latitude !== undefined || body.longitude !== undefined) {
    const lat = body.latitude === undefined || body.latitude === null || body.latitude === '' ? null : Number(body.latitude);
    const lng =
      body.longitude === undefined || body.longitude === null || body.longitude === '' ? null : Number(body.longitude);
    if (lat !== null && (!Number.isFinite(lat) || Math.abs(lat) > 90)) errors.push('Latitude must be between -90 and 90.');
    if (lng !== null && (!Number.isFinite(lng) || Math.abs(lng) > 180)) {
      errors.push('Longitude must be between -180 and 180.');
    }
    if ((lat === null) !== (lng === null)) errors.push('Latitude and longitude must be provided together.');
    values.latitude = lat;
    values.longitude = lng;
  }
  if (!partial || body.is_open !== undefined) values.is_open = boolInt(body.is_open, 1);
  if (!partial || body.is_active !== undefined) values.is_active = boolInt(body.is_active, 1);
  if (!partial || body.sort_order !== undefined) values.sort_order = Number(body.sort_order) || 0;
  return { errors, values };
}

router.post('/restaurants', sameOriginOnly, (req, res) => {
  const { errors, values } = validateRestaurant(req.body || {});
  if (errors.length) return bad(res, errors[0]);
  const id = run(
    `INSERT INTO restaurants (name, description, image_url, cuisine, address, latitude, longitude, is_open, is_active, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      values.name,
      values.description,
      values.image_url,
      values.cuisine,
      values.address,
      values.latitude,
      values.longitude,
      values.is_open,
      values.is_active,
      values.sort_order,
      now(),
      now(),
    ],
  ).lastInsertRowid;
  res.status(201).json({ restaurant: restaurantOut(get('SELECT * FROM restaurants WHERE id = ?', [id])) });
});

router.patch('/restaurants/:id', sameOriginOnly, (req, res) => {
  const id = Number(req.params.id);
  const existing = get('SELECT * FROM restaurants WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Restaurant not found.' });
  const { errors, values } = validateRestaurant(req.body || {}, { partial: true });
  if (errors.length) return bad(res, errors[0]);
  const fields = Object.keys(values);
  if (!fields.length) return bad(res, 'Nothing to update.');
  const assignments = fields.map((field) => `${field} = ?`).join(', ');
  run(`UPDATE restaurants SET ${assignments}, updated_at = ? WHERE id = ?`, [...fields.map((f) => values[f]), now(), id]);
  res.json({ restaurant: restaurantOut(get('SELECT * FROM restaurants WHERE id = ?', [id])) });
});

router.delete('/restaurants/:id', sameOriginOnly, (req, res) => {
  const id = Number(req.params.id);
  const existing = get('SELECT id FROM restaurants WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Restaurant not found.' });
  run('DELETE FROM restaurants WHERE id = ?', [id]);
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Categories                                                         */
/* ------------------------------------------------------------------ */

router.get('/categories', (req, res) => {
  const rows = all(
    `SELECT c.*, (SELECT COUNT(*) FROM food_items f WHERE f.category_id = c.id) AS item_count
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

router.post('/categories', sameOriginOnly, (req, res) => {
  const name = str(req.body?.name);
  if (name.length < 2 || name.length > 40) return bad(res, 'Category name must be 2-40 characters.');
  if (get('SELECT id FROM categories WHERE LOWER(name) = LOWER(?)', [name])) return bad(res, 'That category already exists.', 409);
  const icon = CATEGORY_ICONS.includes(str(req.body?.icon)) ? str(req.body.icon) : 'other';
  const id = run('INSERT INTO categories (name, icon, sort_order, created_at) VALUES (?, ?, ?, ?)', [
    name,
    icon,
    Number(req.body?.sort_order) || 0,
    now(),
  ]).lastInsertRowid;
  res.status(201).json({ category: get('SELECT * FROM categories WHERE id = ?', [id]) });
});

router.patch('/categories/:id', sameOriginOnly, (req, res) => {
  const id = Number(req.params.id);
  const existing = get('SELECT * FROM categories WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Category not found.' });
  const name = req.body?.name === undefined ? existing.name : str(req.body.name);
  if (name.length < 2 || name.length > 40) return bad(res, 'Category name must be 2-40 characters.');
  const duplicate = get('SELECT id FROM categories WHERE LOWER(name) = LOWER(?) AND id <> ?', [name, id]);
  if (duplicate) return bad(res, 'Another category already uses that name.', 409);
  const icon = CATEGORY_ICONS.includes(str(req.body?.icon)) ? str(req.body.icon) : existing.icon;
  const sortOrder = req.body?.sort_order === undefined ? existing.sort_order : Number(req.body.sort_order) || 0;
  run('UPDATE categories SET name = ?, icon = ?, sort_order = ? WHERE id = ?', [name, icon, sortOrder, id]);
  res.json({ category: get('SELECT * FROM categories WHERE id = ?', [id]) });
});

router.delete('/categories/:id', sameOriginOnly, (req, res) => {
  const id = Number(req.params.id);
  const existing = get('SELECT id FROM categories WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Category not found.' });
  const affected = Number(get('SELECT COUNT(*) AS c FROM food_items WHERE category_id = ?', [id])?.c || 0);
  run('DELETE FROM categories WHERE id = ?', [id]);
  res.json({ ok: true, unassigned_items: affected });
});

/* ------------------------------------------------------------------ */
/* Food items                                                         */
/* ------------------------------------------------------------------ */

router.get('/food', (req, res) => {
  const params = [];
  let where = 'WHERE 1 = 1';
  if (req.query.restaurant_id) {
    where += ' AND f.restaurant_id = ?';
    params.push(Number(req.query.restaurant_id));
  }
  if (req.query.category_id) {
    where += ' AND f.category_id = ?';
    params.push(Number(req.query.category_id));
  }
  const q = str(req.query.q);
  if (q) {
    where += ' AND f.name LIKE ?';
    params.push(`%${q}%`);
  }
  const rows = all(
    `SELECT f.*, r.name AS restaurant_name, r.is_open AS restaurant_is_open, c.name AS category_name
       FROM food_items f
       JOIN restaurants r ON r.id = f.restaurant_id
       LEFT JOIN categories c ON c.id = f.category_id
       ${where}
      ORDER BY r.sort_order, f.sort_order, f.id`,
    params,
  );
  res.json({ items: rows.map(foodOut) });
});

function validateFood(body, { partial = false } = {}) {
  const errors = [];
  const values = {};
  if (!partial || body.restaurant_id !== undefined) {
    const restaurantId = Number(body.restaurant_id);
    if (!Number.isInteger(restaurantId) || !get('SELECT id FROM restaurants WHERE id = ?', [restaurantId])) {
      errors.push('Choose a valid restaurant.');
    }
    values.restaurant_id = restaurantId;
  }
  if (!partial || body.category_id !== undefined) {
    const raw = body.category_id;
    if (raw === null || raw === '' || raw === undefined) {
      values.category_id = null;
    } else {
      const categoryId = Number(raw);
      if (!get('SELECT id FROM categories WHERE id = ?', [categoryId])) errors.push('Choose a valid category.');
      values.category_id = categoryId;
    }
  }
  if (!partial || body.name !== undefined) {
    const name = str(body.name);
    if (name.length < 2 || name.length > 80) errors.push('Food name must be 2-80 characters.');
    values.name = name;
  }
  if (!partial || body.description !== undefined) {
    const description = str(body.description);
    if (description.length > 500) errors.push('Description must be 500 characters or fewer.');
    values.description = description;
  }
  if (!partial || body.price !== undefined || body.price_baisa !== undefined) {
    const priceBaisa = body.price_baisa !== undefined ? Math.round(Number(body.price_baisa)) : toBaisa(body.price);
    if (!Number.isFinite(priceBaisa) || priceBaisa <= 0 || priceBaisa > 100_000) errors.push('Enter a price greater than 0 OMR.');
    values.price_baisa = priceBaisa;
  }
  if (!partial || body.old_price !== undefined || body.old_price_baisa !== undefined) {
    const raw = body.old_price_baisa !== undefined ? Number(body.old_price_baisa) : toBaisa(body.old_price);
    if (raw === null || raw === undefined || !Number.isFinite(raw) || raw <= 0) {
      values.old_price_baisa = null;
    } else {
      values.old_price_baisa = Math.round(raw);
    }
  }
  if (!partial || body.image_url !== undefined) {
    const imageUrl = str(body.image_url);
    if (!isAllowedImageUrl(imageUrl)) errors.push('Image must be an uploaded file or an http(s) URL.');
    values.image_url = imageUrl;
  }
  if (!partial || body.is_available !== undefined) values.is_available = boolInt(body.is_available, 1);
  if (!partial || body.is_featured !== undefined) values.is_featured = boolInt(body.is_featured, 0);
  if (!partial || body.sort_order !== undefined) values.sort_order = Number(body.sort_order) || 0;
  return { errors, values };
}

router.post('/food', sameOriginOnly, (req, res) => {
  const { errors, values } = validateFood(req.body || {});
  if (errors.length) return bad(res, errors[0]);
  if (values.old_price_baisa && values.old_price_baisa <= values.price_baisa) {
    return bad(res, 'Original price must be higher than the selling price.');
  }
  const id = run(
    `INSERT INTO food_items
      (restaurant_id, category_id, name, description, price_baisa, old_price_baisa, image_url,
       is_available, is_featured, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      values.restaurant_id,
      values.category_id,
      values.name,
      values.description,
      values.price_baisa,
      values.old_price_baisa,
      values.image_url,
      values.is_available,
      values.is_featured,
      values.sort_order,
      now(),
      now(),
    ],
  ).lastInsertRowid;
  res.status(201).json({ item: foodOut(get('SELECT * FROM food_items WHERE id = ?', [id])) });
});

router.patch('/food/:id', sameOriginOnly, (req, res) => {
  const id = Number(req.params.id);
  const existing = get('SELECT * FROM food_items WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Food item not found.' });
  const { errors, values } = validateFood(req.body || {}, { partial: true });
  if (errors.length) return bad(res, errors[0]);
  const fields = Object.keys(values);
  if (!fields.length) return bad(res, 'Nothing to update.');
  const nextPrice = values.price_baisa ?? existing.price_baisa;
  const nextOldPrice = values.old_price_baisa === undefined ? existing.old_price_baisa : values.old_price_baisa;
  if (nextOldPrice && nextOldPrice <= nextPrice) {
    return bad(res, 'Original price must be higher than the selling price.');
  }
  const assignments = fields.map((field) => `${field} = ?`).join(', ');
  run(`UPDATE food_items SET ${assignments}, updated_at = ? WHERE id = ?`, [...fields.map((f) => values[f]), now(), id]);
  res.json({ item: foodOut(get('SELECT * FROM food_items WHERE id = ?', [id])) });
});

router.delete('/food/:id', sameOriginOnly, (req, res) => {
  const id = Number(req.params.id);
  if (!get('SELECT id FROM food_items WHERE id = ?', [id])) return res.status(404).json({ error: 'Food item not found.' });
  run('DELETE FROM food_items WHERE id = ?', [id]);
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Orders                                                             */
/* ------------------------------------------------------------------ */

function ordersWithItems(rows) {
  return rows.map((row) => {
    const items = all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [row.id]);
    const events = all('SELECT * FROM order_events WHERE order_id = ? ORDER BY id', [row.id]);
    // Rider screens need the pickup point and the assigned rider.
    const restaurant = row.restaurant_id
      ? get('SELECT name, address, latitude, longitude FROM restaurants WHERE id = ?', [row.restaurant_id])
      : null;
    const rider = row.rider_id ? get('SELECT name FROM riders WHERE id = ?', [row.rider_id]) : null;
    return orderOut(
      {
        ...row,
        restaurant_address: restaurant?.address || '',
        restaurant_latitude: restaurant?.latitude ?? null,
        restaurant_longitude: restaurant?.longitude ?? null,
        rider_name: rider?.name || '',
      },
      items,
      events,
    );
  });
}

/* Live stream: new orders and status changes reach open admin panels. */
/* ------------------------------------------------------------------ */
/* Background push alerts for admin devices                            */
/* ------------------------------------------------------------------ */

router.get('/push/status', (req, res) => {
  res.json({ push: subscriptionStatus() });
});

/* A device subscription is stored independently of the session, so alerts keep
   arriving after the admin signs out or closes the dashboard. */
router.post('/push/subscribe', sameOriginOnly, (req, res) => {
  try {
    const push = saveSubscription({
      subscription: req.body?.subscription,
      adminId: req.admin?.id ?? null,
      userAgent: req.get('user-agent') || '',
    });
    res.status(201).json({ push });
  } catch (error) {
    res.status(error.status || 400).json({ error: String(error.message || 'Could not register this device.') });
  }
});

router.post('/push/unsubscribe', sameOriginOnly, (req, res) => {
  const push = removeSubscription(req.body?.endpoint || '');
  res.json({ push });
});

router.post('/push/test', sameOriginOnly, async (req, res) => {
  try {
    const result = await sendTestPush({ adminName: req.admin?.username || '' });
    if (!result.total) {
      return res.status(409).json({ error: 'No registered devices yet. Enable notifications on this phone first.', ...result });
    }
    res.json(result);
  } catch (error) {
    res.status(502).json({ error: String(error?.message || 'Test notification failed.') });
  }
});

router.get('/events', (req, res) => {
  openEventStream(req, res);
});

router.get('/orders', (req, res) => {
  const params = [];
  let where = 'WHERE 1 = 1';
  const status = str(req.query.status).toUpperCase();
  if (status && ORDER_STATUSES.includes(status)) {
    where += ' AND status = ?';
    params.push(status);
  }
  const q = str(req.query.q);
  if (q) {
    where += ' AND (order_number LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ?)';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (str(req.query.unacknowledged) === '1') where += ' AND acknowledged_at IS NULL';
  // Rider views: live work, finished deliveries and the full history.
  const scope = str(req.query.scope).toLowerCase();
  if (scope === 'active') where += " AND status NOT IN ('DELIVERED', 'CANCELLED')";
  if (scope === 'completed') where += " AND status = 'DELIVERED'";
  if (scope === 'today') where += " AND date(created_at) = date('now')";
  if (scope === 'history') where += " AND status IN ('DELIVERED', 'CANCELLED')";
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 200);
  const rows = all(`SELECT * FROM orders ${where} ORDER BY id DESC LIMIT ${limit}`, params);
  res.json({ orders: ordersWithItems(rows) });
});

router.get('/orders/:id', (req, res) => {
  const id = Number(req.params.id);
  const row = get('SELECT * FROM orders WHERE id = ?', [id]);
  if (!row) return res.status(404).json({ error: 'Order not found.' });
  res.json({ order: ordersWithItems([row])[0] });
});

/* The admin saw the order: stop the alarm for it, permanently. */
router.post('/orders/:id/acknowledge', sameOriginOnly, (req, res) => {
  const id = Number(req.params.id);
  const order = get('SELECT * FROM orders WHERE id = ?', [id]);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  if (!order.acknowledged_at) {
    run('UPDATE orders SET acknowledged_at = ? WHERE id = ?', [now(), id]);
    broadcast('order.acknowledged', { id, order_number: order.order_number });
  }
  res.json({ order: ordersWithItems([get('SELECT * FROM orders WHERE id = ?', [id])])[0] });
});

function updateOrder(req, res) {
  const id = Number(req.params.id);
  const order = get('SELECT * FROM orders WHERE id = ?', [id]);
  if (!order) return res.status(404).json({ error: 'Order not found.' });

  const status = req.body?.status === undefined ? null : str(req.body.status).toUpperCase();
  const adminNotes = req.body?.admin_notes === undefined ? null : str(req.body.admin_notes);
  if (adminNotes !== null && adminNotes.length > 500) return bad(res, 'Order notes must be 500 characters or fewer.');
  const paymentStatus =
    req.body?.payment_status === undefined ? null : str(req.body.payment_status).toUpperCase();
  if (paymentStatus !== null && !['PAID', 'UNPAID'].includes(paymentStatus)) {
    return bad(res, 'Payment status must be PAID or UNPAID.');
  }
  if (!status && adminNotes === null && paymentStatus === null) return bad(res, 'Nothing to update.');

  if (status && status !== order.status) {
    if (!ORDER_STATUSES.includes(status)) return bad(res, 'Unknown order status.');
    const allowed = STATUS_FLOW[order.status] || [];
    if (!allowed.includes(status)) {
      return res.status(409).json({
        error: `Order cannot move from ${order.status} to ${status}.`,
        allowed,
      });
    }
  }

  tx(() => {
    if (status && status !== order.status) {
      // Moving an order forward means the admin has seen it. Single-admin mode
      // assigns the owner rider automatically; the column already exists so a
      // rider picker can be added later without touching the schema again.
      run(
        `UPDATE orders
            SET status = ?,
                acknowledged_at = COALESCE(acknowledged_at, ?),
                rider_id = COALESCE(rider_id, (SELECT id FROM riders WHERE is_active = 1 ORDER BY id LIMIT 1)),
                updated_at = ?
          WHERE id = ?`,
        [status, now(), now(), id],
      );
      run('INSERT INTO order_events (order_id, status, note, created_at) VALUES (?, ?, ?, ?)', [
        id,
        status,
        adminNotes || `Status changed to ${status}`,
        now(),
      ]);
    }
    if (adminNotes !== null) {
      run('UPDATE orders SET admin_notes = ?, updated_at = ? WHERE id = ?', [adminNotes, now(), id]);
    }
    if (paymentStatus !== null && paymentStatus !== (order.payment_status || 'UNPAID')) {
      run('UPDATE orders SET payment_status = ?, paid_at = ?, updated_at = ? WHERE id = ?', [
        paymentStatus,
        paymentStatus === 'PAID' ? now() : null,
        now(),
        id,
      ]);
    }
  });

  const updatedRow = get('SELECT * FROM orders WHERE id = ?', [id]);
  const updated = ordersWithItems([updatedRow])[0];
  // Admin panels get every order event; the customer gets only their own order,
  // so the tracking page changes the instant the status is saved.
  broadcast('order.updated', { order: updated }, updatedRow.customer_token || null);
  res.json({ order: updated });
}

router.patch('/orders/:id', sameOriginOnly, updateOrder);

/* Rider quick actions used by the mobile rider panel. */
router.post('/orders/:id/accept', sameOriginOnly, (req, res) => {
  req.body = { ...(req.body || {}), status: 'ACCEPTED' };
  return updateOrder(req, res);
});

router.post('/orders/:id/reject', sameOriginOnly, (req, res) => {
  const reason = str(req.body?.reason).slice(0, 500);
  req.body = { ...(req.body || {}), status: 'CANCELLED', admin_notes: reason || 'Rejected by the rider' };
  return updateOrder(req, res);
});

/* ------------------------------------------------------------------ */
/* Riders                                                             */
/* ------------------------------------------------------------------ */

/* Single admin/rider mode: the owner is the only rider. The table and the
   order.rider_id column are already in place so multi-rider assignment can be
   switched on later without a schema change. */
router.get('/riders', (req, res) => {
  const rows = all(
    `SELECT r.*, a.username AS admin_username
       FROM riders r LEFT JOIN admins a ON a.id = r.admin_id
      ORDER BY r.is_active DESC, r.id`,
  );
  res.json({
    mode: 'single',
    riders: rows.map((row) => ({
      id: row.id,
      name: row.name,
      phone: row.phone || '',
      is_active: !!row.is_active,
      admin_username: row.admin_username || '',
    })),
  });
});

/* ------------------------------------------------------------------ */
/* Customers                                                          */
/* ------------------------------------------------------------------ */

router.get('/customers', (req, res) => {
  const params = [];
  let where = 'WHERE 1 = 1';
  const q = str(req.query.q);
  if (q) {
    where += ' AND (c.name LIKE ? OR c.phone LIKE ?)';
    params.push(`%${q}%`, `%${q}%`);
  }
  const rows = all(
    `SELECT c.*,
            (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS orders_count,
            (SELECT COALESCE(SUM(o.total_baisa), 0) FROM orders o WHERE o.customer_id = c.id AND o.status <> 'CANCELLED') AS spent_baisa,
            (SELECT MAX(o.created_at) FROM orders o WHERE o.customer_id = c.id) AS last_order_at
       FROM customers c ${where}
      ORDER BY c.updated_at DESC LIMIT 200`,
    params,
  );
  res.json({
    customers: rows.map((row) => ({
      id: row.id,
      name: row.name,
      phone: row.phone,
      orders_count: Number(row.orders_count),
      total_spent: Number(row.spent_baisa) / 1000,
      last_order_at: row.last_order_at,
      created_at: row.created_at,
    })),
  });
});

router.get('/customers/:id', (req, res) => {
  const id = Number(req.params.id);
  const customer = get('SELECT * FROM customers WHERE id = ?', [id]);
  if (!customer) return res.status(404).json({ error: 'Customer not found.' });
  const orders = all('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 50', [id]);
  const addresses = all('SELECT * FROM delivery_addresses WHERE customer_id = ? ORDER BY id DESC', [id]);
  res.json({
    customer: { id: customer.id, name: customer.name, phone: customer.phone, created_at: customer.created_at },
    addresses: addresses.map((row) => ({ id: row.id, label: row.label, address_text: row.address_text })),
    orders: ordersWithItems(orders),
  });
});

/* ------------------------------------------------------------------ */
/* Business settings                                                  */
/* ------------------------------------------------------------------ */

router.get('/settings', (req, res) => {
  res.json({ settings: settingsOut(get('SELECT * FROM business_settings WHERE id = 1')) });
});

router.patch('/settings', sameOriginOnly, (req, res) => {
  const body = req.body || {};
  const existing = get('SELECT * FROM business_settings WHERE id = 1');
  if (!existing) return res.status(503).json({ error: 'Settings are not initialised.' });

  const updates = {};
  if (body.business_name !== undefined) {
    const name = str(body.business_name);
    if (name.length < 1 || name.length > 60) return bad(res, 'Business name must be 1-60 characters.');
    updates.business_name = name;
  }
  if (body.tagline !== undefined) {
    const tagline = str(body.tagline);
    if (tagline.length > 120) return bad(res, 'Tagline must be 120 characters or fewer.');
    updates.tagline = tagline;
  }
  if (body.logo_url !== undefined) {
    const logo = str(body.logo_url);
    if (!isAllowedImageUrl(logo)) return bad(res, 'Logo must be an uploaded image or an http(s) URL.');
    updates.logo_url = logo;
  }
  if (body.phone !== undefined) updates.phone = str(body.phone).slice(0, 40);
  if (body.whatsapp !== undefined) updates.whatsapp = str(body.whatsapp).slice(0, 40);
  if (body.address !== undefined) updates.address = str(body.address).slice(0, 200);
  if (body.delivery_fee !== undefined || body.delivery_fee_baisa !== undefined) {
    const fee = body.delivery_fee_baisa !== undefined ? Math.round(Number(body.delivery_fee_baisa)) : toBaisa(body.delivery_fee);
    if (!Number.isFinite(fee) || fee < 0 || fee > 100_000) return bad(res, 'Delivery fee must be between 0 and 100 OMR.');
    updates.delivery_fee_baisa = fee;
  }
  if (body.min_order !== undefined || body.min_order_baisa !== undefined) {
    const min =
      body.min_order_baisa !== undefined ? Math.round(Number(body.min_order_baisa)) : toBaisa(body.min_order);
    if (!Number.isFinite(min) || min < 0 || min > 100_000) return bad(res, 'Minimum order must be between 0 and 100 OMR.');
    updates.min_order_baisa = min;
  }
  if (body.is_open !== undefined) updates.is_open = boolInt(body.is_open, 1);
  for (const key of ['primary_color', 'accent_color', 'secondary_color', 'background_color', 'button_color', 'text_color']) {
    if (body[key] !== undefined) {
      const color = str(body[key]);
      if (!/^#[0-9a-fA-F]{6}$/.test(color)) return bad(res, 'Colors must be hex values such as #FF6A13.');
      updates[key] = color;
    }
  }
  if (body.theme_preset !== undefined) {
    const preset = str(body.theme_preset).toLowerCase();
    if (!THEME_PRESETS.includes(preset)) return bad(res, 'Unknown theme preset.');
    updates.theme_preset = preset;
  }
  if (body.alarm_sound !== undefined) {
    const sound = str(body.alarm_sound).toLowerCase();
    if (!ALARM_SOUNDS.includes(sound)) return bad(res, 'Unknown alarm sound.');
    updates.alarm_sound = sound;
  }
  if (body.alarm_volume !== undefined) {
    const volume = Number(body.alarm_volume);
    if (!Number.isFinite(volume) || volume < 0 || volume > 1) return bad(res, 'Alarm volume must be between 0 and 1.');
    updates.alarm_volume = volume;
  }
  if (body.alarm_max_seconds !== undefined) {
    const seconds = Math.round(Number(body.alarm_max_seconds));
    if (!Number.isFinite(seconds) || seconds < 10 || seconds > 900) return bad(res, 'Alarm duration must be 10-900 seconds.');
    updates.alarm_max_seconds = seconds;
  }

  const fields = Object.keys(updates);
  if (!fields.length) return bad(res, 'Nothing to update.');
  const assignments = fields.map((field) => `${field} = ?`).join(', ');
  run(`UPDATE business_settings SET ${assignments}, updated_at = ? WHERE id = 1`, [...fields.map((f) => updates[f]), now()]);
  res.json({ settings: settingsOut(get('SELECT * FROM business_settings WHERE id = 1')) });
});

/* ------------------------------------------------------------------ */
/* Image uploads (stored in the database, served from /api/uploads)    */
/* ------------------------------------------------------------------ */

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      return callback(new Error('UNSUPPORTED_IMAGE_TYPE'));
    }
    return callback(null, true);
  },
});

router.post('/uploads', sameOriginOnly, (req, res, next) => {
  upload.single('image')(req, res, (error) => {
    if (error) {
      const message =
        error.code === 'LIMIT_FILE_SIZE'
          ? 'Image must be 4 MB or smaller.'
          : 'Please upload a PNG, JPEG, WebP or GIF image.';
      return bad(res, message);
    }
    if (!req.file) return bad(res, 'No image was uploaded.');
    const id = crypto.randomBytes(12).toString('hex');
    run('INSERT INTO uploads (id, mime, data, created_at) VALUES (?, ?, ?, ?)', [id, req.file.mimetype, req.file.buffer, now()]);
    return res.status(201).json({ url: `/api/uploads/${id}`, id });
  });
});

export default router;
