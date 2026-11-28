import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { useSettings, money } from '../settings.jsx';
import { useCart } from '../cart.jsx';
import CartBar from '../components/CartBar.jsx';
import BottomNav from '../components/BottomNav.jsx';
import { useToast } from '../components/ui.jsx';

export default function Restaurant() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const { addItem, quantityOf, setQuantity, cart } = useCart();
  const { push } = useToast();

  const [data, setData] = useState(null);
  const [activeCategory, setActiveCategory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(null);
  const openWarning = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const result = await api.get(`/api/restaurants/${id}`);
        if (cancelled) return;
        setData(result);
        setActiveCategory(result.categories?.[0]?.id ?? null);
      } catch (err) {
        if (!cancelled) setError(err.message || 'Restaurant not found.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const restaurant = data?.restaurant;
  const categories = data?.categories || [];
  const closed = restaurant ? !restaurant.is_open || !settings.is_open : false;

  const visibleCategories = useMemo(() => {
    if (!activeCategory) return categories;
    return categories.filter((category) => category.id === activeCategory);
  }, [categories, activeCategory]);

  const startAdd = (item) => {
    if (closed) {
      push('This restaurant is closed right now.', 'error');
      return;
    }
    if (cart.items.length && cart.restaurant && cart.restaurant.id !== restaurant.id) {
      setPending(item);
      return;
    }
    addItem(restaurant, item, 1);
    push(`${item.name} added to cart`, 'success');
    if (!openWarning.current) openWarning.current = true;
  };

  const confirmReplace = () => {
    if (!pending) return;
    addItem(restaurant, pending, 1);
    push(`${pending.name} added. Previous cart was cleared.`, 'success');
    setPending(null);
  };

  if (loading) {
    return (
      <div className="app">
        <div className="page">
          <div className="skeleton" style={{ height: 190, borderRadius: 18 }} />
          <div className="skeleton" style={{ height: 22, width: '55%', marginTop: 16 }} />
          <div className="skeleton" style={{ height: 90, marginTop: 14 }} />
          <div className="skeleton" style={{ height: 90, marginTop: 10 }} />
        </div>
      </div>
    );
  }

  if (error || !restaurant) {
    return (
      <div className="app">
        <div className="page">
          <div className="empty">
            <Icon name="alert" size={32} strokeWidth={1.5} />
            <h3>{error || 'Restaurant not found'}</h3>
            <Link to="/" className="btn btn-primary" style={{ marginTop: 14 }}>
              Back to home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const flatItems = categories.flatMap((category) => category.items);

  return (
    <div className="app">
      <div className="page-tight" style={{ paddingTop: 12 }}>
        <button type="button" className="btn btn-ghost" onClick={() => navigate(-1)} style={{ paddingLeft: 0 }}>
          <Icon name="arrow-left" size={18} /> Back
        </button>
      </div>

      <div className="hero">
        {restaurant.image_url ? (
          <img src={restaurant.image_url} alt={restaurant.name} />
        ) : (
          <div className="thumb-fallback" style={{ height: 180 }} aria-hidden="true">
            <Icon name="store" size={40} />
          </div>
        )}
        <div className="hero-overlay">
          <span className={`status-pill ${closed ? 'closed' : ''}`} style={{ alignSelf: 'flex-start' }}>
            <span className="dot" />
            {closed ? 'Closed' : 'Open now'}
          </span>
        </div>
      </div>

      <div className="page" style={{ paddingTop: 0 }}>
        <div className="hero-card">
          <h1>{restaurant.name}</h1>
          {restaurant.cuisine ? <div className="tiny muted" style={{ marginTop: 2 }}>{restaurant.cuisine}</div> : null}
          <p className="small" style={{ marginTop: 8 }}>{restaurant.description}</p>
          <div className="meta-row">
            <span className="badge soft">{restaurant.item_count} items</span>
            <span className="badge soft">Delivery {money(settings.delivery_fee)} OMR</span>
            {settings.min_order ? <span className="badge soft">Min {money(settings.min_order)} OMR</span> : null}
          </div>
        </div>

        {closed ? (
          <div className="notice warn" style={{ marginTop: 14 }}>
            <Icon name="clock" size={16} />
            <span>
              {restaurant.is_open
                ? `${settings.business_name} is currently closed. You can browse the menu but ordering is paused.`
                : `${restaurant.name} is closed right now. Please try again later.`}
            </span>
          </div>
        ) : null}

        {categories.length ? (
          <>
            <div className="cat-tabs">
              {categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className={`cat-tab ${activeCategory === category.id ? 'active' : ''}`}
                  onClick={() => setActiveCategory(category.id)}
                >
                  <Icon name={category.icon || 'other'} size={14} />
                  {category.name}
                </button>
              ))}
            </div>

            {visibleCategories.map((category) => (
              <section key={category.id} className="section">
                <div className="section-head">
                  <h2>{category.name}</h2>
                  <span className="tiny muted">{category.items.length} items</span>
                </div>
                <div className="stack">
                  {category.items.map((item) => {
                    const qty = quantityOf(item.id);
                    return (
                      <article key={item.id} className={`dish-row ${item.is_available ? '' : 'disabled'}`}>
                        {item.image_url ? (
                          <img className="dish-thumb" src={item.image_url} alt={item.name} loading="lazy" />
                        ) : (
                          <div className="thumb-fallback" aria-hidden="true">
                            <Icon name="bowl" size={20} />
                          </div>
                        )}
                        <div className="dish-body">
                          <h3 style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            {item.name}
                            {item.is_available ? null : <span className="badge closed">Unavailable</span>}
                          </h3>
                          <p className="desc">{item.description}</p>
                          <div className="dish-actions">
                            <span className="price">{money(item.price)} OMR</span>
                            {item.old_price ? <span className="price-strike">{money(item.old_price)}</span> : null}
                            {item.is_available ? (
                              qty > 0 ? (
                                <div className="stepper" style={{ marginLeft: 'auto' }}>
                                  <button type="button" onClick={() => setQuantity(item.id, qty - 1)} aria-label={`Remove one ${item.name}`}>
                                    <Icon name="minus" size={14} />
                                  </button>
                                  <span>{qty}</span>
                                  <button type="button" onClick={() => setQuantity(item.id, qty + 1)} aria-label={`Add one ${item.name}`}>
                                    <Icon name="plus" size={14} />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className="add-btn"
                                  style={{ marginLeft: 'auto' }}
                                  onClick={() => startAdd(item)}
                                  disabled={closed}
                                >
                                  <Icon name="plus" size={14} /> Add
                                </button>
                              )
                            ) : null}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                  {!category.items.length ? <div className="small muted">No dishes in this category yet.</div> : null}
                </div>
              </section>
            ))}
          </>
        ) : (
          <div className="empty">
            <Icon name="bowl" size={30} strokeWidth={1.4} />
            <h3>This restaurant has no dishes yet</h3>
            <p className="small">{flatItems.length ? '' : 'Please check back soon.'}</p>
          </div>
        )}
      </div>

      {pending ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setPending(null)}>
          <div className="sheet" onClick={(event) => event.stopPropagation()}>
            <div className="sheet-head">
              <h2>Start a new cart?</h2>
              <button type="button" className="btn btn-icon" onClick={() => setPending(null)} aria-label="Close">
                <Icon name="close" size={16} />
              </button>
            </div>
            <p className="small">
              Your cart has items from <strong>{cart.restaurant?.name}</strong>. Adding from {restaurant.name} will clear it.
            </p>
            <div className="sheet-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setPending(null)}>
                Keep current cart
              </button>
              <button type="button" className="btn btn-primary" onClick={confirmReplace}>
                Clear and add
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <CartBar />
      <BottomNav />
    </div>
  );
}
