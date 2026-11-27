'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AccountLayout, AccountNotice } from '@/components/account/AccountLayout';
import { ChatLauncher } from '@/components/chat/ChatLauncher';
import { CUSTOMER_TRACKING_POLL_INTERVAL_MS } from '@/constants/deliveryTracking';
import { ApiError } from '@/services/api';
import { getMyOrderTracking } from '@/services/orders';
import type { CustomerOrderTracking } from '@/types/user';

const TERMINAL_STATUSES = ['delivered', 'cancelled'];

function statusLabel(status: string) {
  return status.replace(/_/g, ' ');
}

function displayTime(value: string) {
  return new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export default function CustomerOrderTrackingPage() {
  const params = useParams<{ orderId: string }>();
  const [tracking, setTracking] = useState<CustomerOrderTracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    let controller: AbortController | null = null;
    let failures = 0;
    let terminal = false;
    let accessEnded = false;

    async function refresh() {
      if (!active || document.hidden || controller || terminal || accessEnded) return;
      const requestController = new AbortController();
      controller = requestController;
      try {
        const result = await getMyOrderTracking(params.orderId, requestController.signal);
        if (!active) return;
        setTracking(result);
        setError('');
        setLoading(false);
        failures = 0;
        terminal = TERMINAL_STATUSES.includes(result.order.status);
      } catch (requestError) {
        if (!active || requestController.signal.aborted) return;
        setError(requestError instanceof Error ? requestError.message : 'Unable to refresh delivery tracking.');
        setLoading(false);
        if (requestError instanceof ApiError && [401, 403, 404].includes(requestError.status)) {
          accessEnded = true;
        } else {
          failures += 1;
        }
      } finally {
        const requestIsCurrent = controller === requestController;
        if (requestIsCurrent) controller = null;
        if (requestIsCurrent && active && !document.hidden && !terminal && !accessEnded) {
          const delay = failures
            ? Math.min(CUSTOMER_TRACKING_POLL_INTERVAL_MS * (2 ** Math.min(failures - 1, 4)), 60000)
            : CUSTOMER_TRACKING_POLL_INTERVAL_MS;
          timer = window.setTimeout(() => void refresh(), delay);
        }
      }
    }

    function onVisibilityChange() {
      if (document.hidden) {
        if (timer !== undefined) window.clearTimeout(timer);
        timer = undefined;
        controller?.abort();
        controller = null;
        return;
      }
      void refresh();
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    if (!document.hidden) void refresh();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
      controller?.abort();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [params.orderId]);

  const order = tracking?.order;

  return (
    <AccountLayout title="Track order">
      <div className="customer-order-detail-heading">
        <div>
          <p className="eyebrow">DELIVERY TRACKING</p>
          <h2>{order ? `Order #${order._id.slice(-8).toUpperCase()}` : 'Your order'}</h2>
        </div>
        <Link className="account-secondary-button" href={`/orders/${encodeURIComponent(params.orderId)}`}>Order details</Link>
      </div>
      <AccountNotice error={error} />
      {loading ? (
        <div className="customer-orders-loading" role="status"><span className="admin-spinner" /> Loading delivery tracking…</div>
      ) : !order ? (
        <div className="customer-orders-empty">
          <h3>Tracking unavailable</h3>
          <p>This order may not exist or may belong to another account.</p>
          <Link className="account-secondary-button" href="/orders">Return to my orders</Link>
        </div>
      ) : (
        <div className="customer-tracking-content">
          <section className="customer-order-panel customer-tracking-status">
            <div>
              <small>CURRENT ORDER STATUS</small>
              <b className={`customer-order-status status-${order.status}`}>{statusLabel(order.status)}</b>
            </div>
            <p>Placed {displayTime(order.createdAt)}</p>
          </section>

          <section className="customer-order-panel">
            <div className="customer-order-section-title">
              <div><h3>Delivery partner</h3><p>{order.deliveryPartner?.name || 'A delivery partner has not been assigned yet.'}</p></div>
            </div>
            <div className="customer-live-location" aria-live="polite">
              <h4>Latest location update</h4>
              {tracking?.location ? (
                <>
                  <p>Last shared {displayTime(tracking.location.recordedAt)}</p>
                  <dl>
                    <div><dt>Latitude</dt><dd>{tracking.location.latitude.toFixed(5)}</dd></div>
                    <div><dt>Longitude</dt><dd>{tracking.location.longitude.toFixed(5)}</dd></div>
                  </dl>
                  <small>This is the latest location reported by the delivery partner's device. No route or arrival time is available.</small>
                </>
              ) : TERMINAL_STATUSES.includes(order.status) ? (
                <p>Live location is no longer available because this order is {statusLabel(order.status)}.</p>
              ) : ['picked_up', 'out_for_delivery', 'in_transit'].includes(order.status) ? (
                <p>No location has been shared yet. This page refreshes while it remains open and visible.</p>
              ) : (
                <p>Location sharing is available after the order is dispatched.</p>
              )}
            </div>
          </section>
          {order.deliveryPartner && <ChatLauncher
            orderId={order._id}
            role="customer"
            participantName={order.deliveryPartner.name}
            closed={TERMINAL_STATUSES.includes(order.status)}
          />}

          <section className="customer-order-panel customer-order-information">
            <div>
              <h3>Delivery address</h3>
              <p>{order.deliveryAddress ? (
                <>
                  <b>{order.deliveryAddress.fullName}</b><br />
                  {order.deliveryAddress.houseFlat}, {order.deliveryAddress.street}
                  {order.deliveryAddress.landmark ? `, ${order.deliveryAddress.landmark}` : ''}<br />
                  {order.deliveryAddress.city}, {order.deliveryAddress.state} – {order.deliveryAddress.pincode}
                </>
              ) : order.address}</p>
            </div>
          </section>

          <section className="customer-order-panel">
            <div className="customer-order-section-title"><div><h3>Order updates</h3><p>Only recorded status changes are shown.</p></div></div>
            {order.statusHistory.length ? (
              <ol className="customer-tracking-timeline">
                {order.statusHistory.map((event, index) => (
                  <li key={`${event.status}-${event.changedAt}-${index}`}>
                    <span aria-hidden="true" />
                    <div><b>{statusLabel(event.status)}</b><time dateTime={event.changedAt}>{displayTime(event.changedAt)}</time></div>
                  </li>
                ))}
              </ol>
            ) : <p className="customer-tracking-empty">No order status timestamps are recorded yet.</p>}
          </section>

          <p className="customer-tracking-refresh">Tracking refreshes every 10 seconds while this page is visible. It pauses in background tabs.</p>
          <Link className="account-back-link" href="/orders">← Return to my orders</Link>
        </div>
      )}
    </AccountLayout>
  );
}
