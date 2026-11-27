'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react';
import { ApiError } from '@/services/api';
import {
  getCurrentUser,
  loginAccount,
  logoutAccount,
  registerAccount,
  updateProfile as saveProfile
} from '@/services/auth';
import type { AuthUser } from '@/types/user';

type Credentials = { email: string; password: string };
type Registration = Credentials & { name: string };

type AuthContextValue = {
  user: AuthUser | null;
  loading: boolean;
  error: string;
  login: (credentials: Credentials) => Promise<AuthUser>;
  register: (input: Registration) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  updateProfile: (input: Partial<Pick<AuthUser, 'name' | 'phone' | 'avatar'>>) => Promise<AuthUser>;
  clearError: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getCurrentUser();
      setUser(result.user);
      setError('');
    } catch (requestError) {
      setUser(null);
      if (requestError instanceof ApiError && requestError.status === 401) {
        setError('');
      } else {
        setError(requestError instanceof Error ? requestError.message : 'Unable to load your account.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(async (credentials: Credentials) => {
    setError('');
    const result = await loginAccount(credentials);
    setUser(result.user);
    return result.user;
  }, []);

  const register = useCallback(async (input: Registration) => {
    setError('');
    const result = await registerAccount(input);
    setUser(result.user);
    return result.user;
  }, []);

  const logout = useCallback(async () => {
    await logoutAccount();
    setUser(null);
    setError('');
  }, []);

  const updateProfile = useCallback(async (input: Partial<Pick<AuthUser, 'name' | 'phone' | 'avatar'>>) => {
    const result = await saveProfile(input);
    setUser(result.user);
    return result.user;
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    user,
    loading,
    error,
    login,
    register,
    logout,
    refresh,
    updateProfile,
    clearError: () => setError('')
  }), [user, loading, error, login, register, logout, refresh, updateProfile]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}

export function homeForRole(role: AuthUser['role']) {
  if (role === 'admin') return '/admin/dashboard';
  if (role === 'delivery') return '/delivery/dashboard';
  return '/';
}
