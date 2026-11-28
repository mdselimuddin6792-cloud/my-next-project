import { useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { useSettings } from '../settings.jsx';
import { Spinner, Switch, useToast } from '../components/ui.jsx';
import AdminImage from './AdminImage.jsx';

const toInput = (value) => (value === null || value === undefined || value === '' ? '' : Number(value).toFixed(3));

export default function Settings() {
  const { settings, refresh } = useSettings();
  const { push } = useToast();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [password, setPassword] = useState({ current: '', next: '', confirm: '' });
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (!settings || form) return;
    setForm({
      business_name: settings.business_name || '',
      tagline: settings.tagline || '',
      logo_url: settings.logo_url || '',
      phone: settings.phone || '',
      whatsapp: settings.whatsapp || '',
      address: settings.address || '',
      delivery_fee: toInput(settings.delivery_fee),
      min_order: toInput(settings.min_order),
      is_open: !!settings.is_open,
      primary_color: settings.primary_color || '#0f8b6c',
      accent_color: settings.accent_color || '#ff8a4c',
    });
  }, [settings, form]);

  const set = (key) => (value) => setForm((prev) => ({ ...prev, [key]: value }));

  const save = async (event) => {
    event.preventDefault();
    if (!form.business_name.trim()) return push('Business name is required.', 'error');
    setSaving(true);
    try {
      await api.patch('/api/admin/settings', {
        business_name: form.business_name.trim(),
        tagline: form.tagline.trim(),
        logo_url: form.logo_url.trim(),
        phone: form.phone.trim(),
        whatsapp: form.whatsapp.trim(),
        address: form.address.trim(),
        delivery_fee: form.delivery_fee === '' ? '0' : form.delivery_fee,
        min_order: form.min_order === '' ? '0' : form.min_order,
        is_open: !!form.is_open,
        primary_color: form.primary_color,
        accent_color: form.accent_color,
      });
      await refresh();
      push('Business settings saved.', 'success');
    } catch (error) {
      push(error.message || 'Could not save the settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (event) => {
    event.preventDefault();
    if (password.next.length < 8) return push('New password must be at least 8 characters.', 'error');
    if (password.next !== password.confirm) return push('The new passwords do not match.', 'error');
    setSavingPassword(true);
    try {
      await api.post('/api/admin/password', { current_password: password.current, new_password: password.next });
      setPassword({ current: '', next: '', confirm: '' });
      push('Password changed. Other devices were signed out.', 'success');
    } catch (error) {
      push(error.message || 'Could not change the password.', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  if (!form) return <Spinner label="Loading settings" />;

  return (
    <div className="admin-grid">
      <div className="admin-page-head">
        <div>
          <h1>Business settings</h1>
          <p className="small muted">These values power the customer app branding and pricing.</p>
        </div>
      </div>

      <form className="panel" onSubmit={save}>
        <div className="panel-head">
          <h2>Brand</h2>
        </div>
        <div className="panel-body form-grid">
          <div className="field">
            <label htmlFor="s-name">Business name</label>
            <input
              id="s-name"
              className="input"
              value={form.business_name}
              onChange={(event) => set('business_name')(event.target.value)}
              maxLength={60}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="s-tagline">Tagline</label>
            <input
              id="s-tagline"
              className="input"
              value={form.tagline}
              onChange={(event) => set('tagline')(event.target.value)}
              maxLength={120}
              placeholder="Fresh food, delivered across Oman"
            />
          </div>
          <AdminImage value={form.logo_url} onChange={set('logo_url')} label="Logo" aspect="square" />
          <div className="field-row">
            <div className="field">
              <label htmlFor="s-primary">Brand color</label>
              <div className="color-row">
                <input
                  id="s-primary"
                  type="color"
                  className="color-input"
                  value={form.primary_color}
                  onChange={(event) => set('primary_color')(event.target.value)}
                />
                <input
                  className="input mono-num"
                  value={form.primary_color}
                  onChange={(event) => set('primary_color')(event.target.value)}
                  pattern="^#[0-9a-fA-F]{6}$"
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="s-accent">Accent color</label>
              <div className="color-row">
                <input
                  id="s-accent"
                  type="color"
                  className="color-input"
                  value={form.accent_color}
                  onChange={(event) => set('accent_color')(event.target.value)}
                />
                <input
                  className="input mono-num"
                  value={form.accent_color}
                  onChange={(event) => set('accent_color')(event.target.value)}
                  pattern="^#[0-9a-fA-F]{6}$"
                />
              </div>
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="s-phone">Business phone</label>
              <input
                id="s-phone"
                className="input mono-num"
                value={form.phone}
                onChange={(event) => set('phone')(event.target.value)}
                placeholder="+968 9000 0000"
              />
            </div>
            <div className="field">
              <label htmlFor="s-whatsapp">WhatsApp number</label>
              <input
                id="s-whatsapp"
                className="input mono-num"
                value={form.whatsapp}
                onChange={(event) => set('whatsapp')(event.target.value)}
                placeholder="+968 9000 0000"
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="s-address">Business address</label>
            <input
              id="s-address"
              className="input"
              value={form.address}
              onChange={(event) => set('address')(event.target.value)}
              maxLength={200}
              placeholder="Al Khuwair, Muscat"
            />
          </div>
        </div>
      </form>

      <form className="panel" onSubmit={save}>
        <div className="panel-head">
          <h2>Delivery &amp; pricing</h2>
          <span className="status-pill">Currency: OMR</span>
        </div>
        <div className="panel-body form-grid">
          <div className="field-row">
            <div className="field">
              <label htmlFor="s-fee">Delivery fee (OMR)</label>
              <input
                id="s-fee"
                className="input mono-num"
                type="number"
                step="0.001"
                min="0"
                inputMode="decimal"
                value={form.delivery_fee}
                onChange={(event) => set('delivery_fee')(event.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="s-min">Minimum order (OMR)</label>
              <input
                id="s-min"
                className="input mono-num"
                type="number"
                step="0.001"
                min="0"
                inputMode="decimal"
                value={form.min_order}
                onChange={(event) => set('min_order')(event.target.value)}
              />
              <span className="hint">Set 0.000 for no minimum.</span>
            </div>
          </div>
          <Switch checked={form.is_open} onChange={set('is_open')} label="Business is open for orders" />
          <div>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Icon name="check" size={15} /> {saving ? 'Saving…' : 'Save settings'}
            </button>
          </div>
        </div>
      </form>

      <form className="panel" onSubmit={changePassword}>
        <div className="panel-head">
          <h2>Admin password</h2>
        </div>
        <div className="panel-body form-grid">
          <div className="field">
            <label htmlFor="p-current">Current password</label>
            <input
              id="p-current"
              className="input"
              type="password"
              autoComplete="current-password"
              value={password.current}
              onChange={(event) => setPassword((prev) => ({ ...prev, current: event.target.value }))}
              required
            />
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="p-next">New password</label>
              <input
                id="p-next"
                className="input"
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={password.next}
                onChange={(event) => setPassword((prev) => ({ ...prev, next: event.target.value }))}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="p-confirm">Confirm new password</label>
              <input
                id="p-confirm"
                className="input"
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={password.confirm}
                onChange={(event) => setPassword((prev) => ({ ...prev, confirm: event.target.value }))}
                required
              />
            </div>
          </div>
          <div className="field">
            <button type="submit" className="btn btn-outline" disabled={savingPassword}>
              <Icon name="logout" size={15} /> {savingPassword ? 'Updating…' : 'Change password'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
