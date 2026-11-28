import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';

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
  primary_color: '#0f8b6c',
  accent_color: '#ff8a4c',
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
  root.style.setProperty('--brand', primary);
  root.style.setProperty('--brand-dark', adjust(primary, 0.76) || primary);
  root.style.setProperty('--brand-soft', adjust(primary, 1.86) || '#e6f5f0');
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-soft', adjust(accent, 1.82) || '#fff0e6');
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
