'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminNotice, AdminPageHeading, AdminPagination, AdminShell, LoadingState } from '@/components/admin/AdminShell';
import { apiRequest } from '@/services/api';
import type { AdminProduct, PageInfo } from '@/types/admin';

type InventoryProduct = AdminProduct & { stockStatus: string };
type InventorySummary = {
  totalProducts: number;
  availableProducts: number;
  lowStockProducts: number;
  outOfStockProducts: number;
  totalStockUnits: number;
  lowStockThreshold: number;
};
const EMPTY_PAGE: PageInfo = { page: 1, limit: 20, total: 0, pages: 0 };

export default function AdminInventoryPage() {
  const [products, setProducts] = useState<InventoryProduct[]>([]);
  const [summary, setSummary] = useState<InventorySummary | null>(null);
  const [pagination, setPagination] = useState(EMPTY_PAGE);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [savingId, setSavingId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setError('');
    const query = new URLSearchParams({ page: String(page), limit: '20', status });
    if (search.trim()) query.set('search', search.trim());
    try {
      const [result, summaryResult] = await Promise.all([
        apiRequest<{ products: InventoryProduct[]; pagination: PageInfo }>(`/api/admin/inventory?${query}`),
        apiRequest<InventorySummary>('/api/admin/inventory/summary')
      ]);
      setProducts(result.products);
      setPagination(result.pagination);
      setSummary(summaryResult);
      setQuantities((current) => Object.fromEntries(result.products.map((product) => [product._id, current[product._id] ?? String(product.stockQuantity ?? '')])));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load inventory.');
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => {
    const statusParam = new URLSearchParams(window.location.search).get('status');
    if (statusParam && ['all', 'low-stock', 'out-of-stock', 'available'].includes(statusParam)) setStatus(statusParam);
  }, []);
  useEffect(() => { void loadInventory(); }, [loadInventory]);

  async function saveStock(product: InventoryProduct) {
    const stockQuantity = Number(quantities[product._id]);
    if (!Number.isInteger(stockQuantity) || stockQuantity < 0) {
      setError('Stock quantity must be a non-negative whole number.');
      return;
    }
    setSavingId(product._id);
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/api/admin/inventory/${product._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stockQuantity })
      });
      setSuccess(`${product.name} stock updated.`);
      await loadInventory();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to update stock.');
    } finally {
      setSavingId('');
    }
  }

  return (
    <AdminShell title="Inventory" notifications={summary?.lowStockProducts || 0}>
      <AdminPageHeading title="Inventory" description="Monitor on-hand stock and update quantities. Low stock means at or below the configured threshold." />
      <AdminNotice error={error} success={success} />
      {summary && <section className="admin-inventory-summary">{[
        ['Products', summary.totalProducts], ['Available', summary.availableProducts], ['Low stock', summary.lowStockProducts], ['Out of stock', summary.outOfStockProducts], ['Known stock units', summary.totalStockUnits]
      ].map(([label, value]) => <article className="admin-stat-card" key={label}><span>{label}</span><b>{value}</b>{label === 'Low stock' && <small>Threshold: {summary.lowStockThreshold}</small>}</article>)}</section>}
      <section className="admin-panel">
        <div className="admin-toolbar">
          <label className="admin-search-field"><span aria-hidden="true">⌕</span><input aria-label="Search inventory" placeholder="Search product, category, or brand" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></label>
          <select aria-label="Filter inventory status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="all">All stock statuses</option><option value="available">Available</option><option value="low-stock">Low stock</option><option value="out-of-stock">Out of stock</option></select>
        </div>
        {loading ? <LoadingState label="Loading stock levels…" /> : products.length ? (
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Product</th><th>Category</th><th>Current stock</th><th>Status</th><th>Update quantity</th></tr></thead><tbody>
            {products.map((product) => <tr key={product._id}><td><b>{product.name}</b><small className="admin-cell-subtitle">{product.unit || '—'}</small></td><td>{product.category}</td><td>{product.stockQuantity ?? 'Not recorded'}</td><td><span className={`admin-status-pill ${product.stockStatus}`}>{product.stockStatus.replace(/-/g, ' ')}</span></td><td><div className="admin-stock-edit"><input aria-label={`New stock quantity for ${product.name}`} type="number" min="0" step="1" value={quantities[product._id] || ''} onChange={(event) => setQuantities((current) => ({ ...current, [product._id]: event.target.value }))} /><button type="button" className="admin-secondary-button" disabled={savingId === product._id} onClick={() => void saveStock(product)}>{savingId === product._id ? 'Saving…' : 'Update'}</button></div></td></tr>)}
          </tbody></table></div>
        ) : <div className="admin-empty">No products match this inventory filter.</div>}
        <AdminPagination page={pagination.page} pages={pagination.pages} onChange={setPage} />
      </section>
    </AdminShell>
  );
}
