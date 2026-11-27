'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AdminNotice, AdminPageHeading, AdminShell, LoadingState } from '@/components/admin/AdminShell';
import { apiRequest } from '@/services/api';
import type { AdminOrder } from '@/types/admin';
type DashboardData = {
  stats: {
    totalRevenue: number;
    totalOrders: number;
    totalProducts: number;
    totalCustomers: number;
    pendingOrders: number;
    lowStockProducts: number;
    outOfStockProducts: number;
  };
  salesOverview: Array<{ date: string; revenue: number }>;
  recentOrders: AdminOrder[];
  topProducts: Array<{ _id: string; name: string; quantity: number }>;
  recentCustomers: Array<{ _id: string; name: string; email: string; createdAt: string }>;
  inventoryAlerts: Array<{ _id: string; name: string; category: string; stockQuantity: number; unit?: string }>;
  lowStockThreshold: number;
};

const EMPTY_DASHBOARD: DashboardData = {
  stats: { totalRevenue: 0, totalOrders: 0, totalProducts: 0, totalCustomers: 0, pendingOrders: 0, lowStockProducts: 0, outOfStockProducts: 0 },
  salesOverview: [],
  recentOrders: [],
  topProducts: [],
  recentCustomers: [],
  inventoryAlerts: [],
  lowStockThreshold: 10
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value);
}

function displayDate(value: string) {
  return new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<DashboardData>(EMPTY_DASHBOARD);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await apiRequest<DashboardData>('/api/admin/dashboard'));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load dashboard analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadDashboard(); }, [loadDashboard]);

  const { stats } = data;
  return (
    <AdminShell title="Dashboard" notifications={stats.pendingOrders + stats.lowStockProducts}>
      <AdminPageHeading title="Good day, admin" description="Here is your store activity from real order and inventory data." />
      <AdminNotice error={error} />
      {loading ? <LoadingState label="Loading dashboard data…" /> : (
        <>
          <section className="admin-stats-grid" aria-label="Store overview">
            <StatCard label="Total revenue" value={formatCurrency(stats.totalRevenue)} icon="₹" caption="Paid orders only" tone="green" />
            <StatCard label="Total orders" value={stats.totalOrders.toLocaleString()} icon="▣" caption={`${stats.pendingOrders} still in progress`} />
            <StatCard label="Products" value={stats.totalProducts.toLocaleString()} icon="◫" caption={`${stats.lowStockProducts} low stock`} tone="lime" />
            <StatCard label="Customers" value={stats.totalCustomers.toLocaleString()} icon="♙" caption="Registered accounts" />
            <StatCard label="Pending orders" value={stats.pendingOrders.toLocaleString()} icon="◷" caption="Not delivered or cancelled" tone="amber" />
            <StatCard label="Low stock" value={stats.lowStockProducts.toLocaleString()} icon="!" caption={`${stats.outOfStockProducts} out of stock`} tone="red" />
          </section>

          <section className="admin-dashboard-grid">
            <article id="sales-overview" className="admin-panel sales-panel">
              <div className="admin-panel-heading"><div><h3>Sales overview</h3><p>Paid order revenue over the last 30 days</p></div><span className="admin-range-chip">30 days</span></div>
              {data.salesOverview.length ? (
                <div className="sales-chart" role="img" aria-label="Daily paid order revenue for the last 30 days">
                  {data.salesOverview.map((point) => {
                    const maxRevenue = Math.max(...data.salesOverview.map((entry) => entry.revenue), 1);
                    return <div className="sales-chart-column" key={point.date} title={`${point.date}: ${formatCurrency(point.revenue)}`}><span className="sales-bar-value">{point.revenue ? formatCurrency(point.revenue) : ''}</span><div className="sales-bar-track"><span className="sales-bar" style={{ height: `${Math.max(point.revenue ? 8 : 3, (point.revenue / maxRevenue) * 100)}%` }} /></div><small>{displayDate(point.date)}</small></div>;
                  })}
                </div>
              ) : <div className="admin-empty">No paid order revenue recorded in the last 30 days.</div>}
            </article>
            <article className="admin-panel top-products-panel">
              <div className="admin-panel-heading"><div><h3>Top ordered products</h3><p>Quantities across non-cancelled orders</p></div><Link href="/admin/products">View products</Link></div>
              {data.topProducts.length ? <ol className="admin-top-products">{data.topProducts.map((product, index) => <li key={product._id || `${product.name}-${index}`}><span className="admin-rank">{index + 1}</span><span className="admin-list-title">{product.name}</span><b>{product.quantity} units</b></li>)}</ol> : <div className="admin-empty">No order items to rank yet.</div>}
            </article>
          </section>

          <section className="admin-panel">
            <div className="admin-panel-heading"><div><h3>Recent orders</h3><p>Latest activity from the order database</p></div><Link href="/admin/orders">All orders</Link></div>
            {data.recentOrders.length ? (
              <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Payment</th><th>Status</th><th>Total</th></tr></thead><tbody>
                {data.recentOrders.map((order) => <tr key={order._id}><td><Link href="/admin/orders" className="admin-order-link">#{order._id.slice(-7).toUpperCase()}</Link></td><td>{typeof order.customerId === 'object' && order.customerId ? order.customerId.name : order.customerName}</td><td>{displayDate(order.createdAt)}</td><td><StatusPill value={order.paymentStatus || 'pending'} /></td><td><StatusPill value={order.status} /></td><td>{formatCurrency(order.total)}</td></tr>)}
              </tbody></table></div>
            ) : <div className="admin-empty">Orders will appear here after customers check out.</div>}
          </section>

          <section className="admin-dashboard-grid">
            <article className="admin-panel">
              <div className="admin-panel-heading"><div><h3>Recent customer activity</h3><p>Newest customer registrations</p></div><Link href="/admin/customers">View customers</Link></div>
              {data.recentCustomers.length ? <ul className="admin-activity-list">{data.recentCustomers.map((customer) => <li key={customer._id}><span className="admin-avatar">{customer.name.slice(0, 1).toUpperCase()}</span><span className="admin-list-title"><b>{customer.name}</b><small>{customer.email}</small></span><time>{displayDate(customer.createdAt)}</time></li>)}</ul> : <div className="admin-empty">No customers have registered yet.</div>}
            </article>
            <article className="admin-panel">
              <div className="admin-panel-heading"><div><h3>Inventory alerts</h3><p>Products at or below {data.lowStockThreshold} units</p></div><Link href="/admin/inventory?status=low-stock">Manage inventory</Link></div>
              {data.inventoryAlerts.length ? <ul className="admin-alert-list">{data.inventoryAlerts.map((item) => <li key={item._id}><span className="admin-alert-icon">!</span><span className="admin-list-title"><b>{item.name}</b><small>{item.category}</small></span><strong>{item.stockQuantity} {item.unit || 'units'}</strong></li>)}</ul> : <div className="admin-empty">{stats.outOfStockProducts ? 'No low-stock products; review the out-of-stock count above.' : 'No inventory alerts. Stock levels are healthy.'}</div>}
            </article>
          </section>
        </>
      )}
    </AdminShell>
  );
}

function StatCard({ label, value, icon, caption, tone = 'default' }: { label: string; value: string; icon: string; caption: string; tone?: string }) {
  return <article className={`admin-stat-card ${tone}`}><div className="admin-stat-top"><span>{label}</span><i aria-hidden="true">{icon}</i></div><b>{value}</b><small>{caption}</small></article>;
}

function StatusPill({ value }: { value: string }) {
  return <span className={`admin-status-pill ${value.replace(/_/g, '-')}`}>{value.replace(/_/g, ' ')}</span>;
}
