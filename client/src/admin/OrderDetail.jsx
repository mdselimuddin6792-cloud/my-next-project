import { useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { copyText, formatDateTime, money, PAYMENT_META, STATUS_META, timeAgo } from '../settings.jsx';
import { StatusBadge, useToast } from '../components/ui.jsx';
import { hasPin, mapLink, orderSummary, pinText, waNumber } from './orderTools.js';
import './orderDetail.css';

const FLOW = ['NEW', 'ACCEPTED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED'];

/**
 * Full-screen order sheet for the admin phone — everything a rider needs in one
 * place: who to call, where to go, what is in the bag, and the one big button
 * that moves the order to its next status.
 */
export default function OrderDetail({ order: incoming, onClose, onUpdated }) {
  const { push } = useToast();
  const [order, setOrder] = useState(incoming);
  const [note, setNote] = useState(incoming?.admin_notes || '');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    setOrder(incoming);
    setNote(incoming?.admin_notes || '');
  }, [incoming]);

  // The sheet covers the screen: no background scrolling, Escape closes it.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  if (!order) return null;

  const apply = (updated) => {
    setOrder(updated);
    onUpdated?.(updated);
  };

  const patch = async (body, message) => {
    setBusy(body.status || body.payment_status || 'note');
    try {
      const data = await api.patch(`/api/admin/orders/${order.id}`, body);
      apply(data.order);
      if (message) push(message, 'success');
    } catch (error) {
      push(error.message || 'Could not update the order.', 'error');
    } finally {
      setBusy('');
    }
  };

  const changeStatus = (status) => {
    if (status === 'CANCELLED' && !window.confirm(`Cancel order ${order.order_number}? The customer will see it as cancelled.`)) {
      return;
    }
    patch({ status }, `${order.order_number} → ${STATUS_META[status]?.label || status}`);
  };

  const togglePaid = () =>
    patch(
      { payment_status: order.paid ? 'UNPAID' : 'PAID' },
      order.paid ? `${order.order_number} marked unpaid.` : `${order.order_number} marked paid.`,
    );

  const saveNote = () => patch({ admin_notes: note }, 'Note saved.');

  const copy = async (label, value) => {
    const ok = await copyText(value);
    push(ok ? `${label} copied.` : `Could not copy the ${label.toLowerCase()}.`, ok ? 'success' : 'error');
  };

  const items = order.items || [];
  const nextMain = (order.next_statuses || []).find((status) => status !== 'CANCELLED');
  const canCancel = (order.next_statuses || []).includes('CANCELLED');
  const currentIndex = FLOW.indexOf(order.status);
  const pin = pinText(order);
  const initials = String(order.customer_name || '?').trim().slice(0, 1).toUpperCase();

  return (
    <div className="od-backdrop" role="dialog" aria-modal="true" aria-label={`Order ${order.order_number}`}>
      <div className="od-sheet">
        <header className="od-head">
          <button type="button" className="od-close" onClick={onClose} aria-label="Close order">
            <Icon name="close" size={18} />
          </button>
          <div className="grow">
            <div className="od-num mono-num">{order.order_number}</div>
            <div className="tiny muted">
              {formatDateTime(order.created_at)} · {timeAgo(order.created_at)}
            </div>
          </div>
          <StatusBadge status={order.status} label={order.status_label} />
        </header>

        <div className="od-scroll">
          <div className="od-block">
            <span className="od-block-title">Progress</span>
            <div className="od-flow">
              {order.status === 'CANCELLED' ? (
                <span className="od-step cancelled">Cancelled</span>
              ) : (
                FLOW.map((status, index) => (
                  <span
                    key={status}
                    className={`od-step ${index < currentIndex ? 'done' : ''} ${status === order.status ? 'current' : ''}`.trim()}
                  >
                    {STATUS_META[status]?.label || status}
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="od-block">
            <span className="od-block-title">Customer</span>
            <div className="od-customer">
              <span className="od-avatar">{initials}</span>
              <div className="grow">
                <strong>{order.customer_name}</strong>
                <div className="small muted mono-num">{order.customer_phone}</div>
              </div>
            </div>
            <div className="od-quick">
              <a className="btn btn-sm btn-soft" href={`tel:${order.customer_phone}`}>
                <Icon name="phone" size={15} /> Call
              </a>
              <a
                className="btn btn-sm btn-soft"
                href={`https://wa.me/${waNumber(order.customer_phone)}`}
                target="_blank"
                rel="noreferrer"
              >
                <Icon name="whatsapp" size={15} /> WhatsApp
              </a>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => copy('Phone', order.customer_phone)}>
                <Icon name="copy" size={15} /> Phone
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => copy('Address', order.delivery_address)}>
                <Icon name="copy" size={15} /> Address
              </button>
            </div>
          </div>

          <div className="od-block">
            <span className="od-block-title">Delivery address</span>
            <div className="small">{order.delivery_address}</div>
            {pin ? <div className="tiny muted mono-num">GPS {pin}</div> : null}
            <div className="row-actions">
              <a className="btn btn-sm btn-soft" href={mapLink(order)} target="_blank" rel="noreferrer">
                <Icon name="location" size={15} /> {hasPin(order) ? 'Open GPS pin' : 'Open map'}
              </a>
              {pin ? (
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => copy('GPS', pin)}>
                  <Icon name="copy" size={15} /> Copy GPS
                </button>
              ) : null}
            </div>
          </div>

          <div className="od-block">
            <span className="od-block-title">Items ({items.length})</span>
            {order.restaurant_name ? <div className="tiny muted">{order.restaurant_name}</div> : null}
            {items.map((item) => (
              <div className="od-item" key={item.id}>
                <span className="qty">{item.quantity}×</span>
                <span className="grow">
                  <strong>{item.name}</strong>
                  <div className="tiny muted mono-num">
                    {money(item.unit_price ?? item.price)} OMR each
                  </div>
                </span>
                <span className="mono-num">{money(item.line_total)}</span>
              </div>
            ))}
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
          </div>

          <div className="od-block">
            <span className="od-block-title">Payment</span>
            <div className="od-pay">
              <div>
                <strong>{PAYMENT_META[order.payment_method]?.label || 'Cash on Delivery'}</strong>
                <div className={`small ${order.paid ? 'paid-text' : 'unpaid-text'}`}>{order.paid ? 'Paid' : 'Unpaid'}</div>
              </div>
              <button
                type="button"
                className={`btn btn-sm ${order.paid ? 'btn-ghost' : 'btn-soft'}`}
                disabled={Boolean(busy)}
                onClick={togglePaid}
              >
                <Icon name={order.paid ? 'close' : 'check'} size={14} />
                {order.paid ? 'Mark unpaid' : 'Mark as paid'}
              </button>
            </div>
          </div>

          {order.notes ? (
            <div className="notice">
              <Icon name="info" size={15} /> <span>Customer note: {order.notes}</span>
            </div>
          ) : null}

          <div className="od-block">
            <span className="od-block-title">Note for the customer</span>
            <textarea
              className="textarea"
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="e.g. Rider is on the way, 15 minutes"
            />
            <button
              type="button"
              className="btn btn-sm btn-outline"
              style={{ alignSelf: 'flex-start' }}
              disabled={busy === 'note'}
              onClick={saveNote}
            >
              Save note
            </button>
          </div>

          <button type="button" className="btn btn-copy" onClick={() => copy('Order', orderSummary(order))}>
            <Icon name="copy" size={16} /> Copy complete order
          </button>

          {order.timeline?.length ? (
            <div className="od-block">
              <span className="od-block-title">Timeline</span>
              <div className="od-timeline">
                {order.timeline.map((event, index) => (
                  <div className="od-tl-row" key={`${event.status}-${index}`}>
                    <span className="dot" />
                    <span className="grow">
                      {event.label}
                      {event.note ? <span className="muted"> · {event.note}</span> : null}
                    </span>
                    <span className="tiny muted">{timeAgo(event.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <footer className="od-actions">
          {nextMain ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={Boolean(busy)}
              onClick={() => changeStatus(nextMain)}
            >
              <Icon name="check" size={16} />
              {order.status === 'NEW' ? 'Accept order' : `Mark ${STATUS_META[nextMain]?.label || nextMain}`}
            </button>
          ) : null}
          {canCancel ? (
            <button
              type="button"
              className="btn btn-danger-soft"
              disabled={Boolean(busy)}
              onClick={() => changeStatus('CANCELLED')}
            >
              <Icon name="close" size={16} /> {order.status === 'NEW' ? 'Reject' : 'Cancel'}
            </button>
          ) : null}
          {!nextMain && !canCancel ? <span className="small muted">This order is closed.</span> : null}
          <a className="btn btn-soft btn-icon-only" href={`tel:${order.customer_phone}`} aria-label="Call customer">
            <Icon name="phone" size={18} />
          </a>
        </footer>
      </div>
    </div>
  );
}
