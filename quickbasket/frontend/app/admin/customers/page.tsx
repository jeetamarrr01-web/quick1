'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminNotice, AdminPageHeading, AdminPagination, AdminShell, LoadingState } from '@/components/admin/AdminShell';
import { apiRequest } from '@/services/api';
import type { AdminCustomer, AdminOrder, PageInfo } from '@/types/admin';

type CustomerDetails = AdminCustomer & { isEmailVerified: boolean };
const EMPTY_PAGE: PageInfo = { page: 1, limit: 20, total: 0, pages: 0 };

export default function AdminCustomersPage() {
  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [pagination, setPagination] = useState(EMPTY_PAGE);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<CustomerDetails | null>(null);
  const [customerOrders, setCustomerOrders] = useState<AdminOrder[]>([]);
  const [orderCount, setOrderCount] = useState(0);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError('');
    const query = new URLSearchParams({ page: String(page), limit: '20', status });
    if (search.trim()) query.set('search', search.trim());
    try {
      const result = await apiRequest<{ customers: AdminCustomer[]; pagination: PageInfo }>(`/api/admin/customers?${query}`);
      setCustomers(result.customers);
      setPagination(result.pagination);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load customers.');
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => { void loadCustomers(); }, [loadCustomers]);

  async function viewCustomer(customer: AdminCustomer) {
    setLoadingDetails(true);
    setError('');
    try {
      const [profile, orders] = await Promise.all([
        apiRequest<{ customer: CustomerDetails }>(`/api/admin/customers/${customer._id}`),
        apiRequest<{ orders: AdminOrder[]; pagination: PageInfo }>(`/api/admin/customers/${customer._id}/orders?limit=10`)
      ]);
      setSelected(profile.customer);
      setCustomerOrders(orders.orders);
      setOrderCount(orders.pagination.total);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load customer details.');
    } finally {
      setLoadingDetails(false);
    }
  }

  async function toggleCustomer(customer: AdminCustomer) {
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/api/admin/customers/${customer._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !customer.isActive })
      });
      setSuccess(`Customer account ${customer.isActive ? 'deactivated' : 'activated'}.`);
      await loadCustomers();
      if (selected?._id === customer._id) setSelected({ ...selected, isActive: !customer.isActive });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to update customer account.');
    }
  }

  return (
    <AdminShell title="Customers">
      <AdminPageHeading title="Customers" description="Review customer accounts and their order history." />
      <AdminNotice error={error} success={success} />
      <section className="admin-panel">
        <div className="admin-toolbar">
          <label className="admin-search-field"><span aria-hidden="true">⌕</span><input aria-label="Search customers" placeholder="Search name, email, or phone" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></label>
          <select aria-label="Filter customer status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="all">All account statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
        </div>
        {loading ? <LoadingState label="Loading customer accounts…" /> : customers.length ? (
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Customer</th><th>Phone</th><th>Joined</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            {customers.map((customer) => <tr key={customer._id}><td><div className="admin-customer-cell"><span className="admin-avatar">{customer.name.slice(0, 1).toUpperCase()}</span><span><b>{customer.name}</b><small>{customer.email}</small></span></div></td><td>{customer.phone || '—'}</td><td>{new Date(customer.createdAt).toLocaleDateString()}</td><td><span className={`admin-status-pill ${customer.isActive ? 'active' : 'inactive'}`}>{customer.isActive ? 'Active' : 'Inactive'}</span></td><td><div className="admin-actions"><button type="button" onClick={() => void viewCustomer(customer)}>View profile</button><button type="button" className={customer.isActive ? 'text-danger' : ''} onClick={() => void toggleCustomer(customer)}>{customer.isActive ? 'Deactivate' : 'Activate'}</button></div></td></tr>)}
          </tbody></table></div>
        ) : <div className="admin-empty">No customers match your search.</div>}
        <AdminPagination page={pagination.page} pages={pagination.pages} onChange={setPage} />
      </section>
      {(selected || loadingDetails) && <div className="admin-modal-backdrop" role="presentation" onClick={() => { setSelected(null); setCustomerOrders([]); }}><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="customer-detail-title" onClick={(event) => event.stopPropagation()}>
        <button className="admin-modal-close" type="button" onClick={() => { setSelected(null); setCustomerOrders([]); }} aria-label="Close customer details">×</button>
        {loadingDetails ? <LoadingState label="Loading customer profile…" /> : selected && <>
          <p className="eyebrow">CUSTOMER PROFILE</p><h3 id="customer-detail-title">{selected.name}</h3>
          <dl className="admin-detail-list"><div><dt>Email</dt><dd>{selected.email}</dd></div><div><dt>Phone</dt><dd>{selected.phone || 'Not provided'}</dd></div><div><dt>Account</dt><dd>{selected.isActive ? 'Active' : 'Inactive'}</dd></div><div><dt>Email verified</dt><dd>{selected.isEmailVerified ? 'Yes' : 'No'}</dd></div><div><dt>Joined</dt><dd>{new Date(selected.createdAt).toLocaleString()}</dd></div></dl>
          <div className="admin-panel-heading"><div><h4>Order history</h4><p>{orderCount} total orders</p></div></div>
          {customerOrders.length ? <ul className="admin-modal-orders">{customerOrders.map((order) => <li key={order._id}><span>#{order._id.slice(-7).toUpperCase()} · {order.status.replace(/_/g, ' ')}</span><b>₹{order.total}</b></li>)}</ul> : <p className="muted">No orders yet.</p>}
        </>}
      </section></div>}
    </AdminShell>
  );
}
