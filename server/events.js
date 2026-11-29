/**
 * Minimal server-sent-events hub.
 *
 * Two kinds of listeners share one hub:
 *  - admin panels (no key) receive every event, so a new order can be pushed
 *    with its repeating alarm the moment it is saved;
 *  - customer screens connect with their device-session key and receive only
 *    their own order plus public menu/branding changes.
 *
 * Works with the single-process server this app runs as.
 */
const clients = new Set();
const HEARTBEAT_MS = 25000;

/** `key` null means "admin panel: receive everything". */
export function openEventStream(req, res, options = {}) {
  const key = options.key ?? null;
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 3000\n\n');
  res.write(': connected\n\n');

  const client = { res, key };
  clients.add(client);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      /* the socket is gone, cleanup follows */
    }
  }, HEARTBEAT_MS);
  if (typeof heartbeat.unref === 'function') heartbeat.unref();

  const cleanup = () => {
    clearInterval(heartbeat);
    clients.delete(client);
  };
  req.on('close', cleanup);
  req.on('aborted', cleanup);
  return client;
}

/**
 * Push an event to connected screens.
 *
 * `target` decides who receives it:
 *  - null/undefined: admin panels only (private admin data),
 *  - 'all': every connected screen (public menu/branding changes),
 *  - any other string: that customer's device plus every admin panel.
 */
export function broadcast(event, payload, target = null) {
  if (!clients.size) return 0;
  const chunk = `event: ${event}\ndata: ${JSON.stringify(payload ?? {})}\n\n`;
  let sent = 0;
  for (const client of [...clients]) {
    const isAdmin = client.key === null;
    if (!isAdmin && target !== 'all' && (!target || client.key !== target)) continue;
    try {
      client.res.write(chunk);
      sent += 1;
    } catch {
      clients.delete(client);
    }
  }
  return sent;
}

export function openStreamCount() {
  return clients.size;
}

export function closeAllStreams() {
  for (const client of [...clients]) {
    try {
      client.res.end();
    } catch {
      /* already closed */
    }
  }
  clients.clear();
}
