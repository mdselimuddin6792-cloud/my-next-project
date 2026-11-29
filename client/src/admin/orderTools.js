import { PAYMENT_META, STATUS_META, money } from '../settings.jsx';

/** Omani numbers work in wa.me only with the country code attached. */
export function waNumber(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('968')) return digits;
  if (digits.length === 8) return `968${digits}`;
  return digits;
}

export function hasPin(order) {
  return order?.delivery_latitude != null && order?.delivery_longitude != null;
}

export function pinText(order) {
  if (!hasPin(order)) return '';
  return `${Number(order.delivery_latitude).toFixed(5)}, ${Number(order.delivery_longitude).toFixed(5)}`;
}

/** Google Maps link: the exact GPS pin when the customer shared one. */
export function mapLink(order) {
  if (hasPin(order)) {
    return `https://www.google.com/maps/search/?api=1&query=${order.delivery_latitude},${order.delivery_longitude}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order?.delivery_address || '')}`;
}

export function statusLabel(order) {
  return order?.status_label || STATUS_META[order?.status]?.label || order?.status || '';
}

/** One tap gives the rider/kitchen everything they need, ready to paste. */
export function orderSummary(order) {
  const gps = pinText(order);
  const lines = [
    `Order ${order.order_number}`,
    `Status: ${statusLabel(order)}`,
    `Payment: ${PAYMENT_META[order.payment_method]?.label || 'Cash on Delivery'} (${order.paid ? 'PAID' : 'UNPAID'})`,
    `Customer: ${order.customer_name}`,
    `Phone: ${order.customer_phone}`,
    `Address: ${order.delivery_address}`,
    gps ? `GPS: ${gps}` : '',
    order.restaurant_name ? `Restaurant: ${order.restaurant_name}` : '',
    '',
    'Items:',
    ...(order.items || []).map(
      (item) =>
        `- ${item.quantity}x ${item.name} · ${money(item.unit_price ?? item.price)} OMR each · ${money(item.line_total)} OMR`,
    ),
    '',
    `Subtotal: ${money(order.subtotal)} OMR`,
    `Delivery fee: ${money(order.delivery_fee)} OMR`,
    `Total: ${money(order.total)} OMR`,
    order.notes ? `Customer note: ${order.notes}` : '',
    order.admin_notes ? `Note: ${order.admin_notes}` : '',
  ];
  return lines.filter((line) => line !== '').join('\n');
}
