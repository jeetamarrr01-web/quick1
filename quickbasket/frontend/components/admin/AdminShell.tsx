'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Logo } from '@/components/Logo';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { useAuth } from '@/context/AuthContext';
import type { UserRole } from '@/types/user';

const ADMIN_ROLES: UserRole[] = ['admin'];
const NAV_ITEMS = [
  { label: 'Dashboard', href: '/admin/dashboard', icon: '▦' },
  { label: 'Products', href: '/admin/products', icon: '◫' },
  { label: 'Categories', href: '/admin/categories', icon: '◇' },
  { label: 'Inventory', href: '/admin/inventory', icon: '▤' },
  { label: 'Orders', href: '/admin/orders', icon: '▣' },
  { label: 'Customers', href: '/admin/customers', icon: '♙' },
  { label: 'Delivery Partners', href: '/admin/delivery-partners', icon: '➜' },
  { label: 'Analytics', href: '/admin/dashboard#sales-overview', icon: '▥' },
  { label: 'Settings', href: '/profile', icon: '⚙' }
];

export function AdminShell({
  title,
  children,
  notifications = 0
}: {
  title: string;
  children: ReactNode;
  notifications?: number;
}) {
  return (
    <RoleGuard roles={ADMIN_ROLES}>
      <AdminShellContent title={title} notifications={notifications}>{children}</AdminShellContent>
    </RoleGuard>
  );
}

function AdminShellContent({
  title,
  children,
  notifications
}: {
  title: string;
  children: ReactNode;
  notifications: number;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [logoutError, setLogoutError] = useState('');

  async function signOut() {
    setLogoutError('');
    try {
      await logout();
      router.replace('/');
    } catch (requestError) {
      setLogoutError(requestError instanceof Error ? requestError.message : 'Unable to sign out.');
    }
  }

  function searchProducts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const search = String(form.get('search') || '').trim();
    router.push(`/admin/products${search ? `?search=${encodeURIComponent(search)}` : ''}`);
  }

  return (
    <div className="admin-layout">
      {sidebarOpen && <button className="admin-sidebar-scrim" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className={`admin-sidebar${sidebarOpen ? ' is-open' : ''}`}>
        <div className="admin-brand"><Logo /><span>ADMIN</span></div>
        <p className="admin-nav-label">WORKSPACE</p>
        <nav aria-label="Admin navigation" className="admin-nav">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href || (item.href !== '/admin/dashboard' && pathname.startsWith(`${item.href}/`));
            return (
              <Link className={active ? 'active' : ''} href={item.href} key={item.label} onClick={() => setSidebarOpen(false)}>
                <span aria-hidden="true">{item.icon}</span>{item.label}
              </Link>
            );
          })}
        </nav>
        <div className="admin-sidebar-bottom">
          <div className="admin-profile-compact"><span className="admin-avatar">{user?.name?.slice(0, 1).toUpperCase() || 'A'}</span><span><b>{user?.name || 'Admin'}</b><small>Administrator</small></span></div>
          <button type="button" className="admin-logout" onClick={() => void signOut()}><span aria-hidden="true">↪</span>Log out</button>
        </div>
      </aside>
      <main className="admin-main">
        <header className="admin-topbar">
          <button type="button" className="admin-menu-button" onClick={() => setSidebarOpen(true)} aria-label="Open navigation">☰</button>
          <div className="admin-topbar-title"><span>QuickBasket / Admin</span><h1>{title}</h1></div>
          <form className="admin-global-search" onSubmit={searchProducts}>
            <span aria-hidden="true">⌕</span>
            <input aria-label="Search products" name="search" placeholder="Search products..." />
            <button type="submit">Search</button>
          </form>
          <button className="admin-notification" type="button" aria-label={`${notifications} pending notifications`} onClick={() => router.push('/admin/inventory?status=low-stock')}>
            ♧{notifications > 0 && <span>{notifications > 99 ? '99+' : notifications}</span>}
          </button>
          <button className="admin-profile-button" type="button" aria-expanded={profileOpen} onClick={() => setProfileOpen((open) => !open)}>
            <span className="admin-avatar">{user?.name?.slice(0, 1).toUpperCase() || 'A'}</span><span><b>{user?.name || 'Admin'}</b><small>Administrator</small></span><span aria-hidden="true">⌄</span>
          </button>
          {profileOpen && <div className="admin-profile-menu"><Link href="/profile" onClick={() => setProfileOpen(false)}>Profile settings</Link><button type="button" onClick={() => void signOut()}>Log out</button></div>}
        </header>
        <div className="admin-page-content"><AdminNotice error={logoutError} />{children}</div>
      </main>
    </div>
  );
}

export function AdminPageHeading({
  eyebrow = 'QUICKBASKET OPERATIONS',
  title,
  description,
  action
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="admin-page-heading">
      <div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2>{description && <p className="admin-description">{description}</p>}</div>
      {action}
    </div>
  );
}

export function AdminNotice({ error, success }: { error?: string; success?: string }) {
  if (!error && !success) return null;
  return <p className={`admin-notice ${error ? 'error' : 'success'}`} role={error ? 'alert' : 'status'}>{error || success}</p>;
}

export function AdminPagination({
  page,
  pages,
  onChange
}: {
  page: number;
  pages: number;
  onChange: (page: number) => void;
}) {
  if (pages <= 1) return null;
  return (
    <div className="admin-pagination">
      <span>Page {page} of {pages}</span>
      <div><button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</button><button type="button" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</button></div>
    </div>
  );
}

export function LoadingState({ label = 'Loading data…' }: { label?: string }) {
  return <div className="admin-empty" role="status"><span className="admin-spinner" />{label}</div>;
}
