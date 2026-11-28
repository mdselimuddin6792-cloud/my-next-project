import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { useSettings } from '../settings.jsx';
import { useAdminAuth } from './auth.jsx';

export default function Login() {
  const { admin, login } = useAdminAuth();
  const { settings } = useSettings();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (admin) return <Navigate to="/admin" replace />;

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(err.message || 'Sign in failed.');
      setBusy(false);
    }
  };

  return (
    <div className="centered-page">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand">
          <span className="brand-mark">
            <img src={settings.logo_url || '/logo.svg'} alt="" />
          </span>
          <div>
            <div className="brand-name">{settings.business_name || 'MY FOOD'}</div>
            <div className="brand-tag">Admin panel</div>
          </div>
        </div>

        {error ? (
          <div className="notice danger" role="alert">
            <Icon name="alert" size={15} /> {error}
          </div>
        ) : null}

        <div className="field">
          <label htmlFor="admin-username">Username</label>
          <input
            id="admin-username"
            className="input"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="admin-password">Password</label>
          <input
            id="admin-password"
            className="input"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
          />
        </div>

        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>

        <p className="small muted" style={{ marginTop: 14, textAlign: 'center' }}>
          Only the business owner can open this panel. Customers order from the{' '}
          <Link to="/" className="link-btn">
            customer app
          </Link>
          .
        </p>
      </form>
    </div>
  );
}
