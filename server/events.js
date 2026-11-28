/**
 * Minimal server-sent-events hub.
 *
 * Keeps an in-memory set of open admin streams so a newly placed order can be
 * pushed to every open admin panel instantly, without polling or a refresh.
 * Works with the single-process server this app runs as.
 */
const clients = new Set();
const HEARTBEAT_MS = 25000;

export function openEventStream(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 3000\n\n');
  res.write(': connected\n\n');

  const client = { res };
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

/** Push an event to every connected admin panel. Returns how many received it. */
export function broadcast(event, payload) {
  if (!clients.size) return 0;
  const chunk = `event: ${event}\ndata: ${JSON.stringify(payload ?? {})}\n\n`;
  let sent = 0;
  for (const client of [...clients]) {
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
