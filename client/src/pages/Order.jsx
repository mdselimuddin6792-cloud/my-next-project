import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveEvents } from '../live.js';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { useSettings, money, PAYMENT_META, STATUS_META, STATUS_SEQUENCE, formatTime, timeAgo } from '../settings.jsx';
import BottomNav from '../components/BottomNav.jsx';
import MapPicker from '../components/MapPicker.jsx';

const storedPhone = (orderNumber) => {
  try {
    const scoped = window.localStorage.getItem(`myfood.order.${orderNumber}`);
    if (scoped) return JSON.parse(scoped)?.phone || '';
    const last = window.localStorage.getItem('myfood.lastOrder');
    if (last === orderNumber) {
      const customer = JSON.parse(window.localStorage.getItem('myfood.customer.v1') || '{}');
      return customer.phone || '';
    }
    return '';
  } catch {
    return '';
  }
};

export default function Order() {
  const { orderNumber } = useParams();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { settings } = useSettings();

  const initialOrder = location.state?.order || null;
  const [order, setOrder] = useState(initialOrder);
  const [phone, setPhone] = useState(() => searchParams.get('phone') || storedPhone(orderNumber));
  const [needsPhone, setNeedsPhone] = useState(false);
  const [phoneInput, setPhoneInput] = useState(phone);
  const [loading, setLoading] = useState(!initialOrder);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [payNotice, setPayNotice] = useState('');
  const [payBusy, setPayBusy] = useState(false);
  const sessionId = searchParams.get('session_id');
  const paymentFlag = searchParams.get('payment');

  const fetchOrder = useCallback(
    async (value, quiet = false) => {
      if (!quiet) setRefreshing(true);
      try {
        // The device session created at checkout identifies the customer, so no
        // phone number is needed. Orders placed before that change fall back to
        // the phone check.
        let data;
        try {
          data = await api.get(`/api/my/orders/${encodeURIComponent(orderNumber)}`);
        } catch (err) {
          if (err.status !== 404 || !value) throw err;
          data = await api.get(`/api/orders/${encodeURIComponent(orderNumber)}?phone=${encodeURIComponent(value)}`);
        }
        setOrder(data.order);
        setError('');
      } catch (err) {
        if (err.status === 404) {
          setError('We could not find that order on this device. Enter the phone number used for the order.');
          setNeedsPhone(true);
        } else {
          setError(err.message || 'Could not load the order.');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [orderNumber],
  );

  useEffect(() => {
    if (orderNumber) fetchOrder(phone);
    else setLoading(false);
  }, [orderNumber, phone, fetchOrder]);

  // Live: the admin changing the status pushes it here instantly, so the
  // customer never waits for a refresh. The timer is only a slow safety net.
  useLiveEvents((event) => {
    if (!orderNumber) return;
    if (event.type === 'reconnect') {
      fetchOrder(phone, true);
      return;
    }
    if (event.type !== 'order.updated') return;
    const updated = event.payload?.order;
    if (updated && updated.order_number === orderNumber) {
      setOrder(updated);
      setError('');
      return;
    }
    fetchOrder(phone, true);
  });

  useEffect(() => {
    if (!orderNumber) return undefined;
    const timer = window.setInterval(() => fetchOrder(phone, true), 60000);
    return () => window.clearInterval(timer);
  }, [orderNumber, phone, fetchOrder]);

  // Returning from the card gateway: the server asks Stripe whether the money
  // was actually taken, so PAID is only ever shown for a confirmed charge.
  useEffect(() => {
    if (!orderNumber) return undefined;
    if (paymentFlag === 'cancelled') {
      setPayNotice('Card payment was cancelled. You can try again or choose cash on delivery.');
      return undefined;
    }
    if (!sessionId) return undefined;
    let alive = true;
    setPayNotice('Confirming your card payment…');
    api
      .get(`/api/payments/verify?session_id=${encodeURIComponent(sessionId)}&order_number=${encodeURIComponent(orderNumber)}`)
      .then((data) => {
        if (!alive) return;
        if (data.order) setOrder(data.order);
        setPayNotice(
          data.paid
            ? 'Card payment confirmed. Thank you!'
            : 'Your bank is still confirming the payment. This page updates automatically.',
        );
      })
      .catch((err) => {
        if (alive) setPayNotice(err.message || 'Could not confirm the card payment yet.');
      });
    return () => {
      alive = false;
    };
  }, [orderNumber, sessionId, paymentFlag]);

  const submitPhone = (event) => {
    event.preventDefault();
    const digits = phoneInput.replace(/\D/g, '');
    if (digits.length < 8) {
      setError('Enter the phone number used for this order.');
      return;
    }
    setPhone(phoneInput.trim());
    setNeedsPhone(false);
    setLoading(true);
    fetchOrder(phoneInput.trim());
  };

  const timeline = useMemo(() => {
    if (!order) return [];
    const events = order.timeline || [];
    return STATUS_SEQUENCE.map((status) => {
      const event = events.find((row) => row.status === status);
      return { status, at: event?.at || event?.created_at || null, label: STATUS_META[status]?.label || status };
    });
  }, [order]);

  const currentIndex = order ? STATUS_SEQUENCE.indexOf(order.status) : -1;

  const payNow = async () => {
    if (!order || payBusy) return;
    setPayBusy(true);
    setPayNotice('');
    try {
      const data = await api.post('/api/payments/checkout', {
        order_number: order.order_number,
        phone: order.customer_phone,
      });
      if (data.checkout_url) {
        window.location.assign(data.checkout_url);
        return;
      }
      setPayNotice('Could not start the card payment. Please try again.');
    } catch (err) {
      setPayNotice(err.message || 'Could not start the card payment.');
    } finally {
      setPayBusy(false);
    }
  };

  if (needsPhone) {
    return (
      <div className="app">
        <div className="page">
          <div className="card" style={{ marginTop: 20 }}>
            <h1 style={{ fontSize: '1.15rem' }}>Track your order</h1>
            <p className="small" style={{ marginTop: 6 }}>
              Enter the phone number you used when placing order <strong>{orderNumber}</strong>.
            </p>
            <form onSubmit={submitPhone} style={{ marginTop: 14 }}>
              <div className="field">
                <label htmlFor="track-phone">Phone number</label>
                <input
                  id="track-phone"
                  value={phoneInput}
                  onChange={(event) => setPhoneInput(event.target.value)}
                  placeholder="e.g. 9123 4567"
                  inputMode="tel"
                  autoComplete="tel"
                />
              </div>
              {error ? (
                <div className="notice danger" style={{ marginBottom: 12 }}>
                  <Icon name="alert" size={15} />
                  <span>{error}</span>
                </div>
              ) : null}
              <button type="submit" className="btn btn-primary btn-block">Show my order</button>
            </form>
            <div style={{ textAlign: 'center', marginTop: 12 }}>
              <Link to="/" className="link-btn">Back to home</Link>
            </div>
          </div>
        </div>
        <BottomNav />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="app">
        <div className="page">
          <div className="skeleton" style={{ height: 150, borderRadius: 18 }} />
          <div className="skeleton" style={{ height: 220, marginTop: 14 }} />
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="app">
        <div className="page">
          <div className="empty">
            <Icon name="alert" size={32} strokeWidth={1.5} />
            <h3>{error || 'Order not found'}</h3>
            <Link to="/orders" className="btn btn-primary" style={{ marginTop: 14 }}>Find another order</Link>
          </div>
        </div>
        <BottomNav />
      </div>
    );
  }

  const cancelled = order.status === 'CANCELLED';
  const delivered = order.status === 'DELIVERED';

  return (
    <div className="app">
      <div className="page">
        <div className={`confirm-card ${cancelled ? 'muted-card' : ''}`}>
          <div className={`confirm-icon ${cancelled ? 'cancelled' : ''}`}>
            <Icon name={cancelled ? 'close' : delivered ? 'check' : 'receipt'} size={26} strokeWidth={2.4} />
          </div>
          <h1>
            {cancelled
              ? 'Order cancelled'
              : delivered
                ? 'Delivered — enjoy your meal!'
                : 'Order confirmed'}
          </h1>
          <p className="small" style={{ marginTop: 6 }}>
            {cancelled
              ? 'This order was cancelled. Feel free to place a new one.'
              : delivered
                ? 'Thanks for ordering with us.'
                : `We sent your order to ${order.restaurant_name}. Your status updates automatically.`}
          </p>
          <div className="order-code">
            <span className="tiny muted">Order number</span>
            <strong>{order.order_number}</strong>
          </div>
          <div className="confirm-meta">
            <span className="badge soft">{order.restaurant_name}</span>
            <span className="badge soft">{order.items.length} item{order.items.length === 1 ? '' : 's'}</span>
            <span className="badge soft">{money(order.total)} OMR</span>
          </div>
        </div>

        {!cancelled ? (
          <section className="section">
            <div className="section-head">
              <h2>Order status</h2>
              <button
                type="button"
                className="link-btn"
                onClick={() => fetchOrder(phone)}
                disabled={refreshing}
              >
                <Icon name="refresh" size={14} /> {refreshing ? 'Updating' : 'Refresh'}
              </button>
            </div>
            <div className="card">
              <div className="status-headline">
                <span className={`status-badge ${order.status}`}>{STATUS_META[order.status]?.label || order.status}</span>
                <span className="tiny muted">
                  Updated {order.updated_at ? timeAgo(order.updated_at) : timeAgo(order.created_at)}
                </span>
              </div>
              <ol className="timeline">
                {timeline.map((step, index) => {
                  const state = index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'todo';
                  return (
                    <li key={step.status} className={state}>
                      <span className="timeline-dot">
                        {state === 'done' ? <Icon name="check" size={12} strokeWidth={3} /> : null}
                      </span>
                      <div className="timeline-body">
                        <strong>{step.label}</strong>
                        <span className="tiny muted">
                          {step.at ? formatTime(step.at) : state === 'current' ? 'Happening now' : 'Pending'}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
              {order.admin_notes ? (
                <div className="notice" style={{ marginTop: 12 }}>
                  <Icon name="info" size={15} />
                  <span>Note from {settings.business_name}: {order.admin_notes}</span>
                </div>
              ) : null}
            </div>
          </section>
        ) : (
          <section className="section">
            <div className="notice danger">
              <Icon name="close" size={15} />
              <span>This order is cancelled. Delivery and payment are not required.</span>
            </div>
          </section>
        )}

        <section className="section">
          <div className="section-head">
            <h2>Your items</h2>
          </div>
          <div className="card">
            {order.items.map((item) => (
              <div key={item.id} className="summary-row">
                <span>
                  <strong>{item.quantity}×</strong> {item.name}
                </span>
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>{money(item.line_total)} OMR</span>
              </div>
            ))}
            <div className="summary-row"><span>Subtotal</span><span>{money(order.subtotal)} OMR</span></div>
            <div className="summary-row"><span>Delivery fee</span><span>{money(order.delivery_fee)} OMR</span></div>
            <div className="summary-row total"><span>Total</span><span>{money(order.total)} OMR</span></div>
          </div>
        </section>

        <section className="section">
          <div className="section-head">
            <h2>Payment</h2>
            <span className={`pay-pill ${order.paid ? 'paid' : 'unpaid'}`}>{order.paid ? 'Paid' : 'Unpaid'}</span>
          </div>
          <div className="card">
            <div className="pay-summary">
              <span className="pay-icon">
                <Icon name={order.payment_method === 'CARD' ? 'card' : 'cash'} size={18} />
              </span>
              <div>
                <strong>{PAYMENT_META[order.payment_method]?.label || 'Cash on Delivery'}</strong>
                <div className="tiny muted">
                  {order.paid
                    ? 'Payment received — thank you'
                    : order.payment_method === 'CARD'
                      ? 'Card payment not completed yet'
                      : `Pay ${money(order.total)} OMR in cash when your order arrives`}
                </div>
              </div>
              <strong className="pay-amount">{money(order.total)} OMR</strong>
            </div>
            {payNotice ? (
              <div className="notice" style={{ marginTop: 10 }}>
                <Icon name="info" size={15} />
                <span>{payNotice}</span>
              </div>
            ) : null}
            {!order.paid && order.payment_method === 'CARD' && !cancelled ? (
              <button type="button" className="btn btn-primary btn-block" style={{ marginTop: 12 }} onClick={payNow} disabled={payBusy}>
                <Icon name="card" size={16} /> {payBusy ? 'Opening secure payment…' : 'Pay now by card'}
              </button>
            ) : null}
          </div>
        </section>

        <section className="section">
          <div className="section-head">
            <h2>Delivery details</h2>
          </div>
          <div className="card stack-tight">
            <div><span className="tiny muted">Name</span><div>{order.customer_name}</div></div>
            <div><span className="tiny muted">Phone</span><div>{order.customer_phone}</div></div>
            <div><span className="tiny muted">Address</span><div>{order.delivery_address}</div></div>
            {order.delivery_latitude != null && order.delivery_longitude != null ? (
              <div>
                <span className="tiny muted">Map location</span>
                <MapPicker
                  readOnly
                  height={190}
                  value={{ latitude: order.delivery_latitude, longitude: order.delivery_longitude }}
                />
                <a
                  className="link-btn"
                  style={{ marginTop: 6 }}
                  href={`https://www.google.com/maps/search/?api=1&query=${order.delivery_latitude},${order.delivery_longitude}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Icon name="location" size={13} /> Open in Maps
                </a>
              </div>
            ) : null}
            {order.notes ? <div><span className="tiny muted">Notes</span><div>{order.notes}</div></div> : null}
          </div>
        </section>

        <div className="section" style={{ display: 'flex', gap: 8 }}>
          {settings.phone ? (
            <a className="btn btn-ghost" style={{ flex: 1 }} href={`tel:${settings.phone.replace(/\s+/g, '')}`}>
              <Icon name="phone" size={16} /> Call us
            </a>
          ) : null}
          {settings.whatsapp ? (
            <a
              className="btn btn-ghost"
              style={{ flex: 1 }}
              href={`https://wa.me/${settings.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(`Order ${order.order_number}`)}`}
              target="_blank"
              rel="noreferrer"
            >
              <Icon name="whatsapp" size={16} /> WhatsApp
            </a>
          ) : null}
        </div>

        <div style={{ textAlign: 'center', padding: '4px 0 8px' }}>
          <Link to="/" className="btn btn-primary">Order again</Link>
        </div>
      </div>
      <BottomNav />
    </div>
  );
}
