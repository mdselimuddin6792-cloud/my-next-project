import crypto from 'node:crypto';
import { get, run } from './db.js';

const SESSION_COOKIE = 'mf_admin';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const KEY_LEN = 64;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, KEY_LEN).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const [scheme, salt, hash] = stored.split(':');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const derived = crypto.scryptSync(String(password), salt, KEY_LEN);
  const expected = Buffer.from(hash, 'hex');
  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function createSession(adminId) {
  const token = crypto.randomBytes(32).toString('hex');
  const created = new Date();
  const expires = new Date(created.getTime() + SESSION_TTL_MS);
  run('INSERT INTO sessions (token, admin_id, created_at, expires_at) VALUES (?, ?, ?, ?)', [
    token,
    adminId,
    created.toISOString(),
    expires.toISOString(),
  ]);
  run('DELETE FROM sessions WHERE expires_at < ?', [created.toISOString()]);
  return { token, expiresAt: expires.toISOString() };
}

export function destroySession(token) {
  if (!token) return;
  run('DELETE FROM sessions WHERE token = ?', [token]);
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    if (!key) continue;
    out[key] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return out;
}

export function sessionFromRequest(req) {
  const token = parseCookies(req.headers.cookie || '')[SESSION_COOKIE];
  if (!token) return null;
  const row = get(
    `SELECT s.token, s.expires_at, a.id AS admin_id, a.username, a.display_name
       FROM sessions s JOIN admins a ON a.id = s.admin_id
      WHERE s.token = ?`,
    [token],
  );
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    destroySession(token);
    return null;
  }
  return { token, adminId: row.admin_id, username: row.username, displayName: row.display_name, expiresAt: row.expires_at };
}

export function isSecureRequest(req) {
  return req.secure || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

export function sessionCookie(req, token, maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000)) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

export function clearSessionCookie(req) {
  return sessionCookie(req, '', 0);
}

export function requireAdmin(req, res, next) {
  const session = sessionFromRequest(req);
  if (!session) {
    return res.status(401).json({ error: 'Admin authentication required.' });
  }
  req.admin = session;
  return next();
}

/**
 * Simple in-memory throttle for sensitive endpoints (login attempts, order creation).
 */
const buckets = new Map();

export function rateLimit({ key, limit, windowMs }) {
  return (req, res, next) => {
    const identifier = `${key}:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
    const now = Date.now();
    const bucket = buckets.get(identifier);
    if (!bucket || bucket.resetAt < now) {
      buckets.set(identifier, { count: 1, resetAt: now + windowMs });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > limit) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({ error: 'Too many attempts. Please try again shortly.' });
    }
    return next();
  };
}

/**
 * Rejects cross-site state changes: the browser must send a matching Origin (or none).
 */
export function sameOriginOnly(req, res, next) {
  const origin = req.headers.origin;
  if (!origin) return next();
  try {
    const host = new URL(origin).host;
    if (host === req.headers.host) return next();
  } catch {
    /* fall through */
  }
  return res.status(403).json({ error: 'Cross-site request blocked.' });
}

export function resetRateLimits() {
  buckets.clear();
}
