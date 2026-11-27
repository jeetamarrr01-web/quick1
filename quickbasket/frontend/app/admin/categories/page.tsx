'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AdminNotice, AdminPageHeading, AdminPagination, AdminShell, LoadingState } from '@/components/admin/AdminShell';
import { apiRequest } from '@/services/api';
import type { AdminCategory, PageInfo } from '@/types/admin';

const EMPTY_PAGE: PageInfo = { page: 1, limit: 20, total: 0, pages: 0 };

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [pagination, setPagination] = useState(EMPTY_PAGE);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<AdminCategory | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setError('');
    const query = new URLSearchParams({ page: String(page), limit: '20', status });
    if (search.trim()) query.set('search', search.trim());
    try {
      const result = await apiRequest<{ categories: AdminCategory[]; pagination: PageInfo }>(`/api/admin/categories?${query}`);
      setCategories(result.categories);
      setPagination(result.pagination);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load categories.');
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => { void loadCategories(); }, [loadCategories]);

  function resetForm() {
    setEditing(null);
    setName('');
    setDescription('');
  }

  function beginEdit(category: AdminCategory) {
    setEditing(category);
    setName(category.name);
    setDescription(category.description || '');
    setError('');
    setSuccess('');
  }

  async function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await apiRequest(editing ? `/api/admin/categories/${editing._id}` : '/api/admin/categories', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), description: description.trim() })
      });
      setSuccess(editing ? 'Category updated.' : 'Category created.');
      resetForm();
      await loadCategories();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to save category.');
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(category: AdminCategory) {
    setError('');
    try {
      await apiRequest(`/api/admin/categories/${category._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !category.isActive })
      });
      await loadCategories();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to update category status.');
    }
  }

  async function deleteCategory(category: AdminCategory) {
    if (!window.confirm(`Delete “${category.name}”?`)) return;
    setError('');
    try {
      await apiRequest(`/api/admin/categories/${category._id}`, { method: 'DELETE' });
      setSuccess('Category deleted.');
      await loadCategories();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to delete category.');
    }
  }

  return (
    <AdminShell title="Categories">
      <AdminPageHeading title="Categories" description="Organize products into clear, searchable departments." />
      <AdminNotice error={error} success={success} />
      <div className="admin-content-grid">
        <section className="admin-panel">
          <div className="admin-panel-heading"><div><h3>{editing ? 'Edit category' : 'Add a category'}</h3><p>{editing ? 'Update category details.' : 'Create a department for your catalog.'}</p></div></div>
          <form className="admin-form-grid one-column" onSubmit={(event) => void saveCategory(event)}>
            <label>Category name<input required minLength={2} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Fresh Produce" /></label>
            <label>Description <span className="optional">Optional</span><textarea rows={4} maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="A short description of this category." /></label>
            <div className="admin-form-actions"><button className="admin-primary-button" type="submit" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Create category'}</button>{editing && <button className="admin-secondary-button" type="button" onClick={resetForm}>Cancel</button>}</div>
          </form>
        </section>
        <section className="admin-panel">
          <div className="admin-panel-heading"><div><h3>Category catalog</h3><p>{pagination.total} categories</p></div></div>
          <div className="admin-toolbar">
            <label className="admin-search-field"><span aria-hidden="true">⌕</span><input aria-label="Search categories" placeholder="Search categories" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></label>
            <select aria-label="Filter category status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
          </div>
          {loading ? <LoadingState label="Loading categories…" /> : categories.length ? (
            <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Category</th><th>Products</th><th>Status</th><th>Actions</th></tr></thead><tbody>
              {categories.map((category) => <tr key={category._id}><td><b>{category.name}</b><small className="admin-cell-subtitle">{category.description || '—'}</small></td><td>{category.productCount}</td><td><span className={`admin-status-pill ${category.isActive ? 'active' : 'inactive'}`}>{category.isActive ? 'Active' : 'Inactive'}</span></td><td><div className="admin-actions"><button type="button" onClick={() => beginEdit(category)}>Edit</button><button type="button" onClick={() => void updateStatus(category)}>{category.isActive ? 'Deactivate' : 'Activate'}</button><button type="button" className="text-danger" onClick={() => void deleteCategory(category)}>Delete</button></div></td></tr>)}
            </tbody></table></div>
          ) : <div className="admin-empty">No categories found. Create one to organize your products.</div>}
          <AdminPagination page={pagination.page} pages={pagination.pages} onChange={setPage} />
        </section>
      </div>
    </AdminShell>
  );
}
