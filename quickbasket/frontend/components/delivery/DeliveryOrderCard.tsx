import Link from 'next/link';
import type { DeliveryOrder } from '@/types/delivery';

export function deliveryAddressText(order: DeliveryOrder) {
  const address = order.deliveryAddress;
  if (!address) return order.address;
  return [
    address.houseFlat,
    address.street,
    address.landmark,
    [address.city, address.state].filter(Boolean).join(', '),
    address.pincode
  ].filter(Boolean).join(', ') || order.address;
}

export function DeliveryOrderCard({ order, unreadCount = 0 }: { order: DeliveryOrder; unreadCount?: number }) {
  const phone = order.deliveryAddress?.phone || order.phone;
  const productCount = order.items.reduce((count, item) => count + item.quantity, 0);
  return (
    <article className="delivery-order-card">
      <div className="delivery-order-topline">
        <div><span className="delivery-order-number">Order #{order._id.slice(-7).toUpperCase()}</span><time dateTime={order.createdAt}>{new Date(order.createdAt).toLocaleString()}</time></div>
        <span className={`delivery-status status-${order.status}`}>{order.status.replace(/_/g, ' ')}</span>
      </div>
      <div className="delivery-order-summary">
        <p><b>{order.customerName}</b><span>{phone || 'No contact number on file'}</span><span>{productCount} {productCount === 1 ? 'product' : 'products'} · ₹{order.total.toLocaleString('en-IN')}</span></p>
        <p>{deliveryAddressText(order)}<span>Payment: {order.paymentMethod?.replace(/_/g, ' ') || 'not specified'} · {order.paymentStatus || 'pending'}</span></p>
      </div>
      <div className="delivery-card-actions">
        {unreadCount > 0 && <span className="delivery-chat-count" aria-label={`${unreadCount} unread chat messages`}>{unreadCount} unread messages</span>}
        <Link className="delivery-secondary-button" href={`/delivery/orders/${order._id}`}>View delivery</Link>
        {phone && <a className="delivery-call-link" href={`tel:${phone.replace(/[^\d+]/g, '')}`}>Call customer</a>}
      </div>
    </article>
  );
}
