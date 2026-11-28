import { useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { ALARM_SOUND_OPTIONS, THEME_PRESETS, useSettings } from '../settings.jsx';
import { Spinner, Switch, useToast } from '../components/ui.jsx';
import AdminImage from './AdminImage.jsx';
import { previewSound, unlockAudio } from './orderAlarm.js';
import {
  currentSubscription,
  disablePush,
  enablePush,
  notificationPermission,
  pushSupported,
  sendTestPush,
} from '../push.js';

const toInput = (value) => (value === null || value === undefined || value === '' ? '' : Number(value).toFixed(3));

const COLOR_FIELDS = [
  { key: 'primary_color', label: 'Primary color' },
  { key: 'secondary_color', label: 'Secondary color' },
  { key: 'background_color', label: 'Background color' },
  { key: 'button_color', label: 'Button color' },
  { key: 'text_color', label: 'Text color' },
  { key: 'accent_color', label: 'Accent color' },
];

export default function Settings() {
  const { settings, refresh } = useSettings();
  const { push } = useToast();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [password, setPassword] = useState({ current: '', next: '', confirm: '' });
  const [savingPassword, setSavingPassword] = useState(false);
  const [pushState, setPushState] = useState({ loading: true, status: null, registered: false, permission: 'default' });
  const [pushBusy, setPushBusy] = useState(false);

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
      primary_color: settings.primary_color || '#FF6A13',
      accent_color: settings.accent_color || '#FF9F1C',
      secondary_color: settings.secondary_color || '#FFB703',
      background_color: settings.background_color || '#FFF8F3',
      button_color: settings.button_color || settings.primary_color || '#FF6A13',
      text_color: settings.text_color || '#241A12',
      theme_preset: settings.theme_preset || 'orange',
      alarm_sound: settings.alarm_sound || 'alarm',
      alarm_volume: Math.round((settings.alarm_volume ?? 0.85) * 100),
      alarm_max_seconds: settings.alarm_max_seconds ?? 300,
    });
  }, [settings, form]);

  const loadPush = async () => {
    const permission = notificationPermission();
    try {
      const data = await api.get('/api/admin/push/status');
      const subscription = await currentSubscription();
      setPushState({ loading: false, status: data.push, registered: !!subscription, permission });
    } catch {
      setPushState({ loading: false, status: null, registered: false, permission });
    }
  };

  useEffect(() => {
    loadPush();
  }, []);

  const set = (key) => (value) => setForm((prev) => ({ ...prev, [key]: value }));

  const applyPreset = (preset) => {
    setForm((prev) => ({ ...prev, theme_preset: preset.id, ...preset.colors }));
  };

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
        secondary_color: form.secondary_color,
        background_color: form.background_color,
        button_color: form.button_color,
        text_color: form.text_color,
        theme_preset: form.theme_preset,
        alarm_sound: form.alarm_sound,
        alarm_volume: Number(form.alarm_volume) / 100,
        alarm_max_seconds: Number(form.alarm_max_seconds),
      });
      await refresh();
      push('Settings saved. The customer app updated instantly.', 'success');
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

  const enable = async () => {
    unlockAudio();
    setPushBusy(true);
    try {
      const status = await enablePush();
      setPushState({ loading: false, status, registered: true, permission: notificationPermission() });
      push('This device will now alert you even when the dashboard is closed.', 'success');
    } catch (error) {
      push(error.message || 'Could not register this device.', 'error');
      loadPush();
    } finally {
      setPushBusy(false);
    }
  };

  const disable = async () => {
    setPushBusy(true);
    try {
      const status = await disablePush();
      setPushState({ loading: false, status, registered: false, permission: notificationPermission() });
      push('Background alerts stopped for this device.', 'success');
    } catch (error) {
      push(error.message || 'Could not stop alerts.', 'error');
    } finally {
      setPushBusy(false);
    }
  };

  const test = async () => {
    unlockAudio();
    setPushBusy(true);
    try {
      const result = await sendTestPush();
      if (result.sent > 0) push(`Test alert sent to ${result.sent} device${result.sent === 1 ? '' : 's'}.`, 'success');
      else push(result.message || 'No device is registered yet.', 'error');
      loadPush();
    } catch (error) {
      push(error.message || 'The test alert could not be sent.', 'error');
    } finally {
      setPushBusy(false);
    }
  };

  if (!form) return <Spinner label="Loading settings" />;

  const pushStatus = pushState.status;
  const unsupported = !pushSupported();

  return (
    <div className="admin-grid">
      <div className="admin-page-head">
        <div>
          <h1>Business settings</h1>
          <p className="small muted">These values power the customer app branding, pricing and order alerts.</p>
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

      <div className="panel">
        <div className="panel-head">
          <h2>Theme</h2>
          <span className="status-pill">Admin only</span>
        </div>
        <div className="panel-body form-grid">
          <p className="small muted" style={{ margin: 0 }}>
            Pick a ready-made palette or fine-tune every colour. Changes apply to the customer app and this panel after saving.
          </p>
          <div className="theme-presets" role="group" aria-label="Theme presets">
            {THEME_PRESETS.map((preset) => (
              <button
                type="button"
                key={preset.id}
                className={`theme-preset ${form.theme_preset === preset.id ? 'is-active' : ''}`}
                onClick={() => applyPreset(preset)}
                aria-pressed={form.theme_preset === preset.id}
              >
                <span className="theme-dot" style={{ background: preset.swatch }} />
                {preset.label}
              </button>
            ))}
          </div>
          <div className="field-row wrap">
            {COLOR_FIELDS.map((field) => (
              <div className="field" key={field.key}>
                <label htmlFor={`c-${field.key}`}>{field.label}</label>
                <div className="color-row">
                  <input
                    id={`c-${field.key}`}
                    type="color"
                    className="color-input"
                    value={form[field.key]}
                    onChange={(event) => set(field.key)(event.target.value)}
                  />
                  <input
                    className="input mono-num"
                    value={form[field.key]}
                    onChange={(event) => set(field.key)(event.target.value)}
                    pattern="^#[0-9a-fA-F]{6}$"
                    aria-label={`${field.label} hex value`}
                  />
                </div>
              </div>
            ))}
          </div>
          <div
            className="theme-preview"
            style={{
              background: form.background_color,
              color: form.text_color,
              borderColor: form.primary_color,
            }}
          >
            <strong style={{ color: form.primary_color }}>{form.business_name || 'MY FOOD'}</strong>
            <span style={{ color: form.text_color }}>Preview of your storefront</span>
            <span className="theme-preview-btn" style={{ background: form.button_color }}>
              Order now
            </span>
          </div>
        </div>
      </div>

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

      <div className="panel">
        <div className="panel-head">
          <h2>Order alerts</h2>
          <span className="status-pill">{form.alarm_sound}</span>
        </div>
        <div className="panel-body form-grid">
          <div className="field">
            <label>Alert sound</label>
            <div className="sound-grid">
              {ALARM_SOUND_OPTIONS.map((sound) => (
                <button
                  type="button"
                  key={sound.id}
                  className={`sound-option ${form.alarm_sound === sound.id ? 'is-active' : ''}`}
                  onClick={() => {
                    set('alarm_sound')(sound.id);
                    previewSound(sound.id, Number(form.alarm_volume) / 100);
                  }}
                  aria-pressed={form.alarm_sound === sound.id}
                >
                  <Icon name="bell" size={15} />
                  <span>
                    <strong>{sound.label}</strong>
                    <small>{sound.hint}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label htmlFor="s-volume">Volume: {form.alarm_volume}%</label>
            <input
              id="s-volume"
              type="range"
              min="0"
              max="100"
              step="5"
              value={form.alarm_volume}
              onChange={(event) => set('alarm_volume')(event.target.value)}
              onMouseUp={() => previewSound(form.alarm_sound, Number(form.alarm_volume) / 100)}
              onTouchEnd={() => previewSound(form.alarm_sound, Number(form.alarm_volume) / 100)}
            />
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="s-max">Ring until acknowledged, max</label>
              <select
                id="s-max"
                className="input"
                value={form.alarm_max_seconds}
                onChange={(event) => set('alarm_max_seconds')(event.target.value)}
              >
                <option value={60}>1 minute</option>
                <option value={180}>3 minutes</option>
                <option value={300}>5 minutes</option>
                <option value={600}>10 minutes</option>
                <option value={900}>15 minutes</option>
              </select>
            </div>
            <div className="field">
              <label>&nbsp;</label>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => previewSound(form.alarm_sound, Number(form.alarm_volume) / 100)}
              >
                <Icon name="volume" size={15} /> Preview sound
              </button>
            </div>
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            The alarm repeats until you open the new order. It is capped at the duration above so a forgotten phone cannot ring all night.
          </p>
          <div>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Icon name="check" size={15} /> {saving ? 'Saving…' : 'Save settings'}
            </button>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h2>Background alerts on this device</h2>
          <span className={`status-pill ${pushState.registered ? 'ok' : ''}`}>
            {pushState.registered ? 'Registered' : 'Not registered'}
          </span>
        </div>
        <div className="panel-body form-grid">
          <p className="small muted" style={{ margin: 0 }}>
            Register this phone so new orders still alert you when the dashboard is closed or you are signed out. Alerts are stored on the
            device, not in your login session.
          </p>
          {unsupported && (
            <p className="notice notice-warn">
              This browser cannot receive background notifications. On Android use Chrome, then install the admin panel from the browser menu
              (&ldquo;Add to Home screen&rdquo;). iPhone requires adding the site to the Home Screen first.
            </p>
          )}
          {pushState.permission === 'denied' && (
            <p className="notice notice-warn">
              Notifications are blocked for this site. Allow them in your browser settings, then reload this page.
            </p>
          )}
          <div className="stat-row">
            <div className="stat">
              <span className="small muted">Devices registered</span>
              <strong>{pushStatus?.devices ?? 0}</strong>
            </div>
            <div className="stat">
              <span className="small muted">Push service</span>
              <strong>{pushStatus?.configured ? 'Ready' : 'Starting'}</strong>
            </div>
            <div className="stat">
              <span className="small muted">Last alert delivered</span>
              <strong>{pushStatus?.last_success_at ? new Date(pushStatus.last_success_at).toLocaleString() : 'None yet'}</strong>
            </div>
          </div>
          <div className="btn-row">
            {!pushState.registered ? (
              <button type="button" className="btn btn-primary" onClick={enable} disabled={pushBusy || unsupported}>
                <Icon name="bell" size={15} /> {pushBusy ? 'Registering…' : 'Enable background alerts'}
              </button>
            ) : (
              <button type="button" className="btn btn-outline" onClick={disable} disabled={pushBusy}>
                <Icon name="close" size={15} /> {pushBusy ? 'Updating…' : 'Stop alerts on this device'}
              </button>
            )}
            <button type="button" className="btn btn-outline" onClick={test} disabled={pushBusy || !pushStatus?.devices}>
              <Icon name="send" size={15} /> Send test notification
            </button>
          </div>
          {pushStatus?.last_error && <p className="small muted">Last delivery problem: {pushStatus.last_error}</p>}
        </div>
      </div>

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
