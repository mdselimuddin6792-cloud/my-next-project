import { api } from './api.js';

/**
 * Admin device registration for background order alerts.
 *
 * A Web Push subscription is stored on the server per device, so alerts keep
 * arriving when the dashboard is closed or the admin is signed out. Android
 * Chrome/Firefox deliver these through the browser's push service; iOS requires
 * the site to be added to the home screen first (a Safari limitation).
 */
export function pushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function notificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    return null;
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

export async function currentSubscription() {
  if (!pushSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration('/');
  if (!registration) return null;
  return registration.pushManager.getSubscription();
}

/** Asks for notification permission and registers this device with the server. */
export async function enablePush() {
  if (!pushSupported()) {
    const error = new Error('This browser cannot receive background notifications. Use Chrome on Android.');
    error.code = 'unsupported';
    throw error;
  }

  const registration = (await registerServiceWorker()) || (await navigator.serviceWorker.getRegistration('/'));
  if (!registration) throw new Error('The notification worker could not start. Reload the page and try again.');

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    const error = new Error('Notification permission was not granted. Allow notifications for this site in your browser settings.');
    error.code = 'denied';
    throw error;
  }

  const { push } = await api.get('/api/admin/push/status');
  if (!push?.public_key) throw new Error('The server has no push key yet. Try again in a moment.');

  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ||
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(push.public_key),
    }));

  const data = await api.post('/api/admin/push/subscribe', { subscription: subscription.toJSON() });
  return data.push;
}

export async function disablePush() {
  const subscription = await currentSubscription();
  if (subscription) {
    try {
      await api.post('/api/admin/push/unsubscribe', { endpoint: subscription.endpoint });
    } catch {
      /* the server may already have dropped it */
    }
    await subscription.unsubscribe().catch(() => {});
  }
  return api.get('/api/admin/push/status').then((data) => data.push);
}

export async function sendTestPush() {
  return api.post('/api/admin/push/test', {});
}
