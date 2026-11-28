import crypto from 'node:crypto';

/**
 * Real card payments through Stripe Checkout.
 *
 * Card payments stay disabled until STRIPE_SECRET_KEY is configured, so the
 * customer app never offers a card option that cannot actually charge. An order
 * is only marked PAID after Stripe itself confirms the payment - either by
 * server-side session verification on return, or by a signed webhook. There is
 * no local "pretend it worked" path anywhere in this module.
 */

const API_BASE = 'https://api.stripe.com/v1';

export function stripeKey() {
  return String(process.env.STRIPE_SECRET_KEY || '').trim();
}

export function cardPaymentsEnabled() {
  return Boolean(stripeKey());
}

export function publicPaymentConfig() {
  const card = cardPaymentsEnabled();
  return {
    card_enabled: card,
    provider: card ? 'stripe' : null,
    currency: 'OMR',
    methods: card ? ['CASH', 'CARD'] : ['CASH'],
    // Shown in the admin panel so the owner knows what is missing.
    card_note: card
      ? 'Stripe Checkout is connected. Card orders are only marked Paid after Stripe confirms the payment.'
      : 'Add STRIPE_SECRET_KEY in Settings -> Environment variables to accept card payments.',
  };
}

async function stripeRequest(path, body, method = 'POST') {
  const key = stripeKey();
  if (!key) {
    const err = new Error('Card payments are not configured yet.');
    err.status = 503;
    throw err;
  }
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: method === 'GET' || !body ? undefined : body.toString(),
  });
  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const message = json?.error?.message || `Stripe request failed (${res.status}).`;
    const err = new Error(message);
    err.status = res.status;
    err.stripe_code = json?.error?.code || null;
    throw err;
  }
  return json;
}

/** Creates a hosted Stripe Checkout session for one order. Amount comes from the
 *  order row (server-calculated total in baisa), never from the client. */
export async function createCheckoutSession({ order, baseUrl }) {
  const params = new URLSearchParams();
  const orderPath = `/order/${encodeURIComponent(order.order_number)}`;
  params.set('mode', 'payment');
  params.set('success_url', `${baseUrl}${orderPath}?paid=1&session_id={CHECKOUT_SESSION_ID}`);
  params.set('cancel_url', `${baseUrl}${orderPath}?payment=cancelled`);
  params.set('client_reference_id', String(order.id));
  params.set('metadata[order_number]', order.order_number);
  params.set('payment_intent_data[metadata][order_number]', order.order_number);
  params.set('line_items[0][quantity]', '1');
  params.set('line_items[0][price_data][currency]', 'omr');
  params.set('line_items[0][price_data][unit_amount]', String(order.total_baisa));
  params.set('line_items[0][price_data][product_data][name]', `MY FOOD order ${order.order_number}`);
  return stripeRequest('/checkout/sessions', params);
}

export async function retrieveCheckoutSession(sessionId) {
  if (!sessionId) return null;
  return stripeRequest(`/checkout/sessions/${encodeURIComponent(sessionId)}`, null, 'GET');
}

/** Stripe's documented signature scheme: HMAC-SHA256 over "<timestamp>.<raw body>". */
export function verifyWebhookSignature(rawBody, header) {
  const secret = String(process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  if (!secret) return { ok: false, reason: 'webhook_secret_missing' };
  const parts = String(header || '')
    .split(',')
    .reduce((acc, part) => {
      const index = part.indexOf('=');
      if (index > 0) acc[part.slice(0, index).trim()] = part.slice(index + 1).trim();
      return acc;
    }, {});
  const timestamp = Number(parts.t);
  const signature = parts.v1;
  if (!timestamp || !signature) return { ok: false, reason: 'invalid_header' };
  if (Math.abs(Date.now() / 1000 - timestamp) > 300) return { ok: false, reason: 'timestamp_out_of_tolerance' };
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, reason: 'signature_mismatch' };
  return { ok: true };
}
