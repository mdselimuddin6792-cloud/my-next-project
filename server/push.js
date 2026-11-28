import webpush from 'web-push';
import { all, get, run } from './db.js';

/**
 * Background order alerts for admin devices (Web Push / VAPID).
 *
 * A subscription is stored per device and is NOT tied to an admin session, so an
 * admin who closed the dashboard or signed out still receives new-order alerts
 * as long as the browser/installed app is registered. The VAPID key pair is
 * generated once and kept in the database (or supplied through env), so devices
 * stay valid across restarts and redeploys.
 */

const SUBJECT = String(process.env.VAPID_SUBJECT || 'mailto:orders@myfood.local').trim();
let cachedKeys = null;

function readSecret(key) {
  try {
    return get('SELECT value FROM app_secrets WHERE key = ?', [key])?.value || '';
  } catch {
    return '';
  }
}

function writeSecret(key, value) {
  try {
    run(
      `INSERT INTO app_secrets (key, value, created_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [key, value, new Date().toISOString()],
    );
  } catch {
    /* secrets are best-effort: a failure must never break order placement */
  }
}

export function ensureVapid() {
  if (cachedKeys) return cachedKeys;
  let publicKey = String(process.env.VAPID_PUBLIC_KEY || readSecret('vapid_public_key')).trim();
  let privateKey = String(process.env.VAPID_PRIVATE_KEY || readSecret('vapid_private_key')).trim();
  if (!publicKey || !privateKey) {
    const generated = webpush.generateVAPIDKeys();
    publicKey = generated.publicKey;
    privateKey = generated.privateKey;
    writeSecret('vapid_public_key', publicKey);
    writeSecret('vapid_private_key', privateKey);
  }
  webpush.setVapidDetails(SUBJECT, publicKey, privateKey);
  cachedKeys = { publicKey, privateKey };
  return cachedKeys;
}

export function subscriptionStatus() {
  const keys = ensureVapid();
  const row = get('SELECT COUNT(*) AS total FROM push_subscriptions');
  return {
    configured: true,
    public_key: keys.publicKey,
    devices: Number(row?.total || 0),
    last_success_at: readSecret('last_push_success_at') || null,
  };
}

export function saveSubscription({ subscription, adminId = null, userAgent = '' }) {
  const endpoint = String(subscription?.endpoint || '').trim();
  const keys = subscription?.keys || {};
  if (!endpoint || !keys.p256dh || !keys.auth) {
    const error = new Error('That push subscription is not valid.');
    error.status = 400;
    throw error;
  }
  const now = new Date().toISOString();
  run(
    `INSERT INTO push_subscriptions (endpoint, p256dh, auth, admin_id, user_agent, created_at, last_seen_at, failure_count)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0)
     ON CONFLICT(endpoint) DO UPDATE SET
       p256dh = excluded.p256dh,
       auth = excluded.auth,
       admin_id = excluded.admin_id,
       user_agent = excluded.user_agent,
       last_seen_at = excluded.last_seen_at,
       failure_count = 0`,
    [endpoint, keys.p256dh, keys.auth, adminId ?? null, String(userAgent || '').slice(0, 300), now, now],
  );
  return subscriptionStatus();
}

export function removeSubscription(endpoint) {
  run('DELETE FROM push_subscriptions WHERE endpoint = ?', [String(endpoint || '')]);
  return subscriptionStatus();
}

/** One alert per order: the payload is only produced when the order is created. */
export function newOrderPayload(order) {
  return {
    type: 'order.created',
    order_id: order.id,
    order_number: order.order_number,
    customer_name: order.customer_name || '',
    total: order.total_omr ?? null,
    restaurant_name: order.restaurant_name || '',
    payment_method: order.payment_method || 'CASH',
    created_at: order.created_at || new Date().toISOString(),
    url: `/admin/orders?open=${order.id}`,
  };
}

async function sendToAll(payload) {
  ensureVapid();
  const subscriptions = all('SELECT * FROM push_subscriptions');
  let sent = 0;
  const failures = [];
  await Promise.all(
    subscriptions.map(async (row) => {
      try {
        await webpush.sendNotification(
          { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
          JSON.stringify(payload),
          { TTL: 600 },
        );
        sent += 1;
        run('UPDATE push_subscriptions SET last_seen_at = ?, failure_count = 0 WHERE id = ?', [
          new Date().toISOString(),
          row.id,
        ]);
      } catch (error) {
        const status = Number(error?.statusCode || 0);
        if (status === 404 || status === 410) {
          // The browser dropped this subscription; stop sending to it.
          run('DELETE FROM push_subscriptions WHERE id = ?', [row.id]);
        } else {
          run('UPDATE push_subscriptions SET failure_count = failure_count + 1 WHERE id = ?', [row.id]);
          failures.push({ status, message: String(error?.body || error?.message || 'send failed').slice(0, 200) });
        }
      }
    }),
  );
  if (sent > 0) writeSecret('last_push_success_at', new Date().toISOString());
  return { sent, total: subscriptions.length, failures };
}

export async function notifyNewOrder(order) {
  try {
    const count = Number(get('SELECT COUNT(*) AS total FROM push_subscriptions')?.total || 0);
    if (!count) return { sent: 0, total: 0, skipped: 'no_registered_devices' };
    return await sendToAll(newOrderPayload(order));
  } catch (error) {
    return { sent: 0, total: 0, error: String(error?.message || error) };
  }
}

export async function sendTestPush({ adminName = '' } = {}) {
  const result = await sendToAll({
    type: 'test',
    title: 'MY FOOD test alert',
    body: `Test notification${adminName ? ` for ${adminName}` : ''}. New orders will alert this device.`,
    url: '/admin',
    created_at: new Date().toISOString(),
  });
  return result;
}
