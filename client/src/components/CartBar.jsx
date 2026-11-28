import { useNavigate } from 'react-router-dom';
import Icon from './Icon.jsx';
import { useCart } from '../cart.jsx';
import { useSettings, money } from '../settings.jsx';

export default function CartBar() {
  const navigate = useNavigate();
  const { count, subtotal, restaurant } = useCart();
  const { settings } = useSettings();

  if (!count) return null;

  return (
    <div className="cart-bar">
      <button type="button" className="cart-bar-inner" onClick={() => navigate('/cart')}>
        <span className="count-badge">{count}</span>
        <span style={{ flex: 1, textAlign: 'left' }}>
          <span style={{ display: 'block', fontWeight: 700, fontSize: '0.86rem' }}>View cart</span>
          <span style={{ display: 'block', fontSize: '0.72rem', opacity: 0.72 }}>
            {restaurant?.name ? restaurant.name : settings.business_name}
          </span>
        </span>
        <span style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{money(subtotal)} OMR</span>
        <Icon name="chevron-right" size={18} />
      </button>
    </div>
  );
}
