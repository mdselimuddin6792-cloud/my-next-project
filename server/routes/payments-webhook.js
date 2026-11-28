import express from 'express';
import { get, run } from '../db.js';
import { verifyWebhookSignature } from '../payments.js';

/**
 * Stripe webhook: the safety net that marks a card order as PAID even if the
 * customer never returns to the app after paying. Mounted before the JSON body
 * parser so the signature can be verified against the exact raw payload.
 */
const router = express.Router();

router.post('/stripe', express.raw({ type: '*/*', limit: '1mb' }), (req, res) => {
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body || '');
  const check = verifyWebhookSignature(raw, req.get('stripe-signature'));
  if (!check.ok) {
    return res.status(400).json({ error: 'Invalid Stripe signature.', reason: check.reason });
  }

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return res.status(400).json({ error: 'Invalid payload.' });
  }

  const session = event?.data?.object;
  const paidEvent = event?.type === 'checkout.session.completed' || event?.type === 'checkout.session.async_payment_succeeded';
  if (paidEvent && session?.payment_status === 'paid') {
    const orderId = Number(session.client_reference_id);
    const order = Number.isInteger(orderId) ? get('SELECT * FROM orders WHERE id = ?', [orderId]) : null;
    if (order && order.payment_status !== 'PAID') {
      const at = new Date().toISOString();
      run(
        "UPDATE orders SET payment_status = 'PAID', paid_at = ?, payment_reference = ?, updated_at = ? WHERE id = ?",
        [at, String(session.payment_intent || session.id || ''), at, order.id],
      );
    }
  }

  return res.json({ received: true });
});

export default router;
