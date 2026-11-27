import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@/components/Logo';

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="auth-page">
      <header className="auth-header">
        <Logo />
        <Link href="/">Back to shopping</Link>
      </header>
      <section className="auth-card">{children}</section>
      <p className="auth-footer">Fresh groceries and everyday essentials, delivered with care.</p>
    </main>
  );
}
