'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { homeForRole, useAuth } from '@/context/AuthContext';
import type { UserRole } from '@/types/user';

export function RoleGuard({ roles, children }: { roles: UserRole[]; children: ReactNode }) {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace('/login');
    } else if (!roles.includes(user.role)) {
      router.replace(homeForRole(user.role));
    }
  }, [loading, roles, router, user]);

  if (loading || !user || !roles.includes(user.role)) {
    return <main className="auth-loading" role="status">Checking your QuickBasket account…</main>;
  }
  return children;
}
