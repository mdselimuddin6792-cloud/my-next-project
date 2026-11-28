import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import Icon from './Icon.jsx';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const counter = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback(
    (message, type = 'info') => {
      counter.current += 1;
      const id = counter.current;
      setToasts((prev) => [...prev, { id, message, type }]);
      window.setTimeout(() => dismiss(id), type === 'error' ? 6000 : 3200);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ push, dismiss }), [push, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast ${toast.type}`} onClick={() => dismiss(toast.id)}>
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside ToastProvider');
  return context;
}

export function StatusBadge({ status, label }) {
  return (
    <span className={`status-badge ${status}`}>
      <Icon name={status === 'CANCELLED' ? 'close' : status === 'NEW' ? 'receipt' : 'check'} size={11} strokeWidth={2.6} />
      {label || status.replace(/_/g, ' ')}
    </span>
  );
}

export function Spinner({ label = 'Loading' }) {
  return (
    <div className="empty" aria-busy="true">
      <Icon name="refresh" size={22} />
      <div className="small">{label}…</div>
    </div>
  );
}

export function EmptyState({ icon = 'bowl', title, hint, action }) {
  return (
    <div className="empty">
      <Icon name={icon} size={34} strokeWidth={1.4} />
      <h3>{title}</h3>
      {hint ? <p className="small" style={{ marginTop: 4 }}>{hint}</p> : null}
      {action}
    </div>
  );
}

export function Sheet({ title, onClose, children, footer }) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>
        {children}
        {footer ? <div className="sheet-actions">{footer}</div> : null}
      </div>
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled = false }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={!!checked} onChange={(event) => onChange(event.target.checked)} disabled={disabled} />
      <span className="track" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}
