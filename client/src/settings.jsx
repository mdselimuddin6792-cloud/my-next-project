import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { useLiveEvents } from './live.js';

const SettingsContext = createContext(null);

export const defaultSettings = {
  business_name: 'MY FOOD',
  tagline: 'Fresh food, delivered across Oman',
  logo_url: '/logo.svg',
  phone: '',
  whatsapp: '',
  currency: 'OMR',
  delivery_fee: 0.5,
  min_order: 0,
  is_open: true,
  primary_color: '#FF6A13',
  accent_color: '#FF9F1C',
  secondary_color: '#FFB703',
  background_color: '#FFF8F3',
  button_color: '#FF6A13',
  text_color: '#241A12',
  theme_preset: 'orange',
  alarm_sound: 'alarm',
  alarm_volume: 0.85,
  alarm_max_seconds: 300,
  address: '',
};

function adjust(hex, amount) {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!match) return null;
  const value = parseInt(match[1], 16);
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  const r = clamp(((value >> 16) & 255) * amount);
  const g = clamp(((value >> 8) & 255) * amount);
  const b = clamp((value & 255) * amount);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

function applyTheme(settings) {
  const root = document.documentElement;
  const primary = settings.primary_color || defaultSettings.primary_color;
  const accent = settings.accent_color || defaultSettings.accent_color;
  const secondary = settings.secondary_color || defaultSettings.secondary_color;
  const background = settings.background_color || defaultSettings.background_color;
  const button = settings.button_color || primary;
  const text = settings.text_color || defaultSettings.text_color;

  root.style.setProperty('--brand', primary);
  root.style.setProperty('--brand-dark', adjust(primary, 0.76) || primary);
  root.style.setProperty('--brand-soft', adjust(primary, 1.86) || '#ffe9db');
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-soft', adjust(accent, 1.82) || '#fff0e6');
  root.style.setProperty('--secondary', secondary);
  root.style.setProperty('--secondary-soft', adjust(secondary, 1.8) || '#fff4d6');
  root.style.setProperty('--app-bg', background);
  root.style.setProperty('--surface-tint', adjust(background, 0.97) || background);
  root.style.setProperty('--button', button);
  root.style.setProperty('--button-dark', adjust(button, 0.82) || button);
  root.style.setProperty('--ink', text);
  root.style.setProperty('--ink-soft', adjust(text, 1.9) || text);
  root.style.setProperty('--is-dark', settings.theme_preset === 'dark' ? '1' : '0');
  root.dataset.theme = settings.theme_preset || 'orange';

  document.title = settings.business_name || 'MY FOOD';
  const icon = document.getElementById('app-favicon');
  if (icon) icon.setAttribute('href', settings.logo_url || '/logo.svg');
  const theme = document.querySelector('meta[name="theme-color"]');
  if (theme) theme.setAttribute('content', primary);
}

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(defaultSettings);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await api.get('/api/settings');
      if (!mounted.current) return;
      setSettings({ ...defaultSettings, ...(data.settings || {}) });
      setError('');
    } catch (err) {
      if (mounted.current) setError(err.message || 'Could not load business settings.');
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    applyTheme(settings);
  }, [settings]);

  // Branding, delivery fee and open/closed arrive live from the admin panel.
  useLiveEvents((event) => {
    if (event.type === 'catalog.updated' && event.payload?.kind === 'settings') refresh();
  });

  const value = useMemo(() => ({ settings, setSettings, refresh, loading, error }), [settings, refresh, loading, error]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used inside SettingsProvider');
  return context;
}

export function formatOmr(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '0.000 OMR';
  return `${numeric.toFixed(3)} OMR`;
}

export function money(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '0.000';
  return numeric.toFixed(3);
}

export function formatDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function timeAgo(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const seconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export const STATUS_META = {
  NEW: { label: 'New', icon: 'receipt' },
  ACCEPTED: { label: 'Accepted', icon: 'check' },
  PREPARING: { label: 'Preparing', icon: 'flame' },
  READY: { label: 'Ready', icon: 'bowl' },
  OUT_FOR_DELIVERY: { label: 'Out for delivery', icon: 'bike' },
  DELIVERED: { label: 'Delivered', icon: 'check' },
  CANCELLED: { label: 'Cancelled', icon: 'close' },
};

export const STATUS_SEQUENCE = ['NEW', 'ACCEPTED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED'];

/** One-click palettes offered in Admin → Settings → Theme. */
export const THEME_PRESETS = [
  {
    id: 'orange',
    label: 'Orange',
    swatch: '#FF6A13',
    colors: {
      primary_color: '#FF6A13',
      accent_color: '#FF9F1C',
      secondary_color: '#FFB703',
      background_color: '#FFF8F3',
      button_color: '#FF6A13',
      text_color: '#241A12',
    },
  },
  {
    id: 'red',
    label: 'Red',
    swatch: '#E23744',
    colors: {
      primary_color: '#E23744',
      accent_color: '#FF6B6B',
      secondary_color: '#FFB4A2',
      background_color: '#FFF6F5',
      button_color: '#E23744',
      text_color: '#2A1416',
    },
  },
  {
    id: 'green',
    label: 'Green',
    swatch: '#0F8B5F',
    colors: {
      primary_color: '#0F8B5F',
      accent_color: '#37B47E',
      secondary_color: '#F2B705',
      background_color: '#F4FBF7',
      button_color: '#0F8B5F',
      text_color: '#10251C',
    },
  },
  {
    id: 'blue',
    label: 'Blue',
    swatch: '#1B6EF3',
    colors: {
      primary_color: '#1B6EF3',
      accent_color: '#4C9AFF',
      secondary_color: '#FFB703',
      background_color: '#F4F8FF',
      button_color: '#1B6EF3',
      text_color: '#111A2E',
    },
  },
  {
    id: 'dark',
    label: 'Dark mode',
    swatch: '#12100E',
    colors: {
      primary_color: '#FF8A3D',
      accent_color: '#FFB703',
      secondary_color: '#FFD166',
      background_color: '#12100E',
      button_color: '#FF8A3D',
      text_color: '#F7F1EA',
    },
  },
];

export const PAYMENT_META = {
  CASH: { label: 'Cash on Delivery', short: 'Cash', icon: 'wallet' },
  CARD: { label: 'Card payment', short: 'Card', icon: 'card' },
};

export const ALARM_SOUND_OPTIONS = [
  { id: 'alarm', label: 'Alarm', hint: 'Classic loud three-tone' },
  { id: 'bell', label: 'Bell', hint: 'Deep double ring' },
  { id: 'chime', label: 'Chime', hint: 'Soft rising notes' },
  { id: 'siren', label: 'Siren', hint: 'Rising and falling wail' },
  { id: 'beep', label: 'Beep', hint: 'Fast short pips' },
];

/** Clipboard helper with a fallback for older Android browsers. */
export async function copyText(text) {
  const value = String(text ?? '');
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const area = document.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}
