'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AccountLayout, AccountNotice } from '@/components/account/AccountLayout';
import { cancelMyOrder, getMyOrder } from '@/services/orders';
import type { OrderRecord } from '@/types/user';

const FLOW_STAGES = [
  { key: 'pending', title: 'Order placed', description: 'We received your order.' },
  { key: 'confirmed', title: 'Confirmed', description: 'Your order is confirmed.' },
  { key: 'assigned', title: 'Preparing', description: 'Your order is being prepared.' },
  { key: 'out_for_delivery', title: 'Out for delivery', description: 'Your order has been dispatched.' },
  { key: 'delivered', title: 'Delivered', description: 'Your order has been delivered.' }
];
const CANCELLABLE = ['pending', 'confirmed', 'assigned', 'picking', 'ready'];
const stageForStatus: Record<string, number> = {
  pending: 0,
  confirmed: 1,
  assigned: 2,
  picking: 2,
  ready: 2,
  picked_up: 3,
  out_for_delivery: 3,
  in_transit: 3,
  delivered: 4
};
const STAGE_STATUS_KEYS = [
  ['pending'],
  ['confirmed'],
  ['assigned', 'picking', 'ready'],
  ['picked_up', 'out_for_delivery', 'in_transit'],
  ['delivered']
];

function statusLabel(status: string) {
  return status.replace(/_/g, ' ');
}

function money(value: number | undefined, fallback = 0) {
  return `₹${Number.isFinite(value) ? value : fallback}`;
}

function eventDate(order: OrderRecord, stageIndex: number) {
  if (stageIndex === 0) return order.createdAt;
  const stageStatuses = STAGE_STATUS_KEYS[stageIndex];
  return order.statusHistory?.find((event) => stageStatuses.includes(event.status))?.changedAt;
}

export default function CustomerOrderDetailsPage() {
  const params = useParams<{ orderId: string }>();
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showCancellation, setShowCancellation] = useState(false);
  const [reason, setReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setOrder(await getMyOrder(params.orderId));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load order details.');
    } finally {
      setLoading(false);
    }
  }, [params.orderId]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  const progressIndex = useMemo(() => {
    if (!order) return -1;
    const effectiveStatus = order.status === 'cancelled'
      ? order.cancelledFromStatus || [...(order.statusHistory || [])].reverse().find((event) => event.status !== 'cancelled')?.status || 'pending'
      : order.status;
    return stageForStatus[effectiveStatus] ?? 0;
  }, [order]);

  async function submitCancellation() {
    if (!order || cancelling) return;
    setCancelling(true);
    setError('');
    setNotice('');
    try {
      const updated = await cancelMyOrder(order._id, reason.trim() || undefined);
      setOrder(updated);
      setShowCancellation(false);
      setNotice('Your order has been cancelled. Reserved stock has been returned to inventory.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to cancel this order.');
    } finally {
      setCancelling(false);
    }
  }

  return (
    <AccountLayout title="Order details">
      <div className="customer-order-detail-heading">
        <div><p className="eyebrow">ORDER DETAILS</p><h2>{order ? `Order #${order._id.slice(-8).toUpperCase()}` : 'Your order'}</h2></div>
        {order && order.status !== 'cancelled' && <Link className="account-secondary-button" href={`/orders/${encodeURIComponent(order._id)}/tracking`}>Track delivery</Link>}
        <Link className="account-secondary-button" href="/orders">← All orders</Link>
      </div>
      <AccountNotice error={error} success={notice} />
      {loading ? (
        <div className="customer-orders-loading" role="status"><span className="admin-spinner" /> Loading order details…</div>
      ) : !order ? (
        <div className="customer-orders-empty">
          <h3>Order not found</h3><p>This order may not exist or may belong to another account.</p>
          <Link className="account-secondary-button" href="/orders">Return to order history</Link>
        </div>
      ) : (
        <div className="customer-order-detail">
          <section className="customer-order-panel">
            <header className="customer-order-detail-status">
              <div><small>ORDER STATUS</small><b className={`customer-order-status status-${order.status}`}>{statusLabel(order.status)}</b></div>
              <p>Placed {new Date(order.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</p>
            </header>
            <OrderTimeline order={order} progressIndex={progressIndex} />
            {order.status === 'cancelled' && (
              <div className="customer-cancellation-note">
                <b>Cancelled{order.cancelledAt ? ` on ${new Date(order.cancelledAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}</b>
                {order.cancellationReason && <p>Reason: {order.cancellationReason}</p>}
              </div>
            )}
          </section>

          <section className="customer-order-panel">
            <div className="customer-order-section-title"><div><h3>Items in this order</h3><p>{order.items.reduce((sum, item) => sum + item.quantity, 0)} items</p></div></div>
            <div className="customer-order-detail-items">
              {order.items.map((item, index) => (
                <article className="customer-order-detail-item" key={`${item.productId || item.name}-${index}`}>
                  <span className="customer-detail-item-image">
                    {item.image && /^https?:\/\//i.test(item.image)
                      ? <img src={item.image} alt="" loading="lazy" decoding="async" />
                      : <span aria-hidden="true">{item.image || '🛒'}</span>}
                  </span>
                  <div><b>{item.name}</b><small>{item.unit || 'Unit not specified'} · {item.quantity} × {money(item.price)}</small></div>
                  <b>{money(item.lineTotal ?? item.price * item.quantity)}</b>
                </article>
              ))}
            </div>
            <div className="customer-order-totals">
              <div><span>Subtotal</span><b>{money(order.subtotal ?? order.items.reduce((sum, item) => sum + item.price * item.quantity, 0))}</b></div>
              {!!order.discount && <div><span>Discount</span><b className="customer-discount">−{money(order.discount)}</b></div>}
              <div><span>Delivery charge</span><b>{order.deliveryCharge ? money(order.deliveryCharge) : 'FREE'}</b></div>
              <div className="customer-order-total"><span>Total</span><b>{money(order.total)}</b></div>
            </div>
          </section>

          <section className="customer-order-panel customer-order-information">
            <div><h3>Delivery address</h3><p>{order.deliveryAddress ? (
              <>
                <b>{order.deliveryAddress.fullName || order.customerName}</b><br />
                {order.deliveryAddress.houseFlat}, {order.deliveryAddress.street}
                {order.deliveryAddress.landmark ? `, ${order.deliveryAddress.landmark}` : ''}<br />
                {order.deliveryAddress.city}, {order.deliveryAddress.state} – {order.deliveryAddress.pincode}<br />
                {order.deliveryAddress.phone || order.phone}
              </>
            ) : order.address}</p></div>
            <div><h3>Payment</h3><p>{order.paymentMethod ? statusLabel(order.paymentMethod) : 'Method not specified'}<br />Status: <b>{order.paymentStatus || 'pending'}</b></p></div>
          </section>

          {CANCELLABLE.includes(order.status) && (
            <section className="customer-cancel-order">
              {!showCancellation ? (
                <div><p>You can cancel before the order is dispatched.</p><button className="customer-cancel-button" type="button" onClick={() => { setShowCancellation(true); setNotice(''); }}>Cancel order</button></div>
              ) : (
                <div className="customer-cancel-confirm">
                  <h3>Cancel this order?</h3>
                  <p>This cannot be undone. Reserved product stock will be returned to inventory.</p>
                  <label htmlFor="cancellation-reason">Reason <span>(optional)</span></label>
                  <textarea id="cancellation-reason" maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Tell us why you are cancelling" />
                  <div><button className="customer-cancel-button" type="button" disabled={cancelling} onClick={() => void submitCancellation()}>{cancelling ? 'Cancelling…' : 'Confirm cancellation'}</button><button className="account-secondary-button" type="button" disabled={cancelling} onClick={() => setShowCancellation(false)}>Keep order</button></div>
                </div>
              )}
            </section>
          )}
          <Link className="account-back-link" href="/account">← Return to account overview</Link>
        </div>
      )}
    </AccountLayout>
  );
}

function OrderTimeline({ order, progressIndex }: { order: OrderRecord; progressIndex: number }) {
  const cancelled = order.status === 'cancelled';
  return (
    <ol className={`customer-order-timeline${cancelled ? ' is-cancelled' : ''}`} aria-label="Order progress">
      {FLOW_STAGES.map((stage, index) => {
        const complete = index < progressIndex || (index === progressIndex && cancelled);
        const current = index === progressIndex && !cancelled;
        const timestamp = eventDate(order, index);
        return (
          <li className={complete ? 'complete' : current ? 'current' : 'upcoming'} key={stage.key}>
            <span className="timeline-marker" aria-hidden="true">{complete ? '✓' : index + 1}</span>
            <div><b>{stage.title}</b><small>{stage.description}</small>{timestamp && <time dateTime={timestamp}>{new Date(timestamp).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</time>}</div>
          </li>
        );
      })}
      {cancelled && <li className="cancelled-event"><span className="timeline-marker" aria-hidden="true">×</span><div><b>Cancelled</b><small>Order cancelled before dispatch.</small>{order.cancelledAt && <time dateTime={order.cancelledAt}>{new Date(order.cancelledAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</time>}</div></li>}
    </ol>
  );
}
