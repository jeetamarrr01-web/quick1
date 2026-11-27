'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CustomerHeader } from '@/components/customer/CustomerHeader';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/services/api';

type OrderDetails = {
  _id: string;
  status: string;
  paymentStatus: string;
  address: string;
  total: number;
  items: Array<{ name: string; quantity: number; lineTotal?: number; price: number }>;
  createdAt: string;
};

export default function OrderSuccessPage() {
  const params = useParams<{ orderId: string }>();
  const { user, loading: authLoading } = useAuth();
  const [order, setOrder] = useState<OrderDetails | null>(null);
  const [error, setError] = useState('');
  const [cartCleared, setCartCleared] = useState(true);

  useEffect(() => {
    setCartCleared(new URLSearchParams(window.location.search).get('cartCleared') !== 'false');
  }, []);

  useEffect(() => {
    if (authLoading || user?.role !== 'customer' || !params.orderId) return;
    apiRequest<{ order: OrderDetails }>(`/api/orders/${encodeURIComponent(params.orderId)}`)
      .then((result) => setOrder(result.order))
      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Unable to load order details.'));
  }, [authLoading, params.orderId, user?.role]);

  return (
    <main className="store-page">
      <CustomerHeader />
      <section className="order-success-content">
        {authLoading ? <div className="store-loading" role="status">Checking your account…</div> : user?.role !== 'customer' ? (
          <div className="store-empty"><h2>Sign in to view this order</h2><p>Order details are private to the customer who placed the order.</p><Link className="primary-link-button" href="/login">Sign in</Link></div>
        ) : error ? <div className="store-alert" role="alert">{error}</div> : !order ? (
          <div className="store-loading" role="status">Loading your order confirmation…</div>
        ) : (
          <article className="order-success-card">
            <div className="order-success-icon" aria-hidden="true">✓</div>
            <p className="eyebrow">ORDER RECEIVED</p>
            <h1>Thank you, {user?.name}!</h1>
            <p>Your order has been created. Payment status is <b>{order.paymentStatus}</b>.</p>
            {!cartCleared && <p className="store-alert" role="status">Your order is safe. Refresh your basket if it still shows these items.</p>}
            <div className="order-success-meta"><span>Order ID</span><b>{order._id}</b></div>
            <div className="order-success-meta"><span>Status</span><b className="capitalize">{order.status.replace(/_/g, ' ')}</b></div>
            <div className="order-success-meta"><span>Delivering to</span><b>{order.address}</b></div>
            <div className="checkout-review-items">
              {order.items.map((item, index) => (
                <div className="checkout-review-item" key={`${item.name}-${index}`}>
                  <span><b>{item.quantity} × {item.name}</b></span>
                  <b>₹{item.lineTotal ?? item.price * item.quantity}</b>
                </div>
              ))}
            </div>
            <div className="order-success-total"><span>Total</span><b>₹{order.total}</b></div>
            <div className="order-success-actions">
              <Link className="primary-link-button" href="/orders">View my orders</Link>
              <Link className="secondary-button" href="/">Continue shopping</Link>
            </div>
          </article>
        )}
      </section>
    </main>
  );
}
