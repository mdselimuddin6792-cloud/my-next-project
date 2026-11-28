export const ORDER_STATUSES = ['NEW', 'ACCEPTED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'];

export const STATUS_FLOW = {
  NEW: ['ACCEPTED', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['OUT_FOR_DELIVERY', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

export const STATUS_LABELS = {
  NEW: 'New',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  READY: 'Ready',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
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
