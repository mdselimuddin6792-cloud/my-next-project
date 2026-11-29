export const ORDER_STATUSES = [
  'NEW',
  'ACCEPTED',
  'GOING_TO_RESTAURANT',
  'ARRIVED_AT_RESTAURANT',
  'PICKED_UP',
  'GOING_TO_CUSTOMER',
  'PREPARING',
  'READY',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
];

/**
 * The rider workflow requested by the owner. Every stage is forward-only, so an
 * order can never jump backwards and the customer always sees a truthful
 * timeline.
 */
export const RIDER_STATUS_SEQUENCE = [
  'NEW',
  'ACCEPTED',
  'GOING_TO_RESTAURANT',
  'ARRIVED_AT_RESTAURANT',
  'PICKED_UP',
  'GOING_TO_CUSTOMER',
  'DELIVERED',
];

/* Orders that are still being worked on, used by the dashboard counters. */
export const ACTIVE_STATUSES = [
  'NEW',
  'ACCEPTED',
  'GOING_TO_RESTAURANT',
  'ARRIVED_AT_RESTAURANT',
  'PICKED_UP',
  'GOING_TO_CUSTOMER',
  'PREPARING',
  'READY',
  'OUT_FOR_DELIVERY',
];

export const STATUS_FLOW = {
  NEW: ['ACCEPTED', 'CANCELLED'],
  // The rider path is the primary flow; the kitchen stages stay valid so older
  // orders and the customer-facing tracker keep working.
  ACCEPTED: ['GOING_TO_RESTAURANT', 'PREPARING', 'CANCELLED'],
  GOING_TO_RESTAURANT: ['ARRIVED_AT_RESTAURANT', 'CANCELLED'],
  ARRIVED_AT_RESTAURANT: ['PICKED_UP', 'CANCELLED'],
  PICKED_UP: ['GOING_TO_CUSTOMER', 'CANCELLED'],
  GOING_TO_CUSTOMER: ['DELIVERED', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['OUT_FOR_DELIVERY', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

export const STATUS_LABELS = {
  NEW: 'New',
  ACCEPTED: 'Accepted',
  GOING_TO_RESTAURANT: 'Going to restaurant',
  ARRIVED_AT_RESTAURANT: 'Arrived at restaurant',
  PICKED_UP: 'Picked up',
  GOING_TO_CUSTOMER: 'Going to customer',
  PREPARING: 'Preparing',
  READY: 'Ready',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

/* What the customer reads on the tracking page — plain, reassuring wording. */
export const CUSTOMER_STATUS_LABELS = {
  NEW: 'Order received',
  ACCEPTED: 'Order confirmed',
  GOING_TO_RESTAURANT: 'Rider heading to the restaurant',
  ARRIVED_AT_RESTAURANT: 'Rider at the restaurant',
  PICKED_UP: 'Order picked up',
  GOING_TO_CUSTOMER: 'On the way to you',
  PREPARING: 'Being prepared',
  READY: 'Ready for pickup',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

/** Rider-facing action label for the button that moves the order forward. */
export const STATUS_ACTIONS = {
  ACCEPTED: 'Accept order',
  GOING_TO_RESTAURANT: 'Going to restaurant',
  ARRIVED_AT_RESTAURANT: 'Arrived at restaurant',
  PICKED_UP: 'Order picked up',
  GOING_TO_CUSTOMER: 'Going to customer',
  DELIVERED: 'Delivered',
};

export const CATEGORY_ICONS = ['burger', 'pizza', 'wrap', 'dessert', 'drink', 'grill', 'salad', 'coffee', 'other'];

export const PAYMENT_METHODS = ['CASH', 'CARD'];

export const THEME_PRESETS = ['orange', 'red', 'green', 'blue', 'dark'];

export const ALARM_SOUNDS = ['alarm', 'bell', 'chime', 'siren', 'beep'];

export const PAYMENT_LABELS = {
  CASH: 'Cash on Delivery',
  CARD: 'Card payment',
};

export const CURRENCY = 'OMR';
