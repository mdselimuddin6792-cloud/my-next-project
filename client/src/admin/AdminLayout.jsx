import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { useSettings } from '../settings.jsx';
import { useAdminAuth } from './auth.jsx';

const tabs = [
  { to: '/admin', label: 'Dashboard', end: true },
  { to: '/admin/orders', label: 'Orders', badge: 'new' },
  { to: '/admin/restaurants', label: 'Restaurants' },
  { to: '/admin/food', label: 'Food' },
  { to: '/admin/categories', label: 'Categories' },
  { to: '/admin/customers', label: 'Customers' },
  { to: '/admin/settings', label: 'Settings' },
];

export default function AdminLayout() {
  const { admin, logout } = useAdminAuth();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const [newOrders, setNewOrders] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const data = await api.get('/api/admin/stats');
        if (alive) setNewOrders(data.status_counts?.NEW || 0);
      } catch {
        /* keep the last known count */
      }
    };
    load();
    const timer = window.setInterval(load, 20000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, []);

  const signOut = async () => {
    await logout();
    navigate('/admin/login', { replace: true });
  };

  return (
    <div className="admin">
      <header className="admin-top">
        <div className="admin-top-row">
          <span className="brand-mark">
            <img src={settings.logo_url || '/logo.svg'} alt="" />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="brand-name">{settings.business_name || 'MY FOOD'}</div>
            <div className="brand-tag">Admin · {admin?.username || 'owner'}</div>
          </div>
          <Link to="/" className="admin-icon-btn" title="Open customer app" aria-label="Open customer app">
            <Icon name="eye" size={17} />
          </Link>
          <button type="button" className="admin-icon-btn" onClick={signOut} title="Sign out" aria-label="Sign out">
            <Icon name="logout" size={17} />
          </button>
        </div>
        <nav className="admin-tabs" aria-label="Admin sections">
          {tabs.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.end}
              className={({ isActive }) => `admin-tab${isActive ? ' active' : ''}`}
            >
              {tab.label}
              {tab.badge === 'new' && newOrders > 0 ? <span className="admin-tab-count">{newOrders}</span> : null}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="admin-body">
        <Outlet />
      </main>
    </div>
  );
}
