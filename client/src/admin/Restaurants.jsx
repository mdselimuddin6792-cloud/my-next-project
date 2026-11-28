import { useCallback, useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { Sheet, Spinner, Switch, useToast } from '../components/ui.jsx';
import AdminImage from './AdminImage.jsx';

const blank = { name: '', cuisine: '', description: '', image_url: '', is_open: true, is_active: true, sort_order: 0 };

export default function Restaurants() {
  const { push } = useToast();
  const [restaurants, setRestaurants] = useState(null);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.get('/api/admin/restaurants');
      setRestaurants(data.restaurants || []);
    } catch (error) {
      push(error.message || 'Could not load restaurants.', 'error');
      setRestaurants([]);
    }
  }, [push]);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setForm(blank);
    setEditing({});
  };

  const openEdit = (restaurant) => {
    setForm({
      name: restaurant.name || '',
      cuisine: restaurant.cuisine || '',
      description: restaurant.description || '',
      image_url: restaurant.image_url || '',
      is_open: !!restaurant.is_open,
      is_active: !!restaurant.is_active,
      sort_order: restaurant.sort_order ?? 0,
    });
    setEditing(restaurant);
  };

  const set = (key) => (value) => setForm((prev) => ({ ...prev, [key]: value }));

  const save = async (event) => {
    event.preventDefault();
    if (!form.name.trim()) {
      push('Restaurant name is required.', 'error');
      return;
    }
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      cuisine: form.cuisine.trim(),
      description: form.description.trim(),
      image_url: form.image_url.trim(),
      is_open: !!form.is_open,
      is_active: !!form.is_active,
      sort_order: Number(form.sort_order) || 0,
    };
    try {
      if (editing?.id) await api.patch(`/api/admin/restaurants/${editing.id}`, payload);
      else await api.post('/api/admin/restaurants', payload);
      push(editing?.id ? 'Restaurant updated.' : 'Restaurant added.', 'success');
      setEditing(null);
      await load();
    } catch (error) {
      push(error.message || 'Could not save the restaurant.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleOpen = async (restaurant) => {
    try {
      await api.patch(`/api/admin/restaurants/${restaurant.id}`, { is_open: !restaurant.is_open });
      setRestaurants((prev) =>
        (prev || []).map((row) => (row.id === restaurant.id ? { ...row, is_open: !row.is_open } : row)),
      );
      push(`${restaurant.name} is now ${restaurant.is_open ? 'closed' : 'open'}.`, 'success');
    } catch (error) {
      push(error.message || 'Could not change the status.', 'error');
    }
  };

  const remove = async (restaurant) => {
    if (!window.confirm(`Delete "${restaurant.name}" and all of its food items? This cannot be undone.`)) return;
    try {
      await api.delete(`/api/admin/restaurants/${restaurant.id}`);
      setRestaurants((prev) => (prev || []).filter((row) => row.id !== restaurant.id));
      push('Restaurant deleted.', 'success');
    } catch (error) {
      push(error.message || 'Could not delete the restaurant.', 'error');
    }
  };

  return (
    <div className="admin-grid">
      <div className="admin-page-head">
        <div>
          <h1>Restaurants</h1>
          <p className="small muted">Everything here appears in the customer app immediately.</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={openNew}>
          <Icon name="plus" size={14} /> Add
        </button>
      </div>

      {restaurants === null ? (
        <Spinner label="Loading restaurants" />
      ) : restaurants.length === 0 ? (
        <div className="empty">
          <Icon name="store" size={32} strokeWidth={1.4} />
          <h3>No restaurants yet</h3>
          <p className="small">Add your first restaurant to start taking orders.</p>
        </div>
      ) : (
        <div className="panel">
          {restaurants.map((restaurant) => (
            <div className="list-row" key={restaurant.id}>
              <div className="thumb-sm">
                {restaurant.image_url ? <img src={restaurant.image_url} alt="" /> : <Icon name="store" size={16} />}
              </div>
              <div className="grow">
                <div className="name">{restaurant.name}</div>
                <div className="tiny muted">
                  {restaurant.cuisine || 'Restaurant'} · {restaurant.food_count ?? 0} items
                  {restaurant.is_active ? '' : ' · hidden'}
                </div>
                <div style={{ marginTop: 6 }}>
                  <Switch
                    checked={!!restaurant.is_open}
                    onChange={() => toggleOpen(restaurant)}
                    label={restaurant.is_open ? 'Open' : 'Closed'}
                  />
                </div>
              </div>
              <div className="row-actions">
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => openEdit(restaurant)}>
                  <Icon name="edit" size={14} />
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => remove(restaurant)}>
                  <Icon name="trash" size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing ? (
        <Sheet
          title={editing.id ? 'Edit restaurant' : 'New restaurant'}
          onClose={() => setEditing(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="submit" form="restaurant-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </>
          }
        >
          <form id="restaurant-form" className="form-grid" onSubmit={save}>
            <div className="field">
              <label htmlFor="r-name">Name</label>
              <input
                id="r-name"
                className="input"
                value={form.name}
                onChange={(event) => set('name')(event.target.value)}
                placeholder="Shawarma House"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="r-cuisine">Cuisine / short label</label>
              <input
                id="r-cuisine"
                className="input"
                value={form.cuisine}
                onChange={(event) => set('cuisine')(event.target.value)}
                placeholder="Lebanese · Grills"
              />
            </div>
            <div className="field">
              <label htmlFor="r-description">Description</label>
              <textarea
                id="r-description"
                className="textarea"
                rows={3}
                value={form.description}
                onChange={(event) => set('description')(event.target.value)}
                placeholder="What makes this kitchen special?"
              />
            </div>
            <AdminImage value={form.image_url} onChange={set('image_url')} label="Restaurant image" />
            <Switch checked={form.is_open} onChange={set('is_open')} label="Accepting orders (open)" />
            <Switch checked={form.is_active} onChange={set('is_active')} label="Visible in the customer app" />
            <div className="field">
              <label htmlFor="r-sort">Sort order</label>
              <input
                id="r-sort"
                className="input"
                type="number"
                inputMode="numeric"
                value={form.sort_order}
                onChange={(event) => set('sort_order')(event.target.value)}
              />
              <span className="hint">Lower numbers appear first.</span>
            </div>
          </form>
        </Sheet>
      ) : null}
    </div>
  );
}
