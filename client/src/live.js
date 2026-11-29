/**
 * Live connections for the app.
 *
 * The server pushes changes the moment they are saved, so screens update
 * without polling:
 *  - customer channel `/api/events` — this device's orders + public menu and
 *    branding changes;
 *  - admin channel `/api/admin/events` — every order event (list refresh).
 *
 * EventSource reconnects by itself; after a reconnect listeners re-sync once
 * in case events were missed while the phone was asleep.
 */
import { useEffect, useRef, useState } from 'react';

const MAX_RETRIES = 6;

function createChannel(url) {
  const listeners = new Set();
  let source = null;
  let connected = false;
  let openedOnce = false;
  let errors = 0;

  const emit = (type, payload) => {
    for (const listener of [...listeners]) {
      try {
        listener({ type, payload });
      } catch {
        /* one broken listener must not stop the others */
      }
    }
  };

  const connect = () => {
    if (source) return source;
    if (typeof window === 'undefined' || !('EventSource' in window)) return null;
    errors = 0;
    source = new EventSource(url);

    source.addEventListener('open', () => {
      connected = true;
      errors = 0;
      if (openedOnce) emit('reconnect', null);
      openedOnce = true;
      emit('live', { connected: true });
    });

    source.addEventListener('error', () => {
      connected = false;
      emit('live', { connected: false });
      errors += 1;
      // A rejected session retries forever otherwise; stop after a few tries.
      if (errors > MAX_RETRIES && source) {
        source.close();
        source = null;
      }
    });

    for (const type of ['order.created', 'order.updated', 'catalog.updated']) {
      source.addEventListener(type, (event) => {
        let payload = null;
        try {
          payload = JSON.parse(event.data);
        } catch {
          payload = null;
        }
        emit(type, payload);
      });
    }
    return source;
  };

  const subscribe = (listener) => {
    listeners.add(listener);
    connect();
    return () => {
      listeners.delete(listener);
      if (!listeners.size && source) {
        source.close();
        source = null;
        connected = false;
        openedOnce = false;
      }
    };
  };

  return { subscribe, isLive: () => connected };
}

const customer = createChannel('/api/events');
const admin = createChannel('/api/admin/events');

export const subscribeLive = customer.subscribe;
export const subscribeAdminLive = admin.subscribe;

/** Subscribe a component to customer live events while it is mounted. */
export function useLiveEvents(handler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => subscribeLive((event) => ref.current(event)), []);
}

/** Subscribe a component to admin live events while it is mounted. */
export function useAdminLiveEvents(handler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => subscribeAdminLive((event) => ref.current(event)), []);
}

/** True while the customer live connection is open. */
export function useLiveStatus() {
  const [live, setLive] = useState(customer.isLive);
  useEffect(
    () =>
      subscribeLive((event) => {
        if (event.type === 'live') setLive(Boolean(event.payload?.connected));
      }),
    [],
  );
  return live;
}
