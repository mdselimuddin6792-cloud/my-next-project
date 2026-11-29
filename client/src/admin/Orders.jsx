import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { copyText, money, PAYMENT_META, STATUS_META, timeAgo } from '../settings.jsx';
import { Spinner, StatusBadge, useToast } from '../components/ui.jsx';
import { useAdminLiveEvents } from '../live.js';
import OrderDetail from './OrderDetail.jsx';
import { orderSummary } from './orderTools.js';

const FILTERS = ['ALL', ...Object.keys(STATUS_META)];

export default function Orders() {
  const [params] = useSearchParams();
  const { push } = useToast();
  const [filter, setFilter] = useState(() => params.get('status') || 'ALL');
  const [query, setQuery] = useState(() => params.get('q') || '');
  const [orders, setOrders] = useState(null);
  const [detail, setDetail] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const autoOpened = useRef(false);

  const load = useCallback(
    async (silent = true) => {
      const search = new URLSearchParams();
      if (filter !== 'ALL') search.set('status', filter);
      if (query.trim()) search.set('q', query.trim());
      const qs = search.toString();
      try {
        const data = await api.get(`/api/admin/orders${qs ? `?${qs}` : ''}`);
        setOrders(data.orders || []);
      } catch (error) {
        if (!silent) push(error.message || 'Could not load orders.', 'error');
      }
    },
    [filter, query, push],
  );

  useEffect(() => {
    let cancelled = false;
    const kick = window.setTimeout(() => {
      if (!cancelled) load(false);
    }, query ? 320 : 0);
    // The live stream does the real-time work; this is only a slow safety net.
    const poll = window.setInterval(() => {
      if (!cancelled) load(true);
    }, 60000);
    return () => {
      cancelled = true;
      window.clearTimeout(kick);
      window.clearInterval(poll);
    };
  }, [load, query]);

  const mergeOrder = useCallback(
    (updated) => {
      setOrders((prev) =>
        (prev || [])
          .map((row) => (row.id === updated.id ? updated : row))
          .filter((row) => filter === 'ALL' || row.status === filter),
      );
      setDetail((prev) => (prev && prev.id === updated.id ? updated : prev));
    },
    [filter],
  );

  // New orders and status changes arrive instantly, so the list is always current.
  useAdminLiveEvents((event) => {
    if (event.type === 'reconnect') {
      load(true);
      return;
    }
    if (event.type !== 'order.created' && event.type !== 'order.updated') return;
    const updated = event.payload?.order;
    if (!updated) {
      load(true);
      return;
    }
    if (event.type === 'order.updated') {
      mergeOrder(updated);
      return;
    }
    load(true);
  });

  /* Opening an order is the acknowledgement: the alarm stops for good. */
  const acknowledge = async (order) => {
    if (order.acknowledged) return;
    try {
      await api.post(`/api/admin/orders/${order.id}/acknowledge`, {});
      setOrders((prev) => (prev || []).map((row) => (row.id === order.id ? { ...row, acknowledged: true } : row)));
    } catch {
      /* the banner keeps alerting; reopening the order retries */
    }
  };

  const openDetail = (order) => {
    setDetail(order);
    acknowledge(order);
  };

  // Dashboard cards link straight to one order: /admin/orders?open=12
  useEffect(() => {
    if (autoOpened.current || !orders) return;
    const openParam = Number(params.get('open'));
    if (!openParam) return;
    const match = orders.find((row) => row.id === openParam);
    if (match) {
      autoOpened.current = true;
      setDetail(match);
      acknowledge(match);
    }
  }, [orders, params]);

  const changeStatus = async (order, status) => {
    if (status === 'CANCELLED' && !window.confirm(`Cancel order ${order.order_number}? The customer will see it as cancelled.`)) {
      return;
    }
    setBusyId(order.id);
    try {
      const data = await api.patch(`/api/admin/orders/${order.id}`, { status });
      mergeOrder(data.order);
      push(`${order.order_number} → ${STATUS_META[status]?.label || status}`, 'success');
    } catch (error) {
      push(error.message || 'Could not update the order.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const copy = async (label, value) => {
    const ok = await copyText(value);
    push(ok ? `${label} copied.` : `Could not copy the ${label.toLowerCase()}.`, ok ? 'success' : 'error');
  };

  return (
    <div className="admin-grid">
      <div className="admin-page-head">
        <div>
          <h1>Orders</h1>
          <p className="small muted">Accept new orders, move them along and keep customers updated.</p>
        </div>
        <button type="button" className="btn btn-sm btn-outline" onClick={() => load(false)}>
          <Icon name="refresh" size={14} /> Refresh
        </button>
      </div>

      <div className="field">
        <input
          className="input"
          placeholder="Search order number, name or phone"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          inputMode="search"
        />
      </div>

      <div className="seg admin-filter">
        {FILTERS.map((status) => (
          <button
            key={status}
            type="button"
            className={filter === status ? 'active' : ''}
            onClick={() => setFilter(status)}
          >
            {status === 'ALL' ? 'All' : STATUS_META[status].label}
          </button>
        ))}
      </div>

      {orders === null ? (
        <Spinner label="Loading orders" />
      ) : orders.length === 0 ? (
        <div className="empty">
          <Icon name="receipt" size={32} strokeWidth={1.4} />
          <h3>No orders here</h3>
          <p className="small">New customer orders appear here instantly.</p>
        </div>
      ) : (
        <div className="order-list">
          {orders.map((order) => {
            const busy = busyId === order.id;
            return (
              <article className={`order-card ${order.status}`} key={order.id}>
                <button type="button" className="order-head" onClick={() => openDetail(order)}>
                  <div className="grow">
                    <div className="row-between">
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <strong className="mono-num">{order.order_number}</strong>
                        {order.status === 'NEW' && !order.acknowledged ? <span className="new-pill">New</span> : null}
                      </span>
                      <StatusBadge status={order.status} label={order.status_label} />
                    </div>
                    <div className="small muted">
                      {order.customer_name} · {money(order.total)} OMR · {timeAgo(order.created_at)}
                    </div>
                    <div className="tag-row">
                      <span className={`pay-pill ${order.paid ? 'paid' : 'unpaid'}`}>
                        {order.paid ? 'Paid' : 'Unpaid'} · {PAYMENT_META[order.payment_method]?.short || 'Cash'}
                      </span>
                      {order.delivery_latitude != null ? <span className="tiny muted">· GPS pin</span> : null}
                    </div>
                  </div>
                  <span className="tiny muted">Open</span>
                </button>

                <div className="row-actions" style={{ padding: '0 12px 12px' }}>
                  {order.status === 'NEW' ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={busy}
                      onClick={() => changeStatus(order, 'ACCEPTED')}
                    >
                      <Icon name="check" size={14} /> Accept
                    </button>
                  ) : null}
                  <button type="button" className="btn btn-sm btn-soft" onClick={() => openDetail(order)}>
                    <Icon name="eye" size={14} /> Details
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => copy('Order', orderSummary(order))}>
                    <Icon name="copy" size={14} /> Copy
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {detail ? <OrderDetail order={detail} onClose={() => setDetail(null)} onUpdated={mergeOrder} /> : null}
    </div>
  );
}
