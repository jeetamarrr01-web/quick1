'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CategoryFilters } from '@/components/CategoryFilters';
import { EmptyState } from '@/components/EmptyState';
import { Footer } from '@/components/Footer';
import { Navbar } from '@/components/Navbar';
import { ProductCard } from '@/components/ProductCard';
import { SectionHeading } from '@/components/SectionHeading';
import { categories as defaultCategories, fallbackProducts } from '@/constants/catalog';
import { useCart } from '@/hooks/useCart';
import { fetchCategories, fetchProducts } from '@/services/api';
import type { Product } from '@/types/catalog';

export default function Home() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>(fallbackProducts);
  const [categoryOptions, setCategoryOptions] = useState(defaultCategories);
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [catalogNotice, setCatalogNotice] = useState('');
  const cart = useCart(products);

  useEffect(() => {
    let active = true;

    fetchCategories()
      .then((data) => {
        if (active && data.length > 1) setCategoryOptions(data);
      })
      .catch(() => {
        if (active) setCategoryOptions(defaultCategories);
      });

    fetchProducts()
      .then((data) => {
        if (active && data.length) setProducts(data);
      })
      .catch(() => {
        if (active) setCatalogNotice('The store API is unavailable. Showing sample products instead.');
      });

    return () => {
      active = false;
    };
  }, []);

  const filteredProducts = useMemo(
    () => products.filter((product) =>
      (category === 'All' || product.category === category)
      && product.name.toLowerCase().includes(search.toLowerCase()),
    ),
    [products, category, search],
  );

  return (
    <main>
      <Navbar
        search={search}
        onSearchChange={setSearch}
        cartCount={cart.count}
        onCartClick={() => router.push('/cart')}
      />

      <section className="hero">
        <div>
          <p className="eyebrow">YOUR DAILY NEEDS, DELIVERED</p>
          <h1>Good food.<br /><span>Great mood.</span></h1>
          <p className="hero-copy">Fresh groceries and everyday essentials, right at your doorstep in minutes.</p>
          <button
            className="dark-button"
            type="button"
            onClick={() => document.getElementById('shop')?.scrollIntoView({ behavior: 'smooth' })}
          >
            Shop now <span aria-hidden="true">→</span>
          </button>
          <div className="trust">
            <span>✓ Fresh picks</span>
            <span>✓ Great prices</span>
            <span>✓ Super fast</span>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="sun" />
          <div className="bag">🛍️</div>
          <div className="fruit fruit-one">🍊</div>
          <div className="fruit fruit-two">🥑</div>
          <div className="float-tag">Freshness at your door ✨</div>
        </div>
      </section>

      <section className="perks" aria-label="QuickBasket benefits">
        <div><span aria-hidden="true">⚡</span><p><b>10–20 min delivery</b><small>Lightning fast, always</small></p></div>
        <div><span aria-hidden="true">🥬</span><p><b>Farm fresh quality</b><small>Handpicked for you</small></p></div>
        <div><span aria-hidden="true">💚</span><p><b>Everyday low prices</b><small>More value in every cart</small></p></div>
      </section>

      <section className="shop" id="shop">
        <SectionHeading eyebrow="THE GOOD STUFF" title="Shop by category" detail={`${filteredProducts.length} products`} />
        <CategoryFilters selected={category} onSelect={setCategory} categories={categoryOptions} />
        {catalogNotice && <p className="catalog-notice" role="status">{catalogNotice}</p>}
        {cart.error && <p className="catalog-notice" role="alert">{cart.error}</p>}
        {filteredProducts.length ? (
          <div className="product-grid">
            {filteredProducts.map((product) => (
              <ProductCard
                key={product._id}
                product={product}
                quantity={cart.items[product._id] || 0}
                onAdd={() => cart.add(product._id)}
                onRemove={() => cart.remove(product._id)}
              />
            ))}
          </div>
        ) : (
          <EmptyState title="No products found." description="Try another search or category." />
        )}
      </section>

      <Footer />
    </main>
  );
}
