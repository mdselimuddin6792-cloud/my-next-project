import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import initSqlJs from 'sql.js';

const require = createRequire(import.meta.url);

function resolveSqlDist() {
  try {
    return path.dirname(require.resolve('sql.js'));
  } catch {
    return path.join(process.cwd(), 'node_modules', 'sql.js', 'dist');
  }
}

const SQL_DIST = resolveSqlDist();
const DEFAULT_FILE = process.env.DB_FILE || path.join(process.env.DATA_DIR || path.join(process.cwd(), 'data'), 'myfood.sqlite');

let SQL = null;
let db = null;
let dbFile = DEFAULT_FILE;
let inTransaction = false;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS business_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  business_name TEXT NOT NULL DEFAULT 'MY FOOD',
  tagline TEXT,
  logo_url TEXT,
  phone TEXT,
  whatsapp TEXT,
  currency TEXT NOT NULL DEFAULT 'OMR',
  delivery_fee_baisa INTEGER NOT NULL DEFAULT 500,
  min_order_baisa INTEGER NOT NULL DEFAULT 0,
  is_open INTEGER NOT NULL DEFAULT 1,
  primary_color TEXT NOT NULL DEFAULT '#FF6A13',
  accent_color TEXT NOT NULL DEFAULT '#FF9F1C',
  secondary_color TEXT NOT NULL DEFAULT '#FFB703',
  background_color TEXT NOT NULL DEFAULT '#FFF8F3',
  button_color TEXT NOT NULL DEFAULT '#FF6A13',
  text_color TEXT NOT NULL DEFAULT '#241A12',
  theme_preset TEXT NOT NULL DEFAULT 'orange',
  alarm_sound TEXT NOT NULL DEFAULT 'alarm',
  alarm_volume REAL NOT NULL DEFAULT 0.85,
  alarm_max_seconds INTEGER NOT NULL DEFAULT 300,
  address TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS delivery_addresses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  label TEXT,
  address_text TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS riders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER REFERENCES admins(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  phone TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS restaurants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT,
  image_url TEXT,
  cuisine TEXT,
  address TEXT,
  latitude REAL,
  longitude REAL,
  is_open INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  icon TEXT NOT NULL DEFAULT 'other',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS food_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  price_baisa INTEGER NOT NULL,
  old_price_baisa INTEGER,
  image_url TEXT,
  is_available INTEGER NOT NULL DEFAULT 1,
  is_featured INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_number TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE SET NULL,
  restaurant_name TEXT,
  status TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW','ACCEPTED','GOING_TO_RESTAURANT','ARRIVED_AT_RESTAURANT','PICKED_UP','GOING_TO_CUSTOMER','PREPARING','READY','OUT_FOR_DELIVERY','DELIVERED','CANCELLED')),
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  delivery_address TEXT NOT NULL,
  delivery_latitude REAL,
  delivery_longitude REAL,
  customer_token TEXT,
  acknowledged_at TEXT,
  payment_method TEXT NOT NULL DEFAULT 'CASH',
  payment_status TEXT NOT NULL DEFAULT 'UNPAID',
  payment_reference TEXT,
  paid_at TEXT,
  notes TEXT,
  admin_notes TEXT,
  subtotal_baisa INTEGER NOT NULL,
  delivery_fee_baisa INTEGER NOT NULL,
  total_baisa INTEGER NOT NULL,
  rider_id INTEGER REFERENCES riders(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  food_item_id INTEGER REFERENCES food_items(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  price_baisa INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  line_total_baisa INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS uploads (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  created_at TEXT NOT NULL
);

/* Admin devices registered for background order alerts (Web Push).
   The subscription is tied to the device, not to a dashboard session, so an
   admin who is logged out still receives new-order notifications. */
/* Small server-side secret store (VAPID keys, push diagnostics). */
CREATE TABLE IF NOT EXISTS app_secrets (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  device_label TEXT,
  admin_id INTEGER REFERENCES admins(id) ON DELETE SET NULL,
  user_agent TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT,
  failure_count INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_food_restaurant ON food_items(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_food_category ON food_items(category_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_phone ON orders(customer_phone);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
`;

export async function initDb(options = {}) {
  if (db) return;
  dbFile = options.file || DEFAULT_FILE;
  SQL = await initSqlJs({ locateFile: (file) => path.join(SQL_DIST, file) });
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  if (fs.existsSync(dbFile)) {
    db = new SQL.Database(fs.readFileSync(dbFile));
  } else {
    db = new SQL.Database();
  }
  db.run('PRAGMA foreign_keys = ON');
  db.run(SCHEMA);
  migrate();
  persist();
}

/**
 * Adds columns introduced after the first release so existing databases keep
 * working (map location + device session + admin acknowledgement).
 */
function addColumns(table, additions) {
  const existing = new Set(all(`PRAGMA table_info(${table})`).map((row) => row.name));
  for (const [name, definition] of additions) {
    if (!existing.has(name)) db.run(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
  }
}

/**
 * The first release pinned the allowed order statuses in a CHECK constraint,
 * and SQLite cannot alter one. Rebuild the table once (keeping every row and
 * id) so the rider stages can be stored on existing installations too.
 */
function widenOrderStatuses() {
  const sql = get("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'orders'")?.sql || '';
  if (!sql || sql.includes('GOING_TO_RESTAURANT')) return;
  const columns = [
    'id',
    'order_number',
    'customer_id',
    'restaurant_id',
    'restaurant_name',
    'status',
    'customer_name',
    'customer_phone',
    'delivery_address',
    'delivery_latitude',
    'delivery_longitude',
    'customer_token',
    'acknowledged_at',
    'payment_method',
    'payment_status',
    'payment_reference',
    'paid_at',
    'notes',
    'admin_notes',
    'subtotal_baisa',
    'delivery_fee_baisa',
    'total_baisa',
    'rider_id',
    'created_at',
    'updated_at',
  ];
  const list = columns.join(', ');
  db.run('PRAGMA foreign_keys = OFF');
  try {
    db.run(`CREATE TABLE orders_status_migration (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE SET NULL,
      restaurant_name TEXT,
      status TEXT NOT NULL DEFAULT 'NEW',
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      delivery_address TEXT NOT NULL,
      delivery_latitude REAL,
      delivery_longitude REAL,
      customer_token TEXT,
      acknowledged_at TEXT,
      payment_method TEXT NOT NULL DEFAULT 'CASH',
      payment_status TEXT NOT NULL DEFAULT 'UNPAID',
      payment_reference TEXT,
      paid_at TEXT,
      notes TEXT,
      admin_notes TEXT,
      subtotal_baisa INTEGER NOT NULL,
      delivery_fee_baisa INTEGER NOT NULL,
      total_baisa INTEGER NOT NULL,
      rider_id INTEGER REFERENCES riders(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`);
    db.run(`INSERT INTO orders_status_migration (${list}) SELECT ${list} FROM orders`);
    db.run('DROP TABLE orders');
    db.run('ALTER TABLE orders_status_migration RENAME TO orders');
  } finally {
    db.run('PRAGMA foreign_keys = ON');
  }
}

function migrate() {
  addColumns('orders', [
    ['delivery_latitude', 'REAL'],
    ['delivery_longitude', 'REAL'],
    ['customer_token', 'TEXT'],
    ['acknowledged_at', 'TEXT'],
    ['payment_method', "TEXT NOT NULL DEFAULT 'CASH'"],
    ['payment_status', "TEXT NOT NULL DEFAULT 'UNPAID'"],
    ['payment_reference', 'TEXT'],
    ['paid_at', 'TEXT'],
  ]);
  // Rider fields: the order carries the assigned rider (single-admin mode
  // assigns the owner automatically) and every restaurant carries the pickup
  // address a rider needs for navigation.
  addColumns('orders', [['rider_id', 'INTEGER']]);
  addColumns('restaurants', [
    ['address', 'TEXT'],
    ['latitude', 'REAL'],
    ['longitude', 'REAL'],
  ]);
  widenOrderStatuses();
  addColumns('business_settings', [
    ['secondary_color', "TEXT NOT NULL DEFAULT '#FFB703'"],
    ['background_color', "TEXT NOT NULL DEFAULT '#FFF8F3'"],
    ['button_color', "TEXT NOT NULL DEFAULT '#FF6A13'"],
    ['text_color', "TEXT NOT NULL DEFAULT '#241A12'"],
    ['theme_preset', "TEXT NOT NULL DEFAULT 'orange'"],
    ['alarm_sound', "TEXT NOT NULL DEFAULT 'alarm'"],
    ['alarm_volume', 'REAL NOT NULL DEFAULT 0.85'],
    ['alarm_max_seconds', 'INTEGER NOT NULL DEFAULT 300'],
  ]);
  // Move untouched installs to the orange identity requested by the owner.
  db.run("UPDATE business_settings SET primary_color = '#FF6A13', accent_color = '#FF9F1C' WHERE primary_color = '#0E5C4A' AND accent_color = '#E8A33D'");
  db.run('CREATE INDEX IF NOT EXISTS idx_orders_customer_token ON orders(customer_token)');
  db.run('CREATE INDEX IF NOT EXISTS idx_orders_acknowledged ON orders(acknowledged_at)');
  db.run('CREATE INDEX IF NOT EXISTS idx_orders_payment ON orders(payment_status)');
  // Keep the busiest reads fast on a phone: order details, the timeline and
  // per-restaurant menus no longer scan whole tables.
  for (const sql of [
    'CREATE INDEX IF NOT EXISTS idx_order_events_order ON order_events(order_id)',
    'CREATE INDEX IF NOT EXISTS idx_food_items_restaurant ON food_items(restaurant_id)',
    'CREATE INDEX IF NOT EXISTS idx_food_items_category ON food_items(category_id)',
  ]) {
    try {
      db.run(sql);
    } catch {
      /* an older schema without that column keeps its existing indexes */
    }
  }
}

export function isReady() {
  return db !== null;
}

export function persist() {
  if (!db || !dbFile) return;
  const bytes = Buffer.from(db.export());
  const tmp = `${dbFile}.tmp`;
  fs.writeFileSync(tmp, bytes);
  fs.renameSync(tmp, dbFile);
}

export function all(sql, params = []) {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    return rows;
  } finally {
    stmt.free();
  }
}

export function get(sql, params = []) {
  return all(sql, params)[0];
}

export function run(sql, params = []) {
  db.run(sql, params);
  const changes = db.getRowsModified();
  const idRow = all('SELECT last_insert_rowid() AS id')[0];
  if (!inTransaction) persist();
  return { changes, lastInsertRowid: Number(idRow?.id || 0) };
}

export function tx(fn) {
  db.run('BEGIN');
  inTransaction = true;
  try {
    const result = fn();
    db.run('COMMIT');
    inTransaction = false;
    persist();
    return result;
  } catch (error) {
    inTransaction = false;
    try {
      db.run('ROLLBACK');
    } catch {
      /* ignore rollback failure */
    }
    throw error;
  }
}

export function resetForTests() {
  if (!db) return;
  db.close();
  db = null;
  if (fs.existsSync(dbFile)) fs.rmSync(dbFile, { force: true });
}

export function dbPath() {
  return dbFile;
}
