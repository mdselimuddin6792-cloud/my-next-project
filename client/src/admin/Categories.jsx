import { useCallback, useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { Sheet, Spinner, useToast } from '../components/ui.jsx';

const ICON_CHOICES = ['bowl', 'burger', 'pizza', 'drink', 'dessert', 'salad', 'coffee', 'flame', 'star', 'tag', 'other'];
const blank = { name: '', icon: 'bowl', sort_order: 0 };

export default function Categories() {
  const { push } = useToast();
  const [categories, setCategories] = useState(null);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.get('/api/admin/categories');
      setCategories(data.categories || []);
    } catch (error) {
      push(error.message || 'Could not load categories.', 'error');
      setCategories([]);
    }
  }, [push]);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setForm({ ...blank, sort_order: (categories?.length || 0) + 1 });
    setEditing({});
  };

  const openEdit = (category) => {
    setForm({ name: category.name || '', icon: category.icon || 'bowl', sort_order: category.sort_order ?? 0 });
    setEditing(category);
  };

  const set = (key) => (value) => setForm((prev) => ({ ...prev, [key]: value }));

  const save = async (event) => {
    event.preventDefault();
    if (!form.name.trim()) return push('Category name is required.', 'error');
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      icon: form.icon,
      sort_order: Number(form.sort_order) || 0,
    };
    try {
      if (editing?.id) await api.patch(`/api/admin/categories/${editing.id}`, payload);
      else await api.post('/api/admin/categories', payload);
      push(editing?.id ? 'Category updated.' : 'Category added.', 'success');
      setEditing(null);
      await load();
    } catch (error) {
      push(error.message || 'Could not save the category.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (category) => {
    if (!window.confirm(`Delete the "${category.name}" category? Food items stay, but lose this category.`)) return;
    try {
      await api.delete(`/api/admin/categories/${category.id}`);
      setCategories((prev) => (prev || []).filter((row) => row.id !== category.id));
      push('Category deleted.', 'success');
    } catch (error) {
      push(error.message || 'Could not delete the category.', 'error');
    }
  };

  return (
    <div className="admin-grid">
      <div className="admin-page-head">
        <div>
          <h1>Categories</h1>
          <p className="small muted">These are the food categories customers browse.</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={openNew}>
          <Icon name="plus" size={14} /> Add
        </button>
      </div>

      {categories === null ? (
        <Spinner label="Loading categories" />
      ) : categories.length === 0 ? (
        <div className="empty">
          <Icon name="tag" size={32} strokeWidth={1.4} />
          <h3>No categories yet</h3>
          <p className="small">Add burgers, grills, drinks and more.</p>
        </div>
      ) : (
        <div className="panel">
          {categories.map((category) => (
            <div className="list-row" key={category.id}>
              <div className="thumb-sm">
                <Icon name={category.icon || 'tag'} size={16} />
              </div>
              <div className="grow">
                <div className="name">{category.name}</div>
                <div className="tiny muted">
                  {category.food_count ?? 0} items · position {category.sort_order ?? 0}
                </div>
              </div>
              <div className="row-actions">
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => openEdit(category)}>
                  <Icon name="edit" size={14} />
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => remove(category)}>
                  <Icon name="trash" size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing ? (
        <Sheet
          title={editing.id ? 'Edit category' : 'New category'}
          onClose={() => setEditing(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="submit" form="category-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </>
          }
        >
          <form id="category-form" className="form-grid" onSubmit={save}>
            <div className="field">
              <label htmlFor="c-name">Name</label>
              <input
                id="c-name"
                className="input"
                value={form.name}
                onChange={(event) => set('name')(event.target.value)}
                placeholder="Burgers"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="c-icon">Icon</label>
              <select id="c-icon" className="select" value={form.icon} onChange={(event) => set('icon')(event.target.value)}>
                {ICON_CHOICES.map((icon) => (
                  <option key={icon} value={icon}>
                    {icon}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="c-sort">Sort order</label>
              <input
                id="c-sort"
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
