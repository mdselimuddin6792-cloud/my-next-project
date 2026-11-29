/**
 * One shared live connection for the customer app.
 *
 * The server pushes `order.updated` (this customer's orders) and
 * `catalog.updated` (menu, prices, branding) as soon as the admin saves
 * something, so screens update without polling or pulling to refresh.
 * EventSource reconnects on its own; a reconnect tells listeners to re-sync
 * once in case events were missed while the phone was asleep.
 */
import { useEffect, useRef, useState } from 'react';

const listeners = new Set();
const EVENTS = ['order.updated', 'catalog.updated'];

let source = null;
let connected = false;
let openedOnce = false;

function emit(type, payload) {
  for (const listener of [...listeners]) {
    try {
      listener({ type, payload });
    } catch {
      /* one broken listener must not stop the others */
    }
  }
}

function connect() {
  if (source) return source;
  if (typeof window === 'undefined' || !('EventSource' in window)) return null;
  source = new EventSource('/api/events');

  source.addEventListener('open', () => {
    connected = true;
    if (openedOnce) emit('reconnect', null);
    openedOnce = true;
    emit('live', { connected: true });
  });

  source.addEventListener('error', () => {
    connected = false;
    emit('live', { connected: false });
  });

  for (const type of EVENTS) {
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
}

export function subscribeLive(listener) {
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
}

export function isLive() {
  return connected;
}

/** Run `handler({ type, payload })` for every live event while mounted. */
export function useLiveEvents(handler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => subscribeLive((event) => ref.current(event)), []);
}

/** True while the live connection is open (used for the "Live" pill). */
export function useLiveStatus() {
  const [live, setLive] = useState(isLive);
  useEffect(
    () =>
      subscribeLive((event) => {
        if (event.type === 'live') setLive(Boolean(event.payload?.connected));
      }),
    [],
  );
  return live;
}
