import { useLocation, useNavigate } from 'react-router-dom';
import Icon from './Icon.jsx';
import { useCart } from '../cart.jsx';

const tabs = [
  { key: 'home', label: 'Home', icon: 'home', to: '/' },
  { key: 'orders', label: 'My orders', icon: 'receipt', to: '/orders' },
  { key: 'cart', label: 'Cart', icon: 'cart', to: '/cart' },
];

export default function BottomNav() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { count } = useCart();

  const active = pathname.startsWith('/orders') || pathname.startsWith('/order/')
    ? 'orders'
    : pathname.startsWith('/cart')
      ? 'cart'
      : 'home';

  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          className={`nav-item ${active === tab.key ? 'active' : ''}`}
          onClick={() => navigate(tab.to)}
          aria-current={active === tab.key ? 'page' : undefined}
        >
          <Icon name={tab.icon} size={21} strokeWidth={active === tab.key ? 2.2 : 1.7} />
          <span>{tab.label}</span>
          {tab.key === 'cart' && count > 0 ? <span className="badge-count">{count > 99 ? '99+' : count}</span> : null}
        </button>
      ))}
    </nav>
  );
}
