'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AdminNotice, AdminPageHeading, AdminPagination, AdminShell, LoadingState } from '@/components/admin/AdminShell';
import { apiRequest } from '@/services/api';
import type { AdminProduct, PageInfo } from '@/types/admin';

const EMPTY_PAGE: PageInfo = { page: 1, limit: 20, total: 0, pages: 0 };

export default function AdminProductsPage() {
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [pagination, setPagination] = useState(EMPTY_PAGE);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [availability, setAvailability] = useState('all');
  const [sort, setSort] = useState('name');
  const [direction, setDirection] = useState('asc');
  const [page, setPage] = useState(1);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');
    const query = new URLSearchParams({ page: String(page), limit: '20', sort, direction });
    if (search.trim()) query.set('search', search.trim());
    if (category !== 'all') query.set('category', category);
    if (availability !== 'all') query.set('availability', availability);
    try {
      const result = await apiRequest<{ products: AdminProduct[]; pagination: PageInfo }>(`/api/admin/products?${query}`);
      setProducts(result.products);
      setPagination(result.pagination);
      setCategories((current) => Array.from(new Set([...current, ...result.products.map((product) => product.category)])));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load products.');
    } finally {
      setLoading(false);
    }
  }, [availability, category, direction, page, search, sort]);

  useEffect(() => {
    const searchParam = new URLSearchParams(window.location.search).get('search');
    if (searchParam) setSearch(searchParam);
  }, []);
  useEffect(() => { void loadProducts(); }, [loadProducts]);

  async function deleteProduct(product: AdminProduct) {
    if (!window.confirm(`Delete “${product.name}”? This cannot be undone.`)) return;
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/api/admin/products/${product._id}`, { method: 'DELETE' });
      setSuccess(`${product.name} was deleted.`);
      await loadProducts();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to delete product.');
    }
  }

  return (
    <AdminShell title="Products">
      <AdminPageHeading title="Products" description={`${pagination.total} products in your catalog.`} action={<Link className="admin-primary-button" href="/admin/products/new">＋ Add product</Link>} />
      <AdminNotice error={error} success={success} />
      <section className="admin-panel">
        <div className="admin-toolbar">
          <label className="admin-search-field"><span aria-hidden="true">⌕</span><input aria-label="Search products" placeholder="Search name, brand, or description" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></label>
          <select aria-label="Filter by category" value={category} onChange={(event) => { setCategory(event.target.value); setPage(1); }}><option value="all">All categories</option>{[...categories].sort().map((name) => <option key={name}>{name}</option>)}</select>
          <select aria-label="Filter by availability" value={availability} onChange={(event) => { setAvailability(event.target.value); setPage(1); }}><option value="all">All availability</option><option value="available">Available</option><option value="unavailable">Unavailable</option></select>
          <select aria-label="Sort products" value={sort} onChange={(event) => setSort(event.target.value)}><option value="name">Name</option><option value="price">Price</option><option value="category">Category</option><option value="createdAt">Created date</option><option value="stockQuantity">Stock</option></select>
          <button type="button" className="admin-sort-button" onClick={() => setDirection(direction === 'asc' ? 'desc' : 'asc')}>{direction === 'asc' ? '↑ Asc' : '↓ Desc'}</button>
        </div>
        {loading ? <LoadingState label="Loading product catalog…" /> : products.length ? (
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Availability</th><th>Actions</th></tr></thead><tbody>
            {products.map((product) => <tr key={product._id}><td><div className="admin-product-cell"><span className="admin-product-thumb">{/^https?:\/\//i.test(product.image || '') ? <img src={product.image} alt="" loading="lazy" decoding="async" /> : product.image || '🛒'}</span><span><b>{product.name}</b><small>{product.brand || product.unit || '—'}</small></span></div></td><td>{product.category}</td><td>{product.discountPrice !== undefined ? <><b>₹{product.discountPrice}</b> <del>₹{product.price}</del></> : `₹${product.price}`}</td><td>{product.stockQuantity ?? 'Not set'}</td><td><span className={`admin-status-pill ${product.inStock === false || product.stockQuantity === 0 ? 'out-of-stock' : 'active'}`}>{product.inStock === false || product.stockQuantity === 0 ? 'Unavailable' : 'Available'}</span></td><td><div className="admin-actions"><Link href={`/admin/products/${product._id}/edit`}>Edit</Link><button type="button" className="text-danger" onClick={() => void deleteProduct(product)}>Delete</button></div></td></tr>)}
          </tbody></table></div>
        ) : <div className="admin-empty">No products match these filters. Add a product or adjust your search.</div>}
        <AdminPagination page={pagination.page} pages={pagination.pages} onChange={setPage} />
      </section>
    </AdminShell>
  );
}
