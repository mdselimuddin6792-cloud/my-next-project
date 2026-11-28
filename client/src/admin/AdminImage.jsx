import { useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { useToast } from '../components/ui.jsx';

/**
 * Image picker that uploads straight to the admin API and stores the
 * returned URL. Works from an Android camera roll as well as a desktop.
 */
export default function AdminImage({ value, onChange, label = 'Image', hint, aspect = 'wide' }) {
  const { push } = useToast();
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  const pick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const data = await api.upload(file);
      onChange(data.url);
      push('Image uploaded.', 'success');
    } catch (error) {
      push(error.message || 'Upload failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="field">
      <label>{label}</label>
      <div className="image-picker">
        <div className={`image-preview ${aspect}`}>
          {value ? <img src={value} alt="" /> : <Icon name="image" size={26} />}
        </div>
        <div className="image-actions">
          <button type="button" className="btn btn-sm btn-outline" onClick={() => inputRef.current?.click()} disabled={busy}>
            <Icon name="image" size={14} />
            {busy ? 'Uploading…' : value ? 'Replace' : 'Upload'}
          </button>
          {value ? (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onChange('')} disabled={busy}>
              <Icon name="trash" size={14} /> Remove
            </button>
          ) : null}
        </div>
        <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={pick} />
      </div>
      <span className="hint">{hint || 'PNG, JPEG, WebP or GIF up to 4 MB.'}</span>
    </div>
  );
}
