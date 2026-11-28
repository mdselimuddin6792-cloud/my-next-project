import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { copyText, formatDateTime, money, PAYMENT_META, STATUS_META, timeAgo } from '../settings.jsx';
import { Spinner, StatusBadge, useToast } from '../components/ui.jsx';

const FILTERS = ['ALL', ...Object.keys(STATUS_META)];

function waNumber(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('968')) return digits;
  if (digits.length === 8) return `968${digits}`;
  return digits;
}

/** One tap gives the rider/kitchen everything they need, ready to paste. */
function orderSummary(order) {
  const gps =
    order.delivery_latitude != null && order.delivery_longitude != null
      ? `${Number(order.delivery_latitude).toFixed(5)}, ${Number(order.delivery_longitude).toFixed(5)}`
      : '';
  const lines = [
    `Order ${order.order_number}`,
    `Status: ${order.status_label || STATUS_META[order.status]?.label || order.status}`,
    `Payment: ${PAYMENT_META[order.payment_method]?.label || 'Cash on Delivery'} (${order.paid ? 'PAID' : 'UNPAID'})`,
    `Customer: ${order.customer_name}`,
    `Phone: ${order.customer_phone}`,
    `Address: ${order.delivery_address}`,
    gps ? `GPS: ${gps}` : '',
    order.restaurant_name ? `Restaurant: ${order.restaurant_name}` : '',
    '',
    'Items:',
    ...(order.items || []).map(
      (item) =>
        `- ${item.quantity}x ${item.name} · ${money(item.unit_price ?? item.price)} OMR each · ${money(item.line_total)} OMR`,
    ),
    '',
    `Subtotal: ${money(order.subtotal)} OMR`,
    `Delivery fee: ${money(order.delivery_fee)} OMR`,
    `Total: ${money(order.total)} OMR`,
    order.notes ? `Customer note: ${order.notes}` : '',
    order.admin_notes ? `Note: ${order.admin_notes}` : '',
  ];
  return lines.filter((line) => line !== '').join('\n');
}

export default function Orders() {
  const [params] = useSearchParams();
  const { push } = useToast();
  const [filter, setFilter] = useState(() => params.get('status') || 'ALL');
  const [query, setQuery] = useState(() => params.get('q') || '');
  const [orders, setOrders] = useState(null);
  const [openId, setOpenId] = useState(() => Number(params.get('open')) || null);
  const [notes, setNotes] = useState({});
  const [busyId, setBusyId] = useState(null);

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
    const poll = window.setInterval(() => {
      if (!cancelled) load(true);
    }, 20000);
    return () => {
      cancelled = true;
      window.clearTimeout(kick);
      window.clearInterval(poll);
    };
  }, [load, query]);

  const changeStatus = async (order, status) => {
    if (status === 'CANCELLED' && !window.confirm(`Cancel order ${order.order_number}? The customer will see it as cancelled.`)) {
      return;
    }
    setBusyId(order.id);
    try {
      const data = await api.patch(`/api/admin/orders/${order.id}`, { status });
      const updated = data.order;
      setOrders((prev) =>
        (prev || [])
          .map((row) => (row.id === updated.id ? updated : row))
          .filter((row) => filter === 'ALL' || row.status === filter),
      );
      push(`${order.order_number} → ${STATUS_META[status]?.label || status}`, 'success');
    } catch (error) {
      push(error.message || 'Could not update the order.', 'error');
    } finally {
      setBusyId(null);
    }
  };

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

  const copy = async (label, value) => {
    const ok = await copyText(value);
    push(ok ? `${label} copied.` : `Could not copy the ${label.toLowerCase()}.`, ok ? 'success' : 'error');
  };

  const togglePaid = async (order) => {
    const next = order.paid ? 'UNPAID' : 'PAID';
    setBusyId(order.id);
    try {
      const data = await api.patch(`/api/admin/orders/${order.id}`, { payment_status: next });
      setOrders((prev) => (prev || []).map((row) => (row.id === order.id ? data.order : row)));
      push(next === 'PAID' ? `${order.order_number} marked paid.` : `${order.order_number} marked unpaid.`, 'success');
    } catch (error) {
      push(error.message || 'Could not update the payment status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const saveNote = async (order) => {
    const value = notes[order.id] ?? order.admin_notes ?? '';
    setBusyId(order.id);
    try {
      const data = await api.patch(`/api/admin/orders/${order.id}`, { admin_notes: value });
      setOrders((prev) => (prev || []).map((row) => (row.id === order.id ? data.order : row)));
      push('Note saved.', 'success');
    } catch (error) {
      push(error.message || 'Could not save the note.', 'error');
    } finally {
      setBusyId(null);
    }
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
            const open = openId === order.id;
            const nextMain = (order.next_statuses || []).find((status) => status !== 'CANCELLED');
            const canCancel = (order.next_statuses || []).includes('CANCELLED');
            const busy = busyId === order.id;
            return (
              <article className={`order-card ${order.status}`} key={order.id}>
                <button
                  type="button"
                  className="order-head"
                  onClick={() => {
                    if (open) {
                      setOpenId(null);
                      return;
                    }
                    setOpenId(order.id);
                    acknowledge(order);
                  }}
                  aria-expanded={open}
                >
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
                    </div>
                  </div>
                  <span className="tiny muted">{open ? 'Hide' : 'Details'}</span>
                </button>

                {open ? (
                  <div className="order-body">
                    <div className="row-actions">
                      <a className="btn btn-sm btn-soft" href={`tel:${order.customer_phone}`}>
                        <Icon name="phone" size={14} /> Call customer
                      </a>
                      <a
                        className="btn btn-sm btn-soft"
                        href={`https://wa.me/${waNumber(order.customer_phone)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Icon name="whatsapp" size={14} /> WhatsApp
                      </a>
                      <a
                        className="btn btn-sm btn-ghost"
                        href={
                          order.delivery_latitude != null && order.delivery_longitude != null
                            ? `https://www.google.com/maps/search/?api=1&query=${order.delivery_latitude},${order.delivery_longitude}`
                            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.delivery_address)}`
                        }
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Icon name="location" size={14} /> {order.delivery_latitude != null ? 'Open GPS pin' : 'Open map'}
                      </a>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => copy('Phone', order.customer_phone)}>
                        <Icon name="copy" size={14} /> Copy phone
                      </button>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => copy('Address', order.delivery_address)}>
                        <Icon name="copy" size={14} /> Copy address
                      </button>
                    </div>

                    <button type="button" className="btn btn-copy" onClick={() => copy('Order', orderSummary(order))}>
                      <Icon name="copy" size={16} /> Copy complete order
                    </button>

                    <div className="kv">
                      <div>
                        <span>Customer</span>
                        <strong>{order.customer_name}</strong>
                      </div>
                      <div>
                        <span>Phone</span>
                        <strong className="mono-num">{order.customer_phone}</strong>
                      </div>
                      <div>
                        <span>Address</span>
                        <strong>{order.delivery_address}</strong>
                      </div>
                      {order.delivery_latitude != null && order.delivery_longitude != null ? (
                        <div>
                          <span>GPS pin</span>
                          <strong className="mono-num">
                            {Number(order.delivery_latitude).toFixed(5)}, {Number(order.delivery_longitude).toFixed(5)}
                          </strong>
                        </div>
                      ) : null}
                      <div>
                        <span>Order ID</span>
                        <strong className="mono-num">{order.order_number}</strong>
                      </div>
                      <div>
                        <span>Payment method</span>
                        <strong>{PAYMENT_META[order.payment_method]?.label || 'Cash on Delivery'}</strong>
                      </div>
                      <div>
                        <span>Payment status</span>
                        <strong className={order.paid ? 'paid-text' : 'unpaid-text'}>{order.paid ? 'Paid' : 'Unpaid'}</strong>
                      </div>
                      <div>
                        <span>Placed</span>
                        <strong>{formatDateTime(order.created_at)}</strong>
                      </div>
                      {order.restaurant_name ? (
                        <div>
                          <span>Restaurant</span>
                          <strong>{order.restaurant_name}</strong>
                        </div>
                      ) : null}
                    </div>

                    {order.notes ? (
                      <div className="notice">
                        <Icon name="info" size={15} /> <span>Customer note: {order.notes}</span>
                      </div>
                    ) : null}

                    <div className="item-lines">
                      {(order.items || []).map((item) => (
                        <div className="item-line" key={item.id}>
                          <span className="qty">{item.quantity}×</span>
                          <span className="grow">{item.name}</span>
                          <span className="mono-num">{money(item.line_total)}</span>
                        </div>
                      ))}
                    </div>

                    <div className="totals">
                      <div>
                        <span>Subtotal</span>
                        <span className="mono-num">{money(order.subtotal)} OMR</span>
                      </div>
                      <div>
                        <span>Delivery</span>
                        <span className="mono-num">{money(order.delivery_fee)} OMR</span>
                      </div>
                      <div className="grand">
                        <span>Total</span>
                        <span className="mono-num">{money(order.total)} OMR</span>
                      </div>
                    </div>

                    <div className="row-actions">
                      {nextMain ? (
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={busy}
                          onClick={() => changeStatus(order, nextMain)}
                        >
                          <Icon name="check" size={15} />
                          {order.status === 'NEW' ? 'Accept order' : `Mark ${STATUS_META[nextMain].label}`}
                        </button>
                      ) : null}
                      {canCancel ? (
                        <button
                          type="button"
                          className="btn btn-danger-soft"
                          disabled={busy}
                          onClick={() => changeStatus(order, 'CANCELLED')}
                        >
                          <Icon name="close" size={15} /> {order.status === 'NEW' ? 'Reject' : 'Cancel'}
                        </button>
                      ) : null}
                      {!nextMain && !canCancel ? <span className="small muted">This order is closed.</span> : null}
                      <button
                        type="button"
                        className={`btn btn-sm ${order.paid ? 'btn-ghost' : 'btn-soft'}`}
                        disabled={busy}
                        onClick={() => togglePaid(order)}
                      >
                        <Icon name={order.paid ? 'close' : 'check'} size={14} />
                        {order.paid ? 'Mark unpaid' : 'Mark as paid'}
                      </button>
                    </div>

                    <div className="field">
                      <label htmlFor={`note-${order.id}`}>Admin note (visible to the customer)</label>
                      <textarea
                        id={`note-${order.id}`}
                        className="textarea"
                        rows={2}
                        value={notes[order.id] ?? order.admin_notes ?? ''}
                        onChange={(event) => setNotes((prev) => ({ ...prev, [order.id]: event.target.value }))}
                        placeholder="e.g. Rider is on the way, 15 minutes"
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        style={{ alignSelf: 'flex-start' }}
                        disabled={busy}
                        onClick={() => saveNote(order)}
                      >
                        Save note
                      </button>
                    </div>

                    {order.timeline?.length ? (
                      <div className="timeline-mini">
                        {order.timeline.map((event, index) => (
                          <div className="timeline-mini-row" key={`${event.status}-${index}`}>
                            <span className="dot" />
                            <span className="grow">
                              {event.label}
                              {event.note ? <span className="muted"> · {event.note}</span> : null}
                            </span>
                            <span className="tiny muted">{timeAgo(event.created_at)}</span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
