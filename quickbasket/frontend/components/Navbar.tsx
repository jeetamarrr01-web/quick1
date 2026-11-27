'use client';

import Link from 'next/link';
import { useState } from 'react';
import { homeForRole, useAuth } from '@/context/AuthContext';
import { Logo } from '@/components/Logo';
import { SearchBar } from '@/components/SearchBar';

type NavbarProps = {
  search: string;
  onSearchChange: (value: string) => void;
  cartCount: number;
  onCartClick: () => void;
};

export function Navbar({ search, onSearchChange, cartCount, onCartClick }: NavbarProps) {
  const { user, logout, loading } = useAuth();
  const [logoutError, setLogoutError] = useState('');

  async function handleLogout() {
    setLogoutError('');
    try {
      await logout();
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : 'Unable to sign out.');
    }
  }

  return (
    <>
      <div className="topline">
        FREE DELIVERY ON YOUR FIRST ORDER <span>•</span> USE CODE <b>QUICK10</b>
      </div>
      <header className="header">
        <Logo />
        <div className="location" aria-label="Delivery location">
          <b>Delivery in 10–20 minutes</b>
          <span>Home · New Delhi ▾</span>
        </div>
        <SearchBar value={search} onChange={onSearchChange} />
        <div className="account-actions">
          {loading ? <span className="account-label">Account…</span> : user ? (
            <>
              {user.role === 'customer' ? (
                <Link className="account-link" href="/orders">My orders</Link>
              ) : (
                <Link className="account-link" href={homeForRole(user.role)}>Dashboard</Link>
              )}
              <Link className="account-link" href={user.role === 'customer' ? '/account' : '/profile'}>Account</Link>
              <button className="account-button" type="button" onClick={handleLogout}>Sign out</button>
            </>
          ) : (
            <Link className="account-link" href="/login">Sign in</Link>
          )}
        </div>
        <button className="cart-button" type="button" onClick={onCartClick} aria-label={`Open cart, ${cartCount} items`}>
          <span aria-hidden="true">🛒</span> My Cart <b>{cartCount}</b>
        </button>
      </header>
      {logoutError && <p className="auth-inline-error" role="alert">{logoutError}</p>}
    </>
  );
}
