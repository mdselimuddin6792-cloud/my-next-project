import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import BottomNav from '../components/BottomNav.jsx';
import { useToast } from '../components/ui.jsx';

export default function Orders() {
  const navigate = useNavigate();
  const { push } = useToast();
  const [orderNumber, setOrderNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');

  const submit = (event) => {
    event.preventDefault();
    const number = orderNumber.trim().toUpperCase();
    if (!number) {
      setError('Enter your order number, e.g. MF-1042.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 8) {
      setError('Enter the phone number used for the order.');
      return;
    }
    const clean = phone.trim();
    try {
      window.localStorage.setItem(`myfood.order.${number}`, JSON.stringify({ phone: clean }));
    } catch {
      /* ignore */
    }
    setError('');
    push('Looking up your order…', 'info');
    navigate(`/order/${encodeURIComponent(number)}?phone=${encodeURIComponent(clean)}`);
  };

  return (
    <div className="app">
      <div className="page">
        <div className="section-head" style={{ marginTop: 4 }}>
          <h1 style={{ fontSize: '1.25rem' }}>My orders</h1>
        </div>
        <div className="card">
          <p className="small">Track an order by entering the order number and the phone number you ordered with.</p>
          <form onSubmit={submit} style={{ marginTop: 14 }}>
            <div className="field">
              <label htmlFor="lookup-number">Order number</label>
              <input
                id="lookup-number"
                value={orderNumber}
                onChange={(event) => setOrderNumber(event.target.value)}
                placeholder="MF-1042"
                autoCapitalize="characters"
              />
            </div>
            <div className="field">
              <label htmlFor="lookup-phone">Phone number</label>
              <input
                id="lookup-phone"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="9123 4567"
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
            <button type="submit" className="btn btn-primary btn-block">Track order</button>
          </form>
        </div>

        <div className="empty" style={{ marginTop: 8 }}>
          <Icon name="receipt" size={30} strokeWidth={1.4} />
          <h3>No account needed</h3>
          <p className="small">Order as a guest. Keep your order number to check the status any time.</p>
          <Link to="/" className="btn btn-ghost" style={{ marginTop: 14 }}>Browse restaurants</Link>
        </div>
      </div>
      <BottomNav />
    </div>
  );
}
