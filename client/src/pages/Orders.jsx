import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import BottomNav from '../components/BottomNav.jsx';
import { api } from '../api.js';
import { useLiveEvents } from '../live.js';
import { money, STATUS_META, timeAgo } from '../settings.jsx';

const SAFETY_REFRESH_MS = 60000;

/**
 * My Orders — the device's own orders, loaded automatically.
 *
 * The server identifies the customer with the device session cookie set when
 * the order was placed, so no order number or phone number is required and a
 * customer can never see another customer's orders. Status changes are pushed
 * live, so the list updates the moment the admin accepts or moves the order.
 */
export default function Orders() {
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async (quiet = false) => {
    try {
      const data = await api.get('/api/my/orders');
      setOrders(data.orders || []);
      setError('');
    } catch (err) {
      if (!quiet) setError(err.message || 'Could not load your orders.');
    }
  }, []);

  useEffect(() => {
    load(false);
    const timer = window.setInterval(() => load(true), SAFETY_REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') load(true);
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  useLiveEvents((event) => {
    if (event.type === 'order.updated' || event.type === 'reconnect') load(true);
  });

  return (
    <div className="app">
      <div className="page">
        <div className="section-head" style={{ marginTop: 4 }}>
          <h1 style={{ fontSize: '1.25rem' }}>My orders</h1>
          <button type="button" className="link-btn" onClick={() => load(false)}>
            <Icon name="refresh" size={14} /> Refresh
          </button>
        </div>

        {error ? (
          <div className="notice danger">
            <Icon name="alert" size={15} />
            <span>{error}</span>
          </div>
        ) : null}

        {orders === null ? (
          <div className="stack" style={{ marginTop: 12 }}>
            <div className="skeleton" style={{ height: 86, borderRadius: 16 }} />
            <div className="skeleton" style={{ height: 86, borderRadius: 16 }} />
          </div>
        ) : orders.length === 0 ? (
          <div className="empty">
            <Icon name="receipt" size={32} strokeWidth={1.4} />
            <h3>No orders yet</h3>
            <p className="small">
              Orders you place on this phone appear here automatically, with live status updates.
            </p>
            <Link to="/" className="btn btn-primary" style={{ marginTop: 14 }}>
              Browse restaurants
            </Link>
          </div>
        ) : (
          <div className="stack" style={{ marginTop: 12 }}>
            {orders.map((order) => (
              <Link key={order.id} to={`/order/${encodeURIComponent(order.order_number)}`} className="order-link">
                <article className="card order-summary">
                  <div className="row-between">
                    <strong className="mono-num">{order.order_number}</strong>
                    <span className={`status-badge ${order.status}`}>
                      {STATUS_META[order.status]?.label || order.status}
                    </span>
                  </div>
                  <div className="small" style={{ marginTop: 6 }}>
                    {(order.items || [])
                      .map((item) => `${item.name} x${item.quantity}`)
                      .join(', ')
                      .slice(0, 90)}
                    {(order.items || []).map((item) => `${item.name} x${item.quantity}`).join(', ').length > 90
                      ? '…'
                      : ''}
                  </div>
                  <div className="row-between" style={{ marginTop: 8 }}>
                    <span className="small muted">
                      {order.restaurant_name} · {timeAgo(order.created_at)}
                    </span>
                    <strong className="mono-num">{money(order.total)} OMR</strong>
                  </div>
                </article>
              </Link>
            ))}
            <p className="tiny muted" style={{ textAlign: 'center' }}>
              Statuses update live. Tap an order for the full timeline.
            </p>
          </div>
        )}

        <div className="card" style={{ marginTop: 16 }}>
          <p className="tiny muted">
            Ordered from another phone? Open the order link you saved — you can confirm it with the phone
            number used for that order.
          </p>
        </div>
      </div>
      <BottomNav />
    </div>
  );
}
