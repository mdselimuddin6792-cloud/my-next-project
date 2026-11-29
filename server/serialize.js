import { PAYMENT_LABELS, STATUS_FLOW, STATUS_LABELS } from './constants.js';

/** Baisa (1/1000 OMR) stored as integer, exposed as OMR with 3 decimals. */
export function omr(baisa) {
  if (baisa === null || baisa === undefined) return null;
  return Number((Number(baisa) / 1000).toFixed(3));
}

export function settingsOut(row) {
  if (!row) return null;
  return {
    business_name: row.business_name,
    tagline: row.tagline || '',
    logo_url: row.logo_url || '',
    phone: row.phone || '',
    whatsapp: row.whatsapp || '',
    currency: row.currency || 'OMR',
    delivery_fee: omr(row.delivery_fee_baisa),
    delivery_fee_baisa: row.delivery_fee_baisa,
    min_order: omr(row.min_order_baisa),
    min_order_baisa: row.min_order_baisa,
    is_open: !!row.is_open,
    primary_color: row.primary_color,
    accent_color: row.accent_color,
    secondary_color: row.secondary_color || '#FFB703',
    background_color: row.background_color || '#FFF8F3',
    button_color: row.button_color || row.primary_color,
    text_color: row.text_color || '#241A12',
    theme_preset: row.theme_preset || 'orange',
    alarm_sound: row.alarm_sound || 'alarm',
    alarm_volume:
      row.alarm_volume === null || row.alarm_volume === undefined ? 0.85 : Number(row.alarm_volume),
    alarm_max_seconds:
      row.alarm_max_seconds === null || row.alarm_max_seconds === undefined ? 300 : Number(row.alarm_max_seconds),
    address: row.address || '',
    updated_at: row.updated_at,
  };
}

export function restaurantOut(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description || '',
    image_url: row.image_url || '',
    cuisine: row.cuisine || '',
    is_open: !!row.is_open,
    is_active: row.is_active === undefined ? true : !!row.is_active,
    sort_order: row.sort_order || 0,
    item_count: row.item_count === undefined ? undefined : Number(row.item_count),
    min_price: row.min_price === undefined ? undefined : omr(row.min_price),
  };
}

export function foodOut(row) {
  if (!row) return null;
  const priceBaisa = Number(row.price_baisa);
  const oldPriceBaisa = row.old_price_baisa === null || row.old_price_baisa === undefined ? null : Number(row.old_price_baisa);
  return {
    id: row.id,
    restaurant_id: row.restaurant_id,
    restaurant_name: row.restaurant_name,
    category_id: row.category_id,
    category_name: row.category_name,
    name: row.name,
    description: row.description || '',
    price: omr(priceBaisa),
    price_baisa: priceBaisa,
    old_price: oldPriceBaisa && oldPriceBaisa > priceBaisa ? omr(oldPriceBaisa) : null,
    old_price_baisa: oldPriceBaisa && oldPriceBaisa > priceBaisa ? oldPriceBaisa : null,
    discount_percent:
      oldPriceBaisa && oldPriceBaisa > priceBaisa ? Math.round(((oldPriceBaisa - priceBaisa) / oldPriceBaisa) * 100) : 0,
    image_url: row.image_url || '',
    is_available: !!row.is_available,
    is_featured: !!row.is_featured,
    sort_order: row.sort_order || 0,
    restaurant_is_open: row.restaurant_is_open === undefined ? undefined : !!row.restaurant_is_open,
  };
}

export function orderItemOut(row) {
  return {
    id: row.id,
    food_item_id: row.food_item_id,
    name: row.name,
    price: omr(row.price_baisa),
    price_baisa: row.price_baisa,
    quantity: row.quantity,
    line_total: omr(row.line_total_baisa),
    line_total_baisa: row.line_total_baisa,
  };
}

export function orderOut(row, items = [], events = []) {
  if (!row) return null;
  return {
    id: row.id,
    order_number: row.order_number,
    status: row.status,
    status_label: STATUS_LABELS[row.status] || row.status,
    next_statuses: STATUS_FLOW[row.status] || [],
    customer_id: row.customer_id,
    customer_name: row.customer_name,
    customer_phone: row.customer_phone,
    restaurant_id: row.restaurant_id,
    restaurant_name: row.restaurant_name,
    restaurant_address: row.restaurant_address || '',
    delivery_address: row.delivery_address,
    delivery_latitude:
      row.delivery_latitude === null || row.delivery_latitude === undefined ? null : Number(row.delivery_latitude),
    delivery_longitude:
      row.delivery_longitude === null || row.delivery_longitude === undefined ? null : Number(row.delivery_longitude),
    acknowledged: !!row.acknowledged_at,
    acknowledged_at: row.acknowledged_at || null,
    payment_method: row.payment_method || 'CASH',
    payment_method_label: PAYMENT_LABELS[row.payment_method || 'CASH'] || 'Cash on Delivery',
    payment_status: row.payment_status || 'UNPAID',
    paid: (row.payment_status || 'UNPAID') === 'PAID',
    paid_at: row.paid_at || null,
    payment_reference: row.payment_reference || null,
    notes: row.notes || '',
    admin_notes: row.admin_notes || '',
    subtotal: omr(row.subtotal_baisa),
    subtotal_baisa: row.subtotal_baisa,
    delivery_fee: omr(row.delivery_fee_baisa),
    delivery_fee_baisa: row.delivery_fee_baisa,
    total: omr(row.total_baisa),
    total_baisa: row.total_baisa,
    currency: 'OMR',
    created_at: row.created_at,
    updated_at: row.updated_at,
    items: items.map(orderItemOut),
    timeline: events.map((event) => ({
      status: event.status,
      label: STATUS_LABELS[event.status] || event.status,
      note: event.note || '',
      created_at: event.created_at,
    })),
  };
}
