'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { CustomerHeader } from '@/components/customer/CustomerHeader';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/hooks/useCart';
import { getAddresses } from '@/services/account';
import { createOrder } from '@/services/api';
import type { DeliveryAddress } from '@/types/address';

function makeCheckoutKey() {
  if (typeof window !== 'undefined' && window.crypto?.randomUUID) return window.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export default function CheckoutPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const cart = useCart();
  const [addresses, setAddresses] = useState<DeliveryAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [addressLoading, setAddressLoading] = useState(true);
  const [addressError, setAddressError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const busyRef = useRef(false);
  const checkoutKey = useRef('');

  useEffect(() => {
    if (authLoading || user?.role !== 'customer') {
      setAddressLoading(false);
      return;
    }
    setAddressLoading(true);
    setAddressError('');
    let active = true;
    getAddresses()
      .then((result) => {
        if (!active) return;
        setAddresses(result);
        setSelectedAddressId(result.find((address) => address.isDefault)?._id || result[0]?._id || '');
      })
      .catch((requestError: unknown) => {
        if (active) setAddressError(requestError instanceof Error ? requestError.message : 'Unable to load your saved addresses.');
      })
      .finally(() => {
        if (active) setAddressLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, user?.id, user?.role]);

  function signInForCheckout() {
    try {
      window.sessionStorage.setItem('quickbasket_auth_redirect', '/checkout');
    } catch {
      setError('Unable to save the checkout redirect. Sign in, then return to your basket.');
    }
    router.push('/login');
  }

  async function placeOrder() {
    if (busyRef.current) return;
    if (!selectedAddressId || !cart.lines.length || cart.lines.some((line) => !line.available)) {
      setError('Choose a saved address and resolve unavailable cart items before placing your order.');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      if (!checkoutKey.current) checkoutKey.current = makeCheckoutKey();
      const result = await createOrder({ addressId: selectedAddressId, checkoutKey: checkoutKey.current });
      await cart.refresh();
      router.replace(`/order-success/${result.order._id}${result.cartCleared ? '' : '?cartCleared=false'}`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to place your order. Your basket has been kept.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const hasUnavailableItems = cart.lines.some((line) => !line.available);
  const canCheckout = user?.role === 'customer' && !cart.loading && cart.lines.length > 0
    && !hasUnavailableItems && !!selectedAddressId && !addressLoading;

  return (
    <main className="store-page">
      <CustomerHeader />
      <section className="store-content checkout-page-content">
        <div className="store-page-heading">
          <div><p className="eyebrow">ALMOST THERE</p><h1>Checkout</h1></div>
          <Link className="text-link" href="/cart">← Back to basket</Link>
        </div>
        {authLoading ? <div className="store-loading" role="status">Checking your account…</div> : !user ? (
          <div className="store-empty">
            <h2>Sign in to place your order</h2>
            <p>Your guest basket will be safely merged into your account after sign-in.</p>
            <button className="primary-link-button" type="button" onClick={signInForCheckout}>Sign in to continue</button>
          </div>
        ) : user.role !== 'customer' ? (
          <div className="store-empty"><h2>Customer account required</h2><p>Only customer accounts can place grocery orders.</p><Link className="primary-link-button" href="/">Return to store</Link></div>
        ) : cart.loading || addressLoading ? (
          <div className="store-loading" role="status">Preparing your checkout…</div>
        ) : cart.lines.length === 0 ? (
          <div className="store-empty"><h2>Your basket is empty</h2><p>Add groceries before continuing to checkout.</p><Link className="primary-link-button" href="/">Browse products</Link></div>
        ) : (
          <div className="checkout-layout">
            <div className="checkout-main">
              <section className="checkout-panel">
                <div className="checkout-panel-title"><span>1</span><div><h2>Delivery address</h2><p>Choose an address saved to your account.</p></div></div>
                {addressError && <p className="store-alert" role="alert">{addressError}</p>}
                {!addresses.length ? (
                  <div className="address-needed">
                    <p>You do not have a saved delivery address yet. Add one before placing this order.</p>
                    <Link className="text-link" href="/account/addresses">Manage delivery addresses →</Link>
                  </div>
                ) : (
                  <div className="checkout-address-list" role="radiogroup" aria-label="Saved delivery address">
                    {addresses.map((address) => (
                      <label className={`checkout-address-card${selectedAddressId === address._id ? ' selected' : ''}`} key={address._id}>
                        <input
                          type="radio"
                          name="addressId"
                          value={address._id}
                          checked={selectedAddressId === address._id}
                          onChange={() => { setSelectedAddressId(address._id); setConfirming(false); }}
                        />
                        <span className="checkout-address-details">
                          <b>{address.type.toUpperCase()}{address.isDefault && <em>DEFAULT</em>}</b>
                          <span>{address.fullName} · {address.phone}</span>
                          <span>{address.houseFlat}, {address.street}{address.landmark ? `, ${address.landmark}` : ''}</span>
                          <span>{address.city}, {address.state} – {address.pincode}</span>
                        </span>
                      </label>
                    ))}
                    <Link className="text-link" href="/account/addresses">Add or manage addresses →</Link>
                  </div>
                )}
              </section>

              <section className="checkout-panel">
                <div className="checkout-panel-title"><span>2</span><div><h2>Review your groceries</h2><p>Prices and stock are checked again when you place the order.</p></div></div>
                <div className="checkout-review-items">
                  {cart.lines.map((line) => (
                    <div className={`checkout-review-item${line.available ? '' : ' unavailable'}`} key={line.productId}>
                      <span className="checkout-review-image">
                        {/^(https?:\/\/)/i.test(line.image) ? <img src={line.image} alt="" loading="lazy" decoding="async" /> : line.image || '🛒'}
                      </span>
                      <span><b>{line.quantity} × {line.name}</b><small>{line.unit || 'Unit not specified'}{!line.available ? ' · Unavailable' : ''}</small></span>
                      <b>{line.available ? `₹${line.lineTotal}` : 'Unavailable'}</b>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <aside className="checkout-summary">
              <h2>Payment summary</h2>
              <div><span>Subtotal</span><b>₹{cart.subtotal}</b></div>
              {cart.discount > 0 && <div><span>Discount</span><b className="store-saving">−₹{cart.discount}</b></div>}
              <div><span>Delivery</span><b>{cart.deliveryCharge ? `₹${cart.deliveryCharge}` : 'FREE'}</b></div>
              <div className="cart-summary-total"><span>Total</span><b>₹{cart.total}</b></div>
              <p className="payment-note">No online payment is taken here. Payment remains pending until a supported payment method is added.</p>
              {error && <p className="store-alert" role="alert">{error}</p>}
              {cart.error && <p className="store-alert" role="alert">{cart.error}</p>}
              {!confirming ? (
                <button className="primary-link-button full-width" type="button" disabled={!canCheckout} onClick={() => { setError(''); setConfirming(true); }}>
                  Review and place order
                </button>
              ) : (
                <div className="place-order-confirmation" role="group" aria-label="Confirm order">
                  <b>Confirm this order?</b>
                  <p>Your selected address and current total will be used. You can still go back to change either.</p>
                  <button className="primary-link-button full-width" type="button" disabled={!canCheckout || busy} onClick={() => void placeOrder()}>
                    {busy ? 'Placing order…' : `Confirm and place order · ₹${cart.total}`}
                  </button>
                  <button className="secondary-button full-width" type="button" disabled={busy} onClick={() => setConfirming(false)}>Go back</button>
                </div>
              )}
            </aside>
          </div>
        )}
      </section>
    </main>
  );
}
