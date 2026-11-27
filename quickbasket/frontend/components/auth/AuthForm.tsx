'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { homeForRole, useAuth } from '@/context/AuthContext';
import { PasswordField } from '@/components/auth/PasswordField';

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const isRegister = mode === 'register';
  const router = useRouter();
  const { user, loading, login, register, clearError } = useAuth();
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const redirectPath = useRef('');

  function destination(role: Parameters<typeof homeForRole>[0]) {
    if (!redirectPath.current) {
      try {
        const requested = window.sessionStorage.getItem('quickbasket_auth_redirect') || '';
        if (role === 'customer' && ['/cart', '/checkout'].includes(requested)) {
          redirectPath.current = requested;
        }
        window.sessionStorage.removeItem('quickbasket_auth_redirect');
      } catch {
        redirectPath.current = '';
      }
    }
    return redirectPath.current || homeForRole(role);
  }

  useEffect(() => {
    if (!loading && user) router.replace(destination(user.role));
  }, [loading, router, user]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSuccess('');
    clearError();
    setBusy(true);
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') || '').trim();
    const password = String(form.get('password') || '');

    try {
      const signedInUser = isRegister
        ? await register({
          name: String(form.get('name') || '').trim(),
          email,
          password
        })
        : await login({ email, password });
      if (isRegister) setSuccess('Your account is ready. Taking you to QuickBasket…');
      if (isRegister) {
        window.setTimeout(() => router.replace(destination(signedInUser.role)), 600);
      } else {
        router.replace(destination(signedInUser.role));
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to complete your request.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className="eyebrow">{isRegister ? 'JOIN QUICKBASKET' : 'WELCOME BACK'}</p>
      <h1>{isRegister ? 'Create your account' : 'Sign in to your account'}</h1>
      <p className="auth-description">
        {isRegister ? 'A fresher, faster grocery run starts here.' : 'Your everyday essentials are just around the corner.'}
      </p>
      <form className="auth-form" onSubmit={submit}>
        {isRegister && (
          <label className="auth-field">
            Your name
            <input name="name" type="text" autoComplete="name" minLength={2} maxLength={80} required />
          </label>
        )}
        <label className="auth-field">
          Email address
          <input name="email" type="email" autoComplete="email" maxLength={254} required />
        </label>
        <PasswordField
          name="password"
          label="Password"
          autoComplete={isRegister ? 'new-password' : 'current-password'}
        />
        {isRegister && (
          <p className="auth-hint">Use at least 10 characters, including an uppercase letter, a lowercase letter, and a number.</p>
        )}
        {error && <p className="auth-error" role="alert">{error}</p>}
        {success && <p className="auth-success" role="status">{success}</p>}
        <button className="auth-submit" type="submit" disabled={busy || loading}>
          {busy ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <p className="auth-switch">
        {isRegister ? 'Already have an account?' : 'New to QuickBasket?'}{' '}
        <Link href={isRegister ? '/login' : '/register'}>{isRegister ? 'Sign in' : 'Create an account'}</Link>
      </p>
      <p className="auth-footnote">We’ll only use your details to manage your QuickBasket account and orders.</p>
    </>
  );
}
