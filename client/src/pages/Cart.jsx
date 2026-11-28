import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { useSettings, money } from '../settings.jsx';
import { useCart } from '../cart.jsx';
import BottomNav from '../components/BottomNav.jsx';
import { useToast } from '../components/ui.jsx';

const CUSTOMER_KEY = 'myfood.customer.v1';

function loadCustomer() {
  try {
    const raw = window.localStorage.getItem(CUSTOMER_KEY);
    if (!raw) return { name: '', phone: '', address: '', notes: '' };
    return { name: '', phone: '', address: '', notes: '', ...JSON.parse(raw) };
  } catch {
    return { name: '', phone: '', address: '', notes: '' };
  }
}

export default function Cart() {
  const navigate = useNavigate();
  const { settings, refresh: refreshSettings } = useSettings();
  const { items, restaurant, count, subtotal, setQuantity, removeItem, clear } = useCart();
  const { push } = useToast();

  const [customer, setCustomer] = useState(loadCustomer);
  const [errors, setErrors] = useState({});
  const [placing, setPlacing] = useState(false);
  const [serverError, setServerError] = useState('');

  useEffect(() => {
    try {
      window.localStorage.setItem(CUSTOMER_KEY, JSON.stringify(customer));
    } catch {
      /* ignore storage errors */
    }
  }, [customer]);

  const deliveryFee = Number(settings.delivery_fee) || 0;
  const minOrder = Number(settings.min_order) || 0;
  const total = useMemo(() => Number((subtotal + deliveryFee).toFixed(3)), [subtotal, deliveryFee]);
  const belowMin = minOrder > 0 && subtotal < minOrder;
  const closed = !settings.is_open || (restaurant && restaurant.is_open === false);

  const update = (field) => (event) => {
    setCustomer((prev) => ({ ...prev, [field]: event.target.value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const validate = () => {
    const next = {};
    if (customer.name.trim().length < 2) next.name = 'Enter the name for this order.';
    const phoneDigits = customer.phone.replace(/\D/g, '');
    if (phoneDigits.length < 8) next.phone = 'Enter a valid phone number (at least 8 digits).';
    if (customer.address.trim().length < 8) next.address = 'Enter a full delivery address.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const placeOrder = async () => {
    if (!items.length || !restaurant || placing) return;
    if (!validate()) return;
    setPlacing(true);
    setServerError('');
    try {
      const data = await api.post('/api/orders', {
        restaurant_id: restaurant.id,
        items: items.map((item) => ({ food_item_id: item.food_item_id, quantity: item.quantity })),
        customer_name: customer.name.trim(),
        customer_phone: customer.phone.trim(),
        delivery_address: customer.address.trim(),
        notes: customer.notes.trim(),
      });
      const order = data.order;
      try {
        window.localStorage.setItem(
          `myfood.order.${order.order_number}`,
          JSON.stringify({ phone: order.customer_phone || customer.phone.trim() }),
        );
        window.localStorage.setItem('myfood.lastOrder', order.order_number);
      } catch {
        /* ignore */
      }
      clear();
      refreshSettings();
      navigate(`/order/${order.order_number}`, { replace: true, state: { order } });
    } catch (err) {
      setServerError(err.message || 'Could not place the order.');
      push(err.message || 'Could not place the order.', 'error');
    } finally {
      setPlacing(false);
    }
  };

  if (!items.length) {
    return (
      <div className="app">
        <div className="page">
          <div className="empty">
            <Icon name="cart" size={34} strokeWidth={1.4} />
            <h3>Your cart is empty</h3>
            <p className="small">Add a few dishes and they will show up here.</p>
            <Link to="/" className="btn btn-primary" style={{ marginTop: 16 }}>
              Browse restaurants
            </Link>
          </div>
        </div>
        <BottomNav />
      </div>
    );
  }

  return (
    <div className="app">
      <div className="page">
        <div className="section-head" style={{ marginTop: 4 }}>
          <h1 style={{ fontSize: '1.25rem' }}>Your cart</h1>
          <button type="button" className="link-btn" onClick={() => { clear(); push('Cart cleared', 'success'); }}>
            Clear
          </button>
        </div>

        {restaurant ? (
          <Link to={`/restaurant/${restaurant.id}`} className="rest-chip">
            <Icon name="store" size={15} />
            <span>{restaurant.name}</span>
            <Icon name="chevron-right" size={14} style={{ marginLeft: 'auto' }} />
          </Link>
        ) : null}

        <div className="stack" style={{ marginTop: 14 }}>
          {items.map((item) => (
            <article key={item.food_item_id} className="cart-line">
              {item.image_url ? (
                <img className="dish-thumb" src={item.image_url} alt={item.name} loading="lazy" />
              ) : (
                <div className="thumb-fallback" aria-hidden="true">
                  <Icon name="bowl" size={18} />
                </div>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                  <h3 style={{ fontSize: '0.92rem', flex: 1 }}>{item.name}</h3>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => removeItem(item.food_item_id)}
                    aria-label={`Remove ${item.name}`}
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </div>
                <div className="tiny muted">{money(item.price)} OMR each</div>
                <div className="dish-actions" style={{ marginTop: 8 }}>
                  <div className="stepper">
                    <button
                      type="button"
                      onClick={() => setQuantity(item.food_item_id, item.quantity - 1)}
                      aria-label={`Decrease ${item.name}`}
                    >
                      <Icon name="minus" size={14} />
                    </button>
                    <span>{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => setQuantity(item.food_item_id, item.quantity + 1)}
                      aria-label={`Increase ${item.name}`}
                    >
                      <Icon name="plus" size={14} />
                    </button>
                  </div>
                  <span className="price" style={{ marginLeft: 'auto' }}>
                    {money(item.price * item.quantity)} OMR
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>

        <section className="section">
          <div className="section-head">
            <h2>Delivery details</h2>
          </div>
          <div className="card">
            <div className="field">
              <label htmlFor="customer-name">Your name</label>
              <input
                id="customer-name"
                value={customer.name}
                onChange={update('name')}
                placeholder="e.g. Ahmed Al Balushi"
                autoComplete="name"
                aria-invalid={!!errors.name}
              />
              {errors.name ? <div className="error-text">{errors.name}</div> : null}
            </div>
            <div className="field">
              <label htmlFor="customer-phone">Phone number</label>
              <input
                id="customer-phone"
                value={customer.phone}
                onChange={update('phone')}
                placeholder="e.g. 9123 4567"
                inputMode="tel"
                autoComplete="tel"
                aria-invalid={!!errors.phone}
              />
              {errors.phone ? <div className="error-text">{errors.phone}</div> : null}
            </div>
            <div className="field">
              <label htmlFor="customer-address">Delivery address</label>
              <textarea
                id="customer-address"
                rows={2}
                value={customer.address}
                onChange={update('address')}
                placeholder="Building, street, area, city"
                autoComplete="street-address"
                aria-invalid={!!errors.address}
              />
              {errors.address ? <div className="error-text">{errors.address}</div> : null}
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="customer-notes">Order notes (optional)</label>
              <textarea
                id="customer-notes"
                rows={2}
                value={customer.notes}
                onChange={update('notes')}
                placeholder="e.g. extra napkins, no onion"
              />
            </div>
          </div>
        </section>

        <section className="section">
          <div className="card">
            <div className="summary-row">
              <span>Subtotal ({count} item{count === 1 ? '' : 's'})</span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>{money(subtotal)} OMR</span>
            </div>
            <div className="summary-row">
              <span>Delivery fee</span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>{money(deliveryFee)} OMR</span>
            </div>
            <div className="summary-row total">
              <span>Total</span>
              <span>{money(total)} OMR</span>
            </div>
            {belowMin ? (
              <div className="notice warn" style={{ marginTop: 10 }}>
                <Icon name="info" size={15} />
                <span>Minimum order is {money(minOrder)} OMR. Add {money(minOrder - subtotal)} OMR more to continue.</span>
              </div>
            ) : null}
            {closed ? (
              <div className="notice warn" style={{ marginTop: 10 }}>
                <Icon name="clock" size={15} />
                <span>Ordering is paused while we are closed. Please try again during opening hours.</span>
              </div>
            ) : null}
            {serverError ? (
              <div className="notice danger" style={{ marginTop: 10 }}>
                <Icon name="alert" size={15} />
                <span>{serverError}</span>
              </div>
            ) : null}

            <button
              type="button"
              className="btn btn-primary btn-block"
              style={{ marginTop: 14 }}
              onClick={placeOrder}
              disabled={placing || belowMin || closed}
            >
              {placing ? 'Placing order…' : `Place order · ${money(total)} OMR`}
            </button>
            <p className="tiny muted" style={{ textAlign: 'center', marginTop: 10 }}>
              Cash on delivery · We will call you to confirm
            </p>
          </div>
        </section>
      </div>
      <BottomNav />
    </div>
  );
}
