import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { money, timeAgo, useSettings } from '../settings.jsx';
import { useToast } from '../components/ui.jsx';
import { useAdminAuth } from './auth.jsx';
import { resetAlarmWindow, startAlarm, stopAlarm, unlockAudio } from './orderAlarm.js';
import { registerServiceWorker } from '../push.js';

const tabs = [
  { to: '/admin', label: 'Dashboard', end: true },
  { to: '/admin/orders', label: 'Orders', badge: 'new' },
  { to: '/admin/restaurants', label: 'Restaurants' },
  { to: '/admin/food', label: 'Food' },
  { to: '/admin/categories', label: 'Categories' },
  { to: '/admin/customers', label: 'Customers' },
  { to: '/admin/settings', label: 'Settings' },
];

const SOUND_KEY = 'myfood.admin.sound';

const readSound = () => {
  try {
    return window.localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
};

const parseEvent = (raw) => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

export default function AdminLayout() {
  const { admin, logout } = useAdminAuth();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const { push } = useToast();

  // Orders that arrived and have not been opened yet. Drives both the banner
  // and the repeating alarm.
  const [pending, setPending] = useState([]);
  const [soundOn, setSoundOn] = useState(readSound);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [live, setLive] = useState(false);

  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;

  // Admin-chosen alarm pattern, volume and maximum ring duration.
  const alarmOptions = {
    sound: settings.alarm_sound || 'alarm',
    volume: settings.alarm_volume ?? 0.85,
    maxSeconds: settings.alarm_max_seconds ?? 300,
  };
  const alarmOptionsRef = useRef(alarmOptions);
  alarmOptionsRef.current = alarmOptions;

  const loadPending = useCallback(async () => {
    try {
      const data = await api.get('/api/admin/orders?status=NEW&unacknowledged=1');
      setPending(data.orders || []);
    } catch {
      /* keep whatever the banner already shows */
    }
  }, []);

  useEffect(() => {
    loadPending();
  }, [loadPending]);

  // Register the alert worker on every admin visit so background notifications
  // keep working even if the admin never opens the settings page.
  useEffect(() => {
    registerServiceWorker();
    const onMessage = (event) => {
      if (event.data?.type === 'myfood:open-order' && event.data.url) navigate(event.data.url);
    };
    navigator.serviceWorker?.addEventListener?.('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener?.('message', onMessage);
  }, [navigate]);

  // Real-time feed: the admin panel hears about a new order the moment it is
  // saved, without polling or refreshing.
  useEffect(() => {
    let source = null;
    let stopped = false;

    const connect = () => {
      if (stopped) return;
      source = new EventSource('/api/admin/events');
      source.addEventListener('open', () => setLive(true));
      source.addEventListener('error', () => setLive(false));

      source.addEventListener('order.created', (event) => {
        const order = parseEvent(event.data)?.order;
        if (!order || order.acknowledged) return;
        // A brand-new order always gets a fresh alarm window, even if the
        // previous order rang until the maximum duration.
        resetAlarmWindow();
        setPending((prev) => (prev.some((row) => row.id === order.id) ? prev : [order, ...prev]));
        push(`New order ${order.order_number} · ${money(order.total)} OMR`, 'info');
      });

      source.addEventListener('order.updated', (event) => {
        const order = parseEvent(event.data)?.order;
        if (!order) return;
        setPending((prev) =>
          order.acknowledged || order.status !== 'NEW' ? prev.filter((row) => row.id !== order.id) : prev,
        );
      });

      source.addEventListener('order.acknowledged', (event) => {
        const id = parseEvent(event.data)?.id;
        setPending((prev) => prev.filter((row) => row.id !== id));
      });
    };

    connect();
    // Safety net for sleeping phones / proxies that drop the stream.
    const poll = window.setInterval(() => {
      if (!source || source.readyState === EventSource.CLOSED || !live) loadPending();
    }, 20000);

    return () => {
      stopped = true;
      window.clearInterval(poll);
      source?.close();
    };
  }, [loadPending, push, live]);

  // Alarm follows the unacknowledged list: rings while orders are waiting,
  // stops as soon as the admin opens them.
  useEffect(() => {
    if (!pending.length || !soundOn) {
      stopAlarm();
      return;
    }
    setAudioBlocked(!startAlarm(alarmOptionsRef.current));
  }, [pending.length, soundOn, alarmOptions.sound, alarmOptions.volume, alarmOptions.maxSeconds]);

  // Browsers need one gesture before audio may play; the admin signs in with one.
  useEffect(() => {
    const unlock = () => {
      unlockAudio();
      if (pendingRef.current.length && soundRef.current) setAudioBlocked(!startAlarm(alarmOptionsRef.current));
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      stopAlarm();
    };
  }, []);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    try {
      window.localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
    } catch {
      /* ignore storage errors */
    }
    if (!next) {
      stopAlarm();
      setAudioBlocked(false);
      return;
    }
    unlockAudio();
    if (pendingRef.current.length) setAudioBlocked(!startAlarm(alarmOptionsRef.current));
  };

  const signOut = async () => {
    stopAlarm();
    await logout();
    navigate('/admin/login', { replace: true });
  };

  const openNewest = () => {
    const newest = pending[0];
    navigate(newest ? `/admin/orders?status=NEW&open=${newest.id}` : '/admin/orders?status=NEW');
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
            <div className="brand-tag">
              Admin · {admin?.username || 'owner'}
              {live ? ' · live' : ''}
            </div>
          </div>
          <button
            type="button"
            className={`admin-icon-btn${soundOn ? '' : ' off'}`}
            onClick={toggleSound}
            title={soundOn ? 'Mute new order alarm' : 'Unmute new order alarm'}
            aria-label={soundOn ? 'Mute new order alarm' : 'Unmute new order alarm'}
            aria-pressed={soundOn}
          >
            <Icon name={soundOn ? 'bell' : 'bell-off'} size={17} />
          </button>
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
              {tab.badge === 'new' && pending.length > 0 ? <span className="admin-tab-count">{pending.length}</span> : null}
            </NavLink>
          ))}
        </nav>
      </header>

      {pending.length ? (
        <div className="admin-alert" role="alert" aria-live="assertive">
          <span className="admin-alert-icon">
            <Icon name="bell" size={18} />
          </span>
          <div className="admin-alert-body">
            <strong>
              {pending.length} new order{pending.length === 1 ? '' : 's'}
            </strong>
            <span className="tiny">
              {pending
                .slice(0, 2)
                .map((order) => `${order.order_number} · ${money(order.total)} OMR · ${timeAgo(order.created_at)}`)
                .join('   ')}
            </span>
          </div>
          <button type="button" className="btn btn-sm" onClick={openNewest}>
            Open
          </button>
        </div>
      ) : null}

      {pending.length && audioBlocked ? (
        <div className="admin-audio-hint">
          <Icon name="alert" size={15} />
          <span style={{ flex: 1 }}>Your browser blocked the alarm sound until you interact with the page.</span>
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              unlockAudio();
              setAudioBlocked(!startAlarm(alarmOptionsRef.current));
            }}
          >
            Enable sound
          </button>
        </div>
      ) : null}

      <main className="admin-body">
        <Outlet />
      </main>
    </div>
  );
}
