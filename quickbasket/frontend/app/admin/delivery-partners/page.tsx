'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminNotice, AdminPageHeading, AdminPagination, AdminShell, LoadingState } from '@/components/admin/AdminShell';
import { apiRequest } from '@/services/api';
import type { DeliveryPartner, PageInfo } from '@/types/admin';

const EMPTY_PAGE: PageInfo = { page: 1, limit: 20, total: 0, pages: 0 };

export default function AdminDeliveryPartnersPage() {
  const [partners, setPartners] = useState<DeliveryPartner[]>([]);
  const [pagination, setPagination] = useState(EMPTY_PAGE);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadPartners = useCallback(async () => {
    setLoading(true);
    setError('');
    const query = new URLSearchParams({ page: String(page), limit: '20', status });
    if (search.trim()) query.set('search', search.trim());
    try {
      const result = await apiRequest<{ deliveryPartners: DeliveryPartner[]; pagination: PageInfo }>(`/api/admin/delivery-partners?${query}`);
      setPartners(result.deliveryPartners);
      setPagination(result.pagination);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load delivery partners.');
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => { void loadPartners(); }, [loadPartners]);

  async function toggleStatus(partner: DeliveryPartner) {
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/api/admin/delivery-partners/${partner._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !partner.isActive })
      });
      setSuccess(`Delivery partner ${partner.isActive ? 'deactivated' : 'activated'}.`);
      await loadPartners();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to update delivery partner.');
    }
  }

  return (
    <AdminShell title="Delivery partners">
      <AdminPageHeading title="Delivery partners" description="Manage partner accounts and review assignments. Assign or reassign partners from an eligible order’s details." />
      <AdminNotice error={error} success={success} />
      <section className="admin-panel">
        <div className="admin-toolbar">
          <label className="admin-search-field"><span aria-hidden="true">⌕</span><input aria-label="Search delivery partners" placeholder="Search name, email, or phone" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></label>
          <select aria-label="Filter delivery partner status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
        </div>
        {loading ? <LoadingState label="Loading delivery partners…" /> : partners.length ? (
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Partner</th><th>Phone</th><th>Assigned orders</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            {partners.map((partner) => <tr key={partner._id}><td><div className="admin-customer-cell"><span className="admin-avatar">{partner.name.slice(0, 1).toUpperCase()}</span><span><b>{partner.name}</b><small>{partner.email}</small></span></div></td><td>{partner.phone || '—'}</td><td>{partner.assignedOrderCount}</td><td><span className={`admin-status-pill ${partner.isActive ? 'active' : 'inactive'}`}>{partner.isActive ? 'Active' : 'Inactive'}</span></td><td><button type="button" className={partner.isActive ? 'admin-action-link text-danger' : 'admin-action-link'} onClick={() => void toggleStatus(partner)}>{partner.isActive ? 'Deactivate' : 'Activate'}</button></td></tr>)}
          </tbody></table></div>
        ) : <div className="admin-empty">No delivery partner accounts match your search.</div>}
        <AdminPagination page={pagination.page} pages={pagination.pages} onChange={setPage} />
      </section>
    </AdminShell>
  );
}
