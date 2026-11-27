'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CustomerHeader } from '@/components/customer/CustomerHeader';
import { Footer } from '@/components/Footer';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/hooks/useCart';
import { fetchProducts } from '@/services/api';
import type { Product } from '@/types/catalog';

function ProductImage({ image, name }: { image: string; name: string }) {
  return /^https?:\/\//i.test(image)
    ? <img src={image} alt={name} loading="lazy" decoding="async" />
    : <span aria-hidden="true">{image || '🛒'}</span>;
}

export default function CartPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const { user } = useAuth();
  const cart = useCart(products);

  useEffect(() => {
    let active = true;
    fetchProducts()
      .then((result) => {
        if (active) setProducts(result);
      })
      .catch(() => {
        if (active) setCatalogError('Product details are unavailable right now. Please try again later.');
      })
      .finally(() => {
        if (active) setCatalogLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="store-page">
      <CustomerHeader />
      <section className="store-content cart-page-content">
        <div className="store-page-heading">
          <div><p className="eyebrow">YOUR QUICKBASKET</p><h1>Your basket</h1></div>
          <Link className="text-link" href="/">Continue shopping</Link>
        </div>
        {(cart.error || catalogError) && <p className="store-alert" role="alert">{cart.error || catalogError}</p>}
        {cart.loading || catalogLoading ? (
          <div className="store-loading" role="status">Loading your basket…</div>
        ) : cart.lines.length === 0 ? (
          <div className="store-empty">
            <span aria-hidden="true">🛒</span>
            <h2>Your basket is empty</h2>
            <p>Add fresh groceries and everyday essentials to get started.</p>
            <Link className="primary-link-button" href="/">Browse products</Link>
          </div>
        ) : (
          <div className="cart-layout">
            <section className="cart-lines" aria-label="Items in your basket">
              {cart.lines.map((line) => (
                <article className={`cart-line${line.available ? '' : ' unavailable'}`} key={line.productId}>
                  <div className="cart-line-image"><ProductImage image={line.image} name={line.name} /></div>
                  <div className="cart-line-info">
                    <h2>{line.name}</h2>
                    <p>{line.unit || 'Unit not specified'} · {line.available ? `₹${line.price} each` : 'Currently unavailable'}</p>
                    {!line.available && <small className="store-error">Remove this item or reduce the quantity to continue.</small>}
                    {line.available && line.originalPrice > line.price && <small className="store-saving">You save ₹{(line.originalPrice - line.price) * line.quantity}</small>}
                  </div>
                  <div className="cart-line-controls">
                    <div className="quantity" aria-label={`${line.quantity} ${line.name} in cart`}>
                      <button type="button" aria-label={`Decrease ${line.name} quantity`} disabled={line.quantity <= 1} onClick={() => void cart.setQuantity(line.productId, line.quantity - 1)}>−</button>
                      <b>{line.quantity}</b>
                      <button type="button" aria-label={`Increase ${line.name} quantity`} disabled={!line.available || line.quantity >= line.maximumQuantity} onClick={() => void cart.setQuantity(line.productId, line.quantity + 1)}>+</button>
                    </div>
                    <button className="remove-line" type="button" onClick={() => void cart.removeItem(line.productId)}>Remove</button>
                  </div>
                  <b className="cart-line-total">{line.available ? `₹${line.lineTotal}` : '—'}</b>
                </article>
              ))}
              <button className="clear-cart-button" type="button" onClick={() => void cart.clear()}>Clear basket</button>
            </section>
            <aside className="cart-summary">
              <h2>Order summary</h2>
              <div><span>Subtotal</span><b>₹{cart.subtotal}</b></div>
              {cart.discount > 0 && <div><span>Discount</span><b className="store-saving">−₹{cart.discount}</b></div>}
              <div><span>Delivery</span><b>{user?.role === 'customer' ? (cart.deliveryCharge ? `₹${cart.deliveryCharge}` : 'FREE') : 'Calculated at checkout'}</b></div>
              <div className="cart-summary-total"><span>{user?.role === 'customer' ? 'Total' : 'Estimated total'}</span><b>₹{cart.total}</b></div>
              {user?.role !== 'customer' && <p>Delivery charges are confirmed after you sign in.</p>}
              <Link className="primary-link-button full-width" href={cart.count ? '/checkout' : '/'}>Proceed to checkout</Link>
              <p>Prices and stock are revalidated before your order is placed.</p>
            </aside>
          </div>
        )}
      </section>
      <Footer />
    </main>
  );
}
