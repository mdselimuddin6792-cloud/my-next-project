import { useEffect, useMemo, useState } from 'react';
import { useLiveEvents } from '../live.js';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { useSettings, money } from '../settings.jsx';
import { useCart } from '../cart.jsx';
import CartBar from '../components/CartBar.jsx';
import BottomNav from '../components/BottomNav.jsx';

function Thumb({ src, alt, name }) {
  if (src) return <img src={src} alt={alt} loading="lazy" />;
  return (
    <div className="thumb-fallback" aria-hidden="true">
      <Icon name="bowl" size={22} />
      <span>{(name || '?').slice(0, 1)}</span>
    </div>
  );
}

export default function Home() {
  const navigate = useNavigate();
  const { settings, loading: settingsLoading } = useSettings();
  const { addItem, cart } = useCart();

  const [categories, setCategories] = useState([]);
  const [restaurants, setRestaurants] = useState([]);
  const [featured, setFeatured] = useState([]);
  const [offers, setOffers] = useState([]);
  const [activeCategory, setActiveCategory] = useState(null);
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [categoriesData, restaurantsData, featuredData, offersData] = await Promise.all([
          api.get('/api/categories'),
          api.get('/api/restaurants'),
          api.get('/api/featured'),
          api.get('/api/offers'),
        ]);
        if (cancelled) return;
        setCategories(categoriesData.categories || []);
        setRestaurants(restaurantsData.restaurants || []);
        setFeatured(featuredData.items || []);
        setOffers(offersData.items || []);
      } catch (err) {
        if (!cancelled) setError(err.message || 'Could not load the menu.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reload]);

  // An admin price, menu or branding change is pushed here, so the home screen
  // reloads at once instead of showing yesterday's price.
  useLiveEvents((event) => {
    if (event.type === 'catalog.updated' || event.type === 'reconnect') {
      setReload((count) => count + 1);
    }
  });

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setSearchResults(null);
      return undefined;
    }
    const timer = window.setTimeout(async () => {
      try {
        const data = await api.get(`/api/search?q=${encodeURIComponent(term)}`);
        setSearchResults({ items: data.items || [], restaurants: data.restaurants || [] });
      } catch {
        setSearchResults({ items: [], restaurants: [] });
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [query]);

  const visibleRestaurants = useMemo(() => {
    if (!activeCategory) return restaurants;
    return restaurants.filter((restaurant) => restaurant.category_ids?.includes(activeCategory));
  }, [restaurants, activeCategory]);

  const quickAdd = (item) => {
    const restaurant = restaurants.find((row) => row.id === item.restaurant_id) || {
      id: item.restaurant_id,
      name: item.restaurant_name,
      is_open: item.restaurant_is_open !== false,
      image_url: item.image_url,
    };
    addItem(restaurant, item, 1);
    navigate('/cart');
  };

  const openRestaurantWithItem = (item) => {
    navigate(`/restaurant/${item.restaurant_id}`);
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-row">
          <div className="brand-mark">
            <img src={settings.logo_url || '/logo.svg'} alt={`${settings.business_name} logo`} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="brand-name">{settings.business_name}</div>
            <div className="brand-tag">{settings.tagline}</div>
          </div>
          <span className={`status-pill ${settings.is_open ? '' : 'closed'}`}>
            <span className="dot" />
            {settings.is_open ? 'Open' : 'Closed'}
          </span>
        </div>

        <div className="search-row">
          <label className="search-box">
            <Icon name="search" size={18} />
            <input
              type="search"
              placeholder="Search food or restaurants"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search food or restaurants"
            />
            {query ? (
              <button type="button" className="link-btn" onClick={() => setQuery('')} aria-label="Clear search">
                <Icon name="close" size={16} />
              </button>
            ) : null}
          </label>
        </div>
      </header>

      {!settings.is_open ? (
        <div className="page-tight" style={{ marginTop: 14 }}>
          <div className="notice warn">
            <Icon name="clock" size={16} />
            <span>{settings.business_name} is closed right now. You can browse the menu and order when we reopen.</span>
          </div>
        </div>
      ) : null}

      <main className="page">
        {searchResults ? (
          <section className="fade-in">
            <div className="section-head">
              <h2>Results for “{query.trim()}”</h2>
              <button type="button" className="link-btn" onClick={() => setQuery('')}>
                Clear
              </button>
            </div>
            {searchResults.restaurants.length ? (
              <div className="stack" style={{ marginBottom: 18 }}>
                {searchResults.restaurants.map((restaurant) => (
                  <button
                    key={`r-${restaurant.id}`}
                    type="button"
                    className="rest-card"
                    onClick={() => navigate(`/restaurant/${restaurant.id}`)}
                  >
                    <Thumb src={restaurant.image_url} alt={restaurant.name} name={restaurant.name} />
                    <div className="rest-info">
                      <h3>{restaurant.name}</h3>
                      <p className="desc">{restaurant.description}</p>
                      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                        <span className={`badge ${restaurant.is_open ? 'open' : 'closed'}`}>
                          {restaurant.is_open ? 'Open now' : 'Closed'}
                        </span>
                        <span className="badge">{restaurant.item_count} items</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : null}
            {searchResults.items.length ? (
              <div className="stack">
                {searchResults.items.map((item) => (
                  <article key={item.id} className="dish-row">
                    <Thumb src={item.image_url} alt={item.name} name={item.name} />
                    <div className="dish-body">
                      <h3>{item.name}</h3>
                      <p className="desc">{item.description}</p>
                      <div className="dish-actions">
                        <span className="price">{money(item.price)} OMR</span>
                        <button
                          type="button"
                          className="add-btn"
                          style={{ marginLeft: 'auto' }}
                          onClick={() => openRestaurantWithItem(item)}
                        >
                          Open menu
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : null}
            {!searchResults.items.length && !searchResults.restaurants.length ? (
              <div className="empty">
                <Icon name="search" size={30} strokeWidth={1.4} />
                <h3>Nothing matched “{query.trim()}”</h3>
                <p className="small">Try another dish name or restaurant.</p>
              </div>
            ) : null}
          </section>
        ) : (
          <>
            <section>
              <div className="section-head">
                <h2>What are you craving?</h2>
              </div>
              <div className="hscroll">
                <button
                  type="button"
                  className={`chip ${activeCategory === null ? 'active' : ''}`}
                  onClick={() => setActiveCategory(null)}
                >
                  <Icon name="star" size={15} />
                  All
                </button>
                {categories.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    className={`chip ${activeCategory === category.id ? 'active' : ''}`}
                    onClick={() => setActiveCategory(activeCategory === category.id ? null : category.id)}
                  >
                    <Icon name={category.icon || 'other'} size={15} />
                    {category.name}
                  </button>
                ))}
              </div>
            </section>

            {featured.length ? (
              <section className="section">
                <div className="section-head">
                  <h2>Featured food</h2>
                  <span className="tiny muted">{featured.length} picks</span>
                </div>
                <div className="hscroll">
                  {featured.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="feature-card"
                      onClick={() => openRestaurantWithItem(item)}
                    >
                      <Thumb src={item.image_url} alt={item.name} name={item.name} />
                      <div className="feature-body">
                        <h3>{item.name}</h3>
                        <p className="tiny muted" style={{ marginTop: 2 }}>{item.restaurant_name}</p>
                        <div className="price-row">
                          <span className="price">{money(item.price)} OMR</span>
                          {item.old_price ? <span className="price-strike">{money(item.old_price)}</span> : null}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            {offers.length ? (
              <section className="section">
                <div className="section-head">
                  <h2>Special offers</h2>
                  <span className="badge offer">Save today</span>
                </div>
                <div className="stack">
                  {offers.map((item) => (
                    <div key={item.id} className="offer-card">
                      <Thumb src={item.image_url} alt={item.name} name={item.name} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <h3 style={{ fontSize: '0.9rem' }}>{item.name}</h3>
                        <p className="tiny muted">{item.restaurant_name}</p>
                        <div className="price-row">
                          <span className="price">{money(item.price)} OMR</span>
                          <span className="price-strike">{money(item.old_price)}</span>
                          <span className="badge offer">-{item.discount_percent}%</span>
                        </div>
                      </div>
                      <button type="button" className="add-btn" onClick={() => quickAdd(item)}>
                        <Icon name="plus" size={14} /> Add
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="section">
              <div className="section-head">
                <h2>{activeCategory ? 'Restaurants' : 'All restaurants'}</h2>
                <span className="tiny muted">{visibleRestaurants.length} available</span>
              </div>

              {loading || settingsLoading ? (
                <div className="stack">
                  {[0, 1, 2].map((key) => (
                    <div key={key} className="skeleton" style={{ height: 104 }} />
                  ))}
                </div>
              ) : error ? (
                <div className="notice danger">
                  <Icon name="alert" size={16} />
                  <span>{error}</span>
                </div>
              ) : visibleRestaurants.length ? (
                <div className="stack">
                  {visibleRestaurants.map((restaurant) => (
                    <button
                      key={restaurant.id}
                      type="button"
                      className="rest-card"
                      onClick={() => navigate(`/restaurant/${restaurant.id}`)}
                    >
                      <Thumb src={restaurant.image_url} alt={restaurant.name} name={restaurant.name} />
                      <div className="rest-info">
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <h3>{restaurant.name}</h3>
                        </div>
                        <p className="desc">{restaurant.description}</p>
                        <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                          <span className={`badge ${restaurant.is_open ? 'open' : 'closed'}`}>
                            {restaurant.is_open ? 'Open now' : 'Closed'}
                          </span>
                          {restaurant.cuisine ? <span className="badge">{restaurant.cuisine}</span> : null}
                          <span className="badge">{restaurant.item_count} items</span>
                          {restaurant.min_price ? (
                            <span className="badge soft">from {money(restaurant.min_price)} OMR</span>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="empty">
                  <Icon name="store" size={30} strokeWidth={1.4} />
                  <h3>No restaurants in this category yet</h3>
                  <p className="small">Try another category.</p>
                </div>
              )}
            </section>
          </>
        )}

        <div className="footer-links">
          <div>
            Delivery fee {money(settings.delivery_fee)} OMR
            {settings.min_order ? ` · Minimum order ${money(settings.min_order)} OMR` : ''}
          </div>
          {settings.phone ? (
            <a href={`tel:${settings.phone.replace(/\s+/g, '')}`} className="link-btn">
              Call {settings.business_name}: {settings.phone}
            </a>
          ) : null}
          <Link to="/admin" className="link-btn" style={{ opacity: 0.75 }}>
            Business owner login
          </Link>
          <div className="tiny" style={{ opacity: 0.6, marginTop: 4 }}>
            {cart.count ? 'Your cart is saved on this device.' : 'All prices in Omani Rial (OMR).'}
          </div>
        </div>
      </main>

      <CartBar />
      <BottomNav />
    </div>
  );
}
