import { useCallback, useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { money } from '../settings.jsx';
import { Sheet, Spinner, Switch, useToast } from '../components/ui.jsx';
import AdminImage from './AdminImage.jsx';

const blank = {
  restaurant_id: '',
  category_id: '',
  name: '',
  description: '',
  price: '',
  old_price: '',
  image_url: '',
  is_available: true,
  is_featured: false,
  sort_order: 0,
};

const toInput = (value) => (value === null || value === undefined || value === '' ? '' : Number(value).toFixed(3));

export default function Food() {
  const { push } = useToast();
  const [items, setItems] = useState(null);
  const [restaurants, setRestaurants] = useState([]);
  const [categories, setCategories] = useState([]);
  const [restaurantFilter, setRestaurantFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [foodData, restaurantData, categoryData] = await Promise.all([
        api.get('/api/admin/food'),
        api.get('/api/admin/restaurants'),
        api.get('/api/admin/categories'),
      ]);
      setItems(foodData.items || []);
      setRestaurants(restaurantData.restaurants || []);
      setCategories(categoryData.categories || []);
    } catch (error) {
      push(error.message || 'Could not load food items.', 'error');
      setItems([]);
    }
  }, [push]);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (items || []).filter((item) => {
      if (restaurantFilter !== 'ALL' && String(item.restaurant_id) !== String(restaurantFilter)) return false;
      if (!term) return true;
      return `${item.name} ${item.restaurant_name || ''} ${item.category_name || ''}`.toLowerCase().includes(term);
    });
  }, [items, restaurantFilter, search]);

  const openNew = () => {
    setForm({
      ...blank,
      restaurant_id: restaurantFilter === 'ALL' ? restaurants[0]?.id || '' : restaurantFilter,
      category_id: categories[0]?.id || '',
    });
    setEditing({});
  };

  const openEdit = (item) => {
    setForm({
      restaurant_id: item.restaurant_id ?? '',
      category_id: item.category_id ?? '',
      name: item.name || '',
      description: item.description || '',
      price: toInput(item.price),
      old_price: toInput(item.old_price),
      image_url: item.image_url || '',
      is_available: !!item.is_available,
      is_featured: !!item.is_featured,
      sort_order: item.sort_order ?? 0,
    });
    setEditing(item);
  };

  const set = (key) => (value) => setForm((prev) => ({ ...prev, [key]: value }));

  const save = async (event) => {
    event.preventDefault();
    if (!form.name.trim()) return push('Food name is required.', 'error');
    if (!form.restaurant_id) return push('Choose a restaurant.', 'error');
    if (form.price === '' || Number(form.price) < 0) return push('Enter a valid price in OMR.', 'error');
    setSaving(true);
    const payload = {
      restaurant_id: Number(form.restaurant_id),
      category_id: form.category_id ? Number(form.category_id) : null,
      name: form.name.trim(),
      description: form.description.trim(),
      price: Number(form.price).toFixed(3),
      old_price: form.old_price === '' ? null : Number(form.old_price).toFixed(3),
      image_url: form.image_url.trim(),
      is_available: !!form.is_available,
      is_featured: !!form.is_featured,
      sort_order: Number(form.sort_order) || 0,
    };
    try {
      if (editing?.id) await api.patch(`/api/admin/food/${editing.id}`, payload);
      else await api.post('/api/admin/food', payload);
      push(editing?.id ? 'Food item updated.' : 'Food item added.', 'success');
      setEditing(null);
      await load();
    } catch (error) {
      push(error.message || 'Could not save the food item.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleAvailable = async (item) => {
    try {
      await api.patch(`/api/admin/food/${item.id}`, { is_available: !item.is_available });
      setItems((prev) => (prev || []).map((row) => (row.id === item.id ? { ...row, is_available: !row.is_available } : row)));
      push(`${item.name} is now ${item.is_available ? 'disabled' : 'available'}.`, 'success');
    } catch (error) {
      push(error.message || 'Could not change availability.', 'error');
    }
  };

  const remove = async (item) => {
    if (!window.confirm(`Delete "${item.name}" from the menu?`)) return;
    try {
      await api.delete(`/api/admin/food/${item.id}`);
      setItems((prev) => (prev || []).filter((row) => row.id !== item.id));
      push('Food item deleted.', 'success');
    } catch (error) {
      push(error.message || 'Could not delete the food item.', 'error');
    }
  };

  return (
    <div className="admin-grid">
      <div className="admin-page-head">
        <div>
          <h1>Food</h1>
          <p className="small muted">Prices are in OMR. Disabled items cannot be ordered.</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={openNew} disabled={!restaurants.length}>
          <Icon name="plus" size={14} /> Add
        </button>
      </div>

      {!restaurants.length && items !== null ? (
        <div className="notice">
          <Icon name="info" size={15} /> <span>Add a restaurant first, then you can add food to it.</span>
        </div>
      ) : null}

      <div className="field">
        <input
          className="input"
          placeholder="Search food items"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          inputMode="search"
        />
      </div>

      <div className="field">
        <select className="select" value={restaurantFilter} onChange={(event) => setRestaurantFilter(event.target.value)}>
          <option value="ALL">All restaurants</option>
          {restaurants.map((restaurant) => (
            <option key={restaurant.id} value={restaurant.id}>
              {restaurant.name}
            </option>
          ))}
        </select>
      </div>

      {items === null ? (
        <Spinner label="Loading food" />
      ) : visible.length === 0 ? (
        <div className="empty">
          <Icon name="bowl" size={32} strokeWidth={1.4} />
          <h3>No food items</h3>
          <p className="small">Add dishes so customers can order them.</p>
        </div>
      ) : (
        <div className="panel">
          {visible.map((item) => (
            <div className="list-row" key={item.id}>
              <div className="thumb-sm">
                {item.image_url ? <img src={item.image_url} alt="" /> : <Icon name="bowl" size={16} />}
              </div>
              <div className="grow">
                <div className="name">{item.name}</div>
                <div className="tiny muted">
                  {money(item.price)} OMR
                  {item.old_price ? ` · was ${money(item.old_price)}` : ''}
                  {item.category_name ? ` · ${item.category_name}` : ''}
                </div>
                <div className="tiny muted">{item.restaurant_name}</div>
                <div style={{ marginTop: 6 }}>
                  <Switch
                    checked={!!item.is_available}
                    onChange={() => toggleAvailable(item)}
                    label={item.is_available ? 'Available' : 'Disabled'}
                  />
                </div>
              </div>
              <div className="row-actions">
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => openEdit(item)}>
                  <Icon name="edit" size={14} />
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => remove(item)}>
                  <Icon name="trash" size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing ? (
        <Sheet
          title={editing.id ? 'Edit food item' : 'New food item'}
          onClose={() => setEditing(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="submit" form="food-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </>
          }
        >
          <form id="food-form" className="form-grid" onSubmit={save}>
            <div className="field">
              <label htmlFor="f-restaurant">Restaurant</label>
              <select
                id="f-restaurant"
                className="select"
                value={form.restaurant_id}
                onChange={(event) => set('restaurant_id')(event.target.value)}
                required
              >
                <option value="">Choose a restaurant</option>
                {restaurants.map((restaurant) => (
                  <option key={restaurant.id} value={restaurant.id}>
                    {restaurant.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="f-category">Category</label>
              <select
                id="f-category"
                className="select"
                value={form.category_id}
                onChange={(event) => set('category_id')(event.target.value)}
              >
                <option value="">No category</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="f-name">Name</label>
              <input
                id="f-name"
                className="input"
                value={form.name}
                onChange={(event) => set('name')(event.target.value)}
                placeholder="Chicken Burger"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="f-description">Description</label>
              <textarea
                id="f-description"
                className="textarea"
                rows={3}
                value={form.description}
                onChange={(event) => set('description')(event.target.value)}
                placeholder="Grilled chicken, lettuce, house sauce"
              />
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="f-price">Price (OMR)</label>
                <input
                  id="f-price"
                  className="input mono-num"
                  type="number"
                  step="0.001"
                  min="0"
                  inputMode="decimal"
                  value={form.price}
                  onChange={(event) => set('price')(event.target.value)}
                  placeholder="1.700"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="f-old-price">Old price (optional)</label>
                <input
                  id="f-old-price"
                  className="input mono-num"
                  type="number"
                  step="0.001"
                  min="0"
                  inputMode="decimal"
                  value={form.old_price}
                  onChange={(event) => set('old_price')(event.target.value)}
                  placeholder="2.000"
                />
              </div>
            </div>
            <AdminImage value={form.image_url} onChange={set('image_url')} label="Food image" />
            <Switch checked={form.is_available} onChange={set('is_available')} label="Available to order" />
            <Switch checked={form.is_featured} onChange={set('is_featured')} label="Feature on the home screen" />
            <div className="field">
              <label htmlFor="f-sort">Sort order</label>
              <input
                id="f-sort"
                className="input"
                type="number"
                inputMode="numeric"
                value={form.sort_order}
                onChange={(event) => set('sort_order')(event.target.value)}
              />
            </div>
          </form>
        </Sheet>
      ) : null}
    </div>
  );
}
