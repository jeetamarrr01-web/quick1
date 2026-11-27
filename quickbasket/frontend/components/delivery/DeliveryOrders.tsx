'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { DeliveryOrderCard } from '@/components/delivery/DeliveryOrderCard';
import { DeliveryShell } from '@/components/delivery/DeliveryShell';
import { getChatUnreadCounts } from '@/services/chat';
import { getDeliveryOrders } from '@/services/delivery';
import type { DeliveryOrder, DeliveryPagination, DeliveryStatusFilter } from '@/types/delivery';

const FILTERS: Array<{ value: DeliveryStatusFilter | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'assigned', label: 'Assigned' },
  { value: 'out_for_delivery', label: 'Out for delivery' },
  { value: 'delivered', label: 'Delivered' }
];

const EMPTY_PAGE: DeliveryPagination = { page: 1, limit: 20, total: 0, pages: 0 };

export default function DeliveryOrders() {
  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [pagination, setPagination] = useState(EMPTY_PAGE);
  const [status, setStatus] = useState<DeliveryStatusFilter | 'all'>('all');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [unreadError, setUnreadError] = useState(false);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await getDeliveryOrders(page, status);
      setOrders(result.orders);
      setPagination(result.pagination);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load your deliveries.');
    } finally {
      setLoading(false);
    }
  }, [page, status]);

  useEffect(() => { void loadOrders(); }, [loadOrders]);

  useEffect(() => {
    let active = true;
    getChatUnreadCounts().then((result) => {
      if (active) setUnreadCounts(result.orders);
    }).catch(() => {
      if (active) setUnreadError(true);
    });
    return () => { active = false; };
  }, []);

  return (
    <DeliveryShell>
      <section className="delivery-page-heading">
        <div><p className="eyebrow">YOUR ASSIGNMENTS</p><h1>My deliveries</h1><p>Only orders assigned to your delivery account are shown.</p></div>
        <Link className="delivery-secondary-button" href="/delivery/dashboard">Dashboard</Link>
      </section>
      <div className="delivery-filters" role="group" aria-label="Filter deliveries">
        {FILTERS.map((filter) => <button type="button" key={filter.value} className={status === filter.value ? 'active' : ''} aria-pressed={status === filter.value} onClick={() => { setStatus(filter.value); setPage(1); }}>{filter.label}</button>)}
      </div>
      {error && <p className="delivery-alert error" role="alert">{error}</p>}
      {unreadError && <p className="delivery-alert error" role="status">Unread message counts are temporarily unavailable.</p>}
      {loading ? <div className="delivery-loading" role="status">Loading assigned orders…</div> : orders.length ? (
        <div className="delivery-order-list">{orders.map((order) => <DeliveryOrderCard key={order._id} order={order} unreadCount={unreadCounts[order._id] || 0} />)}</div>
      ) : <div className="delivery-empty"><span aria-hidden="true">📦</span><h2>No deliveries in this view</h2><p>Choose another status filter or wait for a new assignment.</p></div>}
      {pagination.pages > 1 && <nav className="delivery-pagination" aria-label="Delivery order pages"><span>Page {pagination.page} of {pagination.pages} · {pagination.total} orders</span><div><button type="button" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Previous</button><button type="button" disabled={page >= pagination.pages || loading} onClick={() => setPage((current) => current + 1)}>Next</button></div></nav>}
    </DeliveryShell>
  );
}
