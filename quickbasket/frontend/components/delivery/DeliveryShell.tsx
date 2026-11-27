'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { Logo } from '@/components/Logo';
import { useAuth } from '@/context/AuthContext';
import type { UserRole } from '@/types/user';

const DELIVERY_ROLES: UserRole[] = ['delivery'];

export function DeliveryShell({ children }: { children: ReactNode }) {
  return <RoleGuard roles={DELIVERY_ROLES}><DeliveryShellContent>{children}</DeliveryShellContent></RoleGuard>;
}

function DeliveryShellContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [logoutError, setLogoutError] = useState('');
  const navigation = [
    { href: '/delivery/dashboard', label: 'Dashboard' },
    { href: '/delivery/orders', label: 'My deliveries' }
  ];

  async function signOut() {
    setLogoutError('');
    try {
      await logout();
      router.replace('/');
    } catch (requestError) {
      setLogoutError(requestError instanceof Error ? requestError.message : 'Unable to sign out.');
    }
  }

  return (
    <main className="delivery-shell">
      <header className="delivery-header">
        <Logo />
        <nav className="delivery-nav" aria-label="Delivery partner navigation">
          {navigation.map((item) => {
            const active = pathname === item.href || (item.href !== '/delivery/dashboard' && pathname.startsWith(`${item.href}/`));
            return <Link href={item.href} key={item.href} aria-current={active ? 'page' : undefined}>{item.label}</Link>;
          })}
        </nav>
        <div className="delivery-account">
          <span>{user?.name}</span>
          <button type="button" onClick={() => void signOut()}>Sign out</button>
        </div>
      </header>
      <div className="delivery-main">
        {logoutError && <p className="delivery-alert error" role="alert">{logoutError}</p>}
        {children}
      </div>
    </main>
  );
}
