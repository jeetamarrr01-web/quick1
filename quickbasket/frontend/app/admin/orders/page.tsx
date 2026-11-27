'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminNotice, AdminPageHeading, AdminPagination, AdminShell, LoadingState } from '@/components/admin/AdminShell';
import { apiRequest } from '@/services/api';
import type { AdminOrder, DeliveryPartner, PageInfo } from '@/types/admin';

const EMPTY_PAGE: PageInfo = { page: 1, limit: 20, total: 0, pages: 0 };
const ORDER_STATUSES = [
  'pending', 'confirmed', 'assigned', 'picking', 'ready',
  'picked_up', 'out_for_delivery', 'in_transit', 'delivered', 'cancelled'
];
const NEXT_STATUSES: Record<string, string[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['assigned', 'picking', 'cancelled'],
  assigned: ['out_for_delivery', 'picking', 'cancelled'],
  picking: ['ready', 'cancelled'],
  ready: ['assigned', 'picked_up', 'cancelled'],
  picked_up: ['out_for_delivery', 'in_transit'],
  out_for_delivery: ['in_transit', 'delivered'],
  in_transit: ['delivered'],
  delivered: [],
  cancelled: []
};

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [pagination, setPagination] = useState(EMPTY_PAGE);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AdminOrder | null>(null);
  const [deliveryPartners, setDeliveryPartners] = useState<DeliveryPartner[]>([]);
  const [deliveryPartnersLoaded, setDeliveryPartnersLoaded] = useState(false);
  const [selectedPartnerId, setSelectedPartnerId] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    const query = new URLSearchParams({ page: String(page), limit: '20', status });
    if (search.trim()) query.set('search', search.trim());
    try {
      const result = await apiRequest<{ orders: AdminOrder[]; pagination: PageInfo }>(`/api/admin/orders?${query}`);
      setOrders(result.orders);
      setPagination(result.pagination);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load orders.');
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => { void loadOrders(); }, [loadOrders]);

  async function updateStatus(order: AdminOrder, nextStatus: string) {
    if (nextStatus === 'delivered'
      && !window.confirm('Confirm that the recipient has received this order and the delivery is complete.')) return;
    setError('');
    setSuccess('');
    try {
      const result = await apiRequest<{ order: AdminOrder }>(`/api/admin/orders/${order._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextStatus,
          ...(nextStatus === 'delivered' ? { confirmation: 'recipient_received' } : {})
        })
      });
      setSuccess(`Order status changed to ${nextStatus.replace(/_/g, ' ')}.`);
      if (selected?._id === order._id) setSelected(result.order);
      await loadOrders();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to update order status.');
    }
  }

  async function viewOrder(order: AdminOrder) {
    setError('');
    try {
      const result = await apiRequest<{ order: AdminOrder }>(`/api/admin/orders/${order._id}`);
      setSelected(result.order);
      const currentPartnerId = typeof result.order.deliveryPartner === 'object' && result.order.deliveryPartner
        ? result.order.deliveryPartner._id
        : typeof result.order.deliveryPartner === 'string' ? result.order.deliveryPartner : '';
      setSelectedPartnerId(currentPartnerId);
      if (!deliveryPartnersLoaded) {
        const partnerResult = await apiRequest<{ deliveryPartners: DeliveryPartner[] }>('/api/admin/delivery-partners?status=active&limit=100');
        setDeliveryPartners(partnerResult.deliveryPartners);
        setDeliveryPartnersLoaded(true);
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load order details.');
    }
  }

  async function assignPartner() {
    if (!selected || !selectedPartnerId) return;
    setError('');
    setSuccess('');
    setAssigning(true);
    try {
      const result = await apiRequest<{ order: AdminOrder }>(`/api/admin/orders/${selected._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deliveryPartnerId: selectedPartnerId })
      });
      const assignedPartner = deliveryPartners.find((partner) => partner._id === selectedPartnerId);
      setSelected({
        ...result.order,
        deliveryPartner: assignedPartner || result.order.deliveryPartner
      });
      setSuccess(`Order assigned to ${assignedPartner?.name || 'the selected delivery partner'}.`);
      await loadOrders();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to assign this delivery.');
    } finally {
      setAssigning(false);
    }
  }

  return (
    <AdminShell title="Orders">
      <AdminPageHeading title="Orders" description="Review orders, assign active delivery partners, and advance fulfillment using the allowed status workflow." />
      <AdminNotice error={error} success={success} />
      <section className="admin-panel">
        <div className="admin-toolbar">
          <label className="admin-search-field"><span aria-hidden="true">⌕</span><input aria-label="Search orders" placeholder="Search order ID or customer" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></label>
          <select aria-label="Filter order status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="all">All order statuses</option>{ORDER_STATUSES.map((value) => <option key={value} value={value}>{value.replace(/_/g, ' ')}</option>)}</select>
        </div>
        {loading ? <LoadingState label="Loading orders…" /> : orders.length ? (
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Payment</th><th>Fulfillment</th><th>Total</th><th>Actions</th></tr></thead><tbody>
            {orders.map((order) => {
              const nextStatuses = (NEXT_STATUSES[order.status] || []).filter((next) => next !== 'assigned' || Boolean(order.deliveryPartner));
              const customerName = typeof order.customerId === 'object' && order.customerId ? order.customerId.name : order.customerName;
              return <tr key={order._id}><td><b>#{order._id.slice(-7).toUpperCase()}</b><small className="admin-cell-subtitle">{new Date(order.createdAt).toLocaleDateString()}</small></td><td>{customerName}</td><td>{order.items.length} items</td><td><span className={`admin-status-pill ${order.paymentStatus || 'pending'}`}>{order.paymentStatus || 'pending'}</span></td><td><select aria-label={`Update status for order ${order._id}`} value={order.status} disabled={!nextStatuses.length} onChange={(event) => void updateStatus(order, event.target.value)}><option value={order.status}>{order.status.replace(/_/g, ' ')}</option>{nextStatuses.map((next) => <option value={next} key={next}>{next.replace(/_/g, ' ')}</option>)}</select></td><td>₹{order.total}</td><td><button className="admin-action-link" type="button" onClick={() => void viewOrder(order)}>View details</button></td></tr>;
            })}
          </tbody></table></div>
        ) : <div className="admin-empty">No orders match your filters.</div>}
        <AdminPagination page={pagination.page} pages={pagination.pages} onChange={setPage} />
      </section>
      {selected && <div className="admin-modal-backdrop" role="presentation" onClick={() => setSelected(null)}><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="order-detail-title" onClick={(event) => event.stopPropagation()}>
        <button className="admin-modal-close" type="button" onClick={() => setSelected(null)} aria-label="Close order details">×</button>
        <p className="eyebrow">ORDER DETAILS</p><h3 id="order-detail-title">Order #{selected._id.slice(-7).toUpperCase()}</h3>
        <dl className="admin-detail-list"><div><dt>Customer</dt><dd>{selected.customerName}</dd></div><div><dt>Phone</dt><dd>{selected.phone}</dd></div><div><dt>Delivery address</dt><dd>{selected.address}</dd></div><div><dt>Payment method</dt><dd>{selected.paymentMethod?.replace(/_/g, ' ') || 'Not specified'}</dd></div><div><dt>Payment status</dt><dd>{selected.paymentStatus || 'pending'}</dd></div><div><dt>Order status</dt><dd>{selected.status.replace(/_/g, ' ')}</dd></div><div><dt>Placed</dt><dd>{new Date(selected.createdAt).toLocaleString()}</dd></div>{selected.cancelledAt && <div><dt>Cancelled</dt><dd>{new Date(selected.cancelledAt).toLocaleString()}</dd></div>}{selected.cancellationReason && <div className="admin-cancellation-reason"><dt>Cancellation reason</dt><dd>{selected.cancellationReason}</dd></div>}</dl>
        <section className="admin-delivery-assignment">
          <label htmlFor="order-delivery-partner">Delivery partner</label>
          <div>
            <select id="order-delivery-partner" value={selectedPartnerId} disabled={!['confirmed', 'assigned', 'ready'].includes(selected.status) || assigning} onChange={(event) => setSelectedPartnerId(event.target.value)}>
              <option value="">Select an active delivery partner</option>
              {deliveryPartners.map((partner) => <option value={partner._id} key={partner._id}>{partner.name}{partner.phone ? ` · ${partner.phone}` : ''}</option>)}
            </select>
            <button type="button" className="admin-primary-button" disabled={!selectedPartnerId || assigning || !['confirmed', 'assigned', 'ready'].includes(selected.status)} onClick={() => void assignPartner()}>{assigning ? 'Assigning…' : selected.status === 'assigned' ? 'Assign / reassign' : 'Assign delivery'}</button>
          </div>
          {!['confirmed', 'assigned', 'ready'].includes(selected.status) && <small>Assignments can only be changed before dispatch.</small>}
        </section>
        <section className="admin-delivery-history">
          <h4>Delivery progress</h4>
          {selected.statusHistory?.length ? <ol>{selected.statusHistory.map((entry, index) => <li key={`${entry.status}-${entry.changedAt}-${index}`}><b>{entry.status.replace(/_/g, ' ')}</b><time dateTime={entry.changedAt}>{new Date(entry.changedAt).toLocaleString()}</time></li>)}</ol> : <p>No status timestamps have been recorded for this order.</p>}
        </section>
        <section className="admin-delivery-history">
          <h4>Assignment history</h4>
          {selected.assignmentHistory?.length ? <ol>{selected.assignmentHistory.map((entry, index) => {
            const partnerName = typeof entry.deliveryPartner === 'object' ? entry.deliveryPartner.name : 'Delivery partner';
            const adminName = typeof entry.assignedBy === 'object' ? entry.assignedBy.name : '';
            return <li key={`${entry.assignedAt}-${index}`}><b>{partnerName}{adminName ? ` · assigned by ${adminName}` : ''}</b><time dateTime={entry.assignedAt}>{new Date(entry.assignedAt).toLocaleString()}</time></li>;
          })}</ol> : <p>No assignment changes have been recorded.</p>}
        </section>
        <div className="admin-panel-heading"><div><h4>Items</h4></div></div>
        <ul className="admin-modal-orders">{selected.items.map((item, index) => <li key={`${selected._id}-${index}`}><span>{item.image && /^https?:\/\//i.test(item.image) ? <img className="admin-order-item-image" src={item.image} alt="" loading="lazy" decoding="async" /> : null}<span>{item.quantity} × {item.name}{item.unit ? ` · ${item.unit}` : ''}<small className="admin-cell-subtitle">₹{item.price} each</small></span></span><b>₹{item.lineTotal ?? item.price * item.quantity}</b></li>)}</ul>
        <div className="admin-order-summary"><div><span>Subtotal</span><b>₹{selected.subtotal ?? selected.items.reduce((subtotal, item) => subtotal + item.price * item.quantity, 0)}</b></div>{!!selected.discount && <div><span>Discount</span><b>−₹{selected.discount}</b></div>}<div><span>Delivery charge</span><b>{selected.deliveryCharge ? `₹${selected.deliveryCharge}` : 'FREE'}</b></div><div className="admin-order-total"><span>Order total</span><b>₹{selected.total}</b></div></div>
      </section></div>}
    </AdminShell>
  );
}
