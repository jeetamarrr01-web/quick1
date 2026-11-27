'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AccountLayout, AccountNotice } from '@/components/account/AccountLayout';
import { getMyOrders } from '@/services/orders';
import type { OrderRecord } from '@/types/user';

const PAGE_SIZE = 10;

export default function CustomerOrdersPage() {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const loadPage = useCallback(async (requestedPage: number, append: boolean) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError('');
    try {
      const result = await getMyOrders(requestedPage, PAGE_SIZE);
      setOrders((current) => append ? [...current, ...result.orders] : result.orders);
      setPage(result.pagination.page);
      setPages(result.pagination.pages);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load your orders.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    void loadPage(1, false);
  }, [loadPage]);

  return (
    <AccountLayout title="My Orders">
      <div className="customer-orders-heading">
        <div><p className="eyebrow">YOUR QUICKBASKET ACCOUNT</p><h2>Order history</h2><p>Review your purchases and delivery progress.</p></div>
        <Link className="account-secondary-button" href="/account">Account overview</Link>
      </div>
      <AccountNotice error={error} />

      {loading ? (
        <div className="customer-orders-loading" role="status"><span className="admin-spinner" /> Loading your orders…</div>
      ) : orders.length ? (
        <>
          <div className="customer-order-list">
            {orders.map((order) => {
              const productCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
              const thumbnails = order.items.filter((item) => item.image).slice(0, 4);
              return (
                <article className="customer-order-card" key={order._id}>
                  <header className="customer-order-card-header">
                    <div><small>ORDER</small><b>#{order._id.slice(-8).toUpperCase()}</b></div>
                    <span className={`customer-order-status status-${order.status}`}>{order.status.replace(/_/g, ' ')}</span>
                  </header>
                  <div className="customer-order-card-meta">
                    <span>{new Date(order.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                    <span>{productCount} {productCount === 1 ? 'item' : 'items'}</span>
                    <b>₹{order.total}</b>
                  </div>
                  <div className="customer-order-card-content">
                    <div className="customer-order-thumbnails" aria-label={`${thumbnails.length} product thumbnails`}>
                      {thumbnails.length ? thumbnails.map((item, index) => (
                        <span key={`${item.productId || item.name}-${index}`}>
                          <img src={item.image} alt="" loading="lazy" decoding="async" />
                        </span>
                      )) : order.items.slice(0, 3).map((item, index) => (
                        <span className="customer-order-placeholder" key={`${item.name}-${index}`} aria-hidden="true">🛒</span>
                      ))}
                    </div>
                    <p>{order.items.slice(0, 3).map((item) => `${item.quantity} × ${item.name}`).join(' · ')}{order.items.length > 3 ? ` · +${order.items.length - 3} more` : ''}</p>
                  </div>
                  <footer className="customer-order-card-footer">
                    <span>Payment: {order.paymentStatus || 'pending'}{order.paymentMethod ? ` · ${order.paymentMethod.replace(/_/g, ' ')}` : ''}</span>
                    <Link href={`/orders/${order._id}`}>View details <span aria-hidden="true">→</span></Link>
                  </footer>
                </article>
              );
            })}
          </div>
          {page < pages && <button className="account-secondary-button customer-load-more" type="button" disabled={loadingMore} onClick={() => void loadPage(page + 1, true)}>{loadingMore ? 'Loading…' : 'Load more orders'}</button>}
        </>
      ) : error ? (
        <div className="customer-orders-empty"><p>We couldn’t load your order history.</p><button className="account-secondary-button" type="button" onClick={() => void loadPage(1, false)}>Try again</button></div>
      ) : (
        <div className="customer-orders-empty">
          <span aria-hidden="true">🧺</span><h3>No orders yet</h3>
          <p>Your completed checkouts will appear here with their delivery progress.</p>
          <Link className="account-primary-button" href="/">Continue shopping</Link>
        </div>
      )}
      <Link className="account-back-link" href="/account">← Return to account overview</Link>
    </AccountLayout>
  );
}
