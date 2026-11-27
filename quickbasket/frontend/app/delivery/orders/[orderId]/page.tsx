'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { DeliveryShell } from '@/components/delivery/DeliveryShell';
import { deliveryAddressText } from '@/components/delivery/DeliveryOrderCard';
import { DeliveryLocationSharing } from '@/components/delivery/DeliveryLocationSharing';
import { ChatLauncher } from '@/components/chat/ChatLauncher';
import { getDeliveryOrder, updateDeliveryOrderStatus } from '@/services/delivery';
import type { DeliveryOrder } from '@/types/delivery';

const NEXT_STATUS: Record<string, string> = {
  assigned: 'out_for_delivery',
  confirmed: 'picked_up',
  picking: 'picked_up',
  ready: 'picked_up',
  picked_up: 'in_transit',
  out_for_delivery: 'delivered',
  in_transit: 'delivered'
};

const STATUS_LABELS: Record<string, string> = {
  assigned: 'Out for delivery',
  confirmed: 'Picked up',
  picking: 'Picked up',
  ready: 'Picked up',
  picked_up: 'In transit',
  out_for_delivery: 'Delivered',
  in_transit: 'Delivered'
};

function isRemoteImage(image?: string) {
  return Boolean(image && /^https?:\/\//i.test(image));
}

export default function DeliveryOrderDetails() {
  const params = useParams<{ orderId: string }>();
  const orderId = params.orderId;
  const [order, setOrder] = useState<DeliveryOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await getDeliveryOrder(orderId);
      setOrder(result.order);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load this delivery.');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => { void loadOrder(); }, [loadOrder]);

  async function advanceStatus() {
    if (!order) return;
    const nextStatus = NEXT_STATUS[order.status];
    if (!nextStatus) return;
    if (nextStatus === 'delivered'
      && !window.confirm('Confirm that the recipient has received this order and the delivery is complete.')) return;
    setUpdating(true);
    setError('');
    setMessage('');
    try {
      const result = await updateDeliveryOrderStatus(order._id, nextStatus);
      setOrder(result.order);
      setMessage(nextStatus === 'delivered' ? 'Delivery completion recorded.' : `Order marked ${nextStatus.replace(/_/g, ' ')}.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to update this delivery.');
    } finally {
      setUpdating(false);
    }
  }

  const phone = order?.deliveryAddress?.phone || order?.phone;

  return (
    <DeliveryShell>
      <p className="delivery-back-link"><Link href="/delivery/orders">← Back to deliveries</Link></p>
      {loading ? <div className="delivery-loading" role="status">Loading delivery details…</div> : error && !order ? (
        <div className="delivery-empty"><h1>Delivery unavailable</h1><p role="alert">{error}</p><Link className="delivery-secondary-button" href="/delivery/orders">Return to my deliveries</Link></div>
      ) : order ? (
        <article className="delivery-detail">
          <header className="delivery-detail-heading">
            <div><p className="eyebrow">DELIVERY DETAILS</p><h1>Order #{order._id.slice(-7).toUpperCase()}</h1><p>Placed {new Date(order.createdAt).toLocaleString()}</p></div>
            <span className={`delivery-status status-${order.status}`}>{order.status.replace(/_/g, ' ')}</span>
          </header>
          {error && <p className="delivery-alert error" role="alert">{error}</p>}
          {message && <p className="delivery-alert success" role="status">{message}</p>}
          <section className="delivery-detail-grid">
            <div className="delivery-panel">
              <h2>Customer</h2>
              <p><b>{order.customerName}</b></p>
              {phone && <p>{phone}</p>}
              {phone && <a className="delivery-primary-button" href={`tel:${phone.replace(/[^\d+]/g, '')}`}>Call customer</a>}
            </div>
            <div className="delivery-panel">
              <h2>Delivery address</h2>
              <p>{deliveryAddressText(order)}</p>
              {order.deliveryAddress?.fullName && <p>Deliver to: {order.deliveryAddress.fullName}</p>}
              <h3>Delivery instructions</h3>
              <p>No delivery instructions are recorded for this order.</p>
            </div>
          </section>
          <ChatLauncher
            orderId={order._id}
            role="delivery"
            participantName={order.customerName}
            closed={['delivered', 'cancelled'].includes(order.status)}
          />
          <section className="delivery-panel">
            <div className="delivery-section-heading"><div><h2>Items</h2><p>{order.items.reduce((count, item) => count + item.quantity, 0)} products in this order</p></div></div>
            <ul className="delivery-items">
              {order.items.map((item, index) => <li key={`${order._id}-${index}`}>
                <span className="delivery-item-image">{isRemoteImage(item.image) ? <img src={item.image} alt="" loading="lazy" decoding="async" /> : <span aria-hidden="true">{item.image || '🧺'}</span>}</span>
                <span className="delivery-item-name"><b>{item.name}</b><small>{item.quantity} × ₹{item.price.toLocaleString('en-IN')}{item.unit ? ` · ${item.unit}` : ''}</small></span>
                <b>₹{(item.lineTotal ?? item.price * item.quantity).toLocaleString('en-IN')}</b>
              </li>)}
            </ul>
            <div className="delivery-total"><span>Total to collect / order total</span><b>₹{order.total.toLocaleString('en-IN')}</b></div>
            <div className="delivery-payment"><span>Payment method</span><b>{order.paymentMethod?.replace(/_/g, ' ') || 'Not specified'}</b><span>Payment status</span><b>{order.paymentStatus || 'pending'}</b></div>
          </section>
          <section className="delivery-panel">
            <div className="delivery-section-heading"><div><h2>Status history</h2><p>Recorded updates for this order.</p></div></div>
            {order.statusHistory?.length ? <ol className="delivery-history">{order.statusHistory.map((entry, index) => <li key={`${entry.status}-${entry.changedAt}-${index}`}><span className="delivery-history-dot" /><div><b>{entry.status.replace(/_/g, ' ')}</b><time dateTime={entry.changedAt}>{new Date(entry.changedAt).toLocaleString()}</time></div></li>)}</ol> : <p className="delivery-history-empty">No status update timestamps are recorded yet.</p>}
          </section>
          <DeliveryLocationSharing orderId={order._id} status={order.status} />
          {NEXT_STATUS[order.status] && <div className="delivery-update-bar">
            <p>Next step: <b>{STATUS_LABELS[order.status]}</b></p>
            <button type="button" className="delivery-primary-button" disabled={updating} onClick={() => void advanceStatus()}>
              {updating ? 'Updating…' : `Mark ${STATUS_LABELS[order.status]}`}
            </button>
            {NEXT_STATUS[order.status] === 'delivered' && <small>Confirm the recipient has accepted the order to complete delivery.</small>}
          </div>}
        </article>
      ) : null}
    </DeliveryShell>
  );
}
