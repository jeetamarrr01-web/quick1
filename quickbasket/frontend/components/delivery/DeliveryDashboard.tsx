'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { DeliveryOrderCard } from '@/components/delivery/DeliveryOrderCard';
import { DeliveryShell } from '@/components/delivery/DeliveryShell';
import { getChatUnreadCounts } from '@/services/chat';
import { getDeliveryDashboard } from '@/services/delivery';
import type { DeliveryOrder, DeliveryStats } from '@/types/delivery';

const EMPTY_STATS: DeliveryStats = {
  totalAssignedOrders: 0,
  pendingDeliveries: 0,
  activeDeliveries: 0,
  completedDeliveries: 0,
  cancelledDeliveries: 0,
  completedToday: 0
};

const STAT_CARDS: Array<{ key: keyof DeliveryStats; label: string }> = [
  { key: 'totalAssignedOrders', label: 'Total assigned' },
  { key: 'pendingDeliveries', label: 'Pending' },
  { key: 'activeDeliveries', label: 'Active' },
  { key: 'completedDeliveries', label: 'Completed' },
  { key: 'completedToday', label: 'Completed today' },
  { key: 'cancelledDeliveries', label: 'Cancelled' }
];

export default function DeliveryDashboard() {
  const [stats, setStats] = useState(EMPTY_STATS);
  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [unreadError, setUnreadError] = useState(false);

  const loadDashboard = useCallback(async () => {
    setError('');
    try {
      const result = await getDeliveryDashboard();
      setStats(result.stats);
      setOrders(result.recentOrders);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load your delivery dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadDashboard(); }, [loadDashboard]);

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
        <div><p className="eyebrow">QUICKBASKET DELIVERY</p><h1>Your dashboard</h1><p>Delivery assignments and progress for your account.</p></div>
        <Link className="delivery-primary-button" href="/delivery/orders">View all deliveries</Link>
      </section>
      {error && <p className="delivery-alert error" role="alert">{error}</p>}
      {unreadError && <p className="delivery-alert error" role="status">Unread message counts are temporarily unavailable.</p>}
      {loading ? <div className="delivery-loading" role="status">Loading your delivery summary…</div> : error ? (
        <div className="delivery-empty"><h2>Dashboard unavailable</h2><p>Refresh the page to try again.</p></div>
      ) : (
        <>
          <section className="delivery-stats" aria-label="Delivery statistics">
            {STAT_CARDS.map(({ key, label }) => <article className="delivery-stat-card" key={key}><span>{label}</span><b>{stats[key]}</b></article>)}
          </section>
          <section className="delivery-section">
            <div className="delivery-section-heading"><div><h2>Recent assignments</h2><p>Latest orders assigned to you.</p></div><Link href="/delivery/orders">All deliveries <span aria-hidden="true">→</span></Link></div>
            {orders.length ? <div className="delivery-order-list">{orders.map((order) => <DeliveryOrderCard key={order._id} order={order} unreadCount={unreadCounts[order._id] || 0} />)}</div> : (
              <div className="delivery-empty"><span aria-hidden="true">🧺</span><h3>No assigned deliveries yet</h3><p>New assignments will appear here when an administrator assigns an order to you.</p></div>
            )}
          </section>
        </>
      )}
    </DeliveryShell>
  );
}
