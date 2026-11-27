'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useCart } from '@/hooks/useCart';
import { Navbar } from '@/components/Navbar';

export function CustomerHeader() {
  const router = useRouter();
  const cart = useCart();
  const [search, setSearch] = useState('');

  return (
    <Navbar
      search={search}
      onSearchChange={setSearch}
      cartCount={cart.count}
      onCartClick={() => router.push('/cart')}
    />
  );
}
