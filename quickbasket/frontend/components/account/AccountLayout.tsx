'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Logo } from '@/components/Logo';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { useAuth } from '@/context/AuthContext';
import type { UserRole } from '@/types/user';

const CUSTOMER_ROLES: UserRole[] = ['customer'];

export function AccountLayout({
  title,
  children
}: {
  title: string;
  children: ReactNode;
}) {
  return <RoleGuard roles={CUSTOMER_ROLES}><AccountLayoutContent title={title}>{children}</AccountLayoutContent></RoleGuard>;
}

function AccountLayoutContent({ title, children }: { title: string; children: ReactNode }) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [logoutError, setLogoutError] = useState('');

  async function signOut() {
    setLogoutError('');
    try {
      await logout();
      router.replace('/login');
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : 'Unable to sign out.');
    }
  }

  return (
    <main className="account-page">
      <header className="account-header">
        <Logo />
        <nav aria-label="Account navigation">
          <Link href="/">Continue shopping</Link>
          <Link href="/orders">My orders</Link>
          <button type="button" onClick={() => void signOut()}>Log out</button>
        </nav>
      </header>
      <div className="account-content">
        <div className="account-title-row"><div><p className="eyebrow">YOUR QUICKBASKET ACCOUNT</p><h1>{title}</h1></div><span className="account-role-chip">Customer</span></div>
        {logoutError && <p className="dashboard-message error" role="alert">{logoutError}</p>}
        <div className="account-layout-grid">
          <aside className="account-sidebar">
            <div className="account-identity">
              <span className="account-avatar">{user?.avatar ? <img src={user.avatar} alt="" /> : user?.name?.slice(0, 1).toUpperCase()}</span>
              <b>{user?.name}</b><span>{user?.email}</span>
            </div>
            <nav aria-label="Account settings">
              <Link href="/account" className={title === 'My Account' ? 'active' : ''}><span>⌂</span>Overview</Link>
              <Link href="/account/profile" className={title === 'Profile & security' ? 'active' : ''}><span>♙</span>Edit profile</Link>
              <Link href="/account/addresses" className={title === 'My Addresses' ? 'active' : ''}><span>⌖</span>My addresses</Link>
              <Link href="/orders" className={title === 'My Orders' ? 'active' : ''}><span>▣</span>My orders</Link>
            </nav>
          </aside>
          <section className="account-main-content">{children}</section>
        </div>
      </div>
    </main>
  );
}

export function AccountNotice({ error, success }: { error?: string; success?: string }) {
  if (!error && !success) return null;
  return <p className={`account-notice ${error ? 'error' : 'success'}`} role={error ? 'alert' : 'status'}>{error || success}</p>;
}
