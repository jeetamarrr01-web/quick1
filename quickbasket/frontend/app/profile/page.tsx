'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Logo } from '@/components/Logo';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/services/api';
import { changePassword } from '@/services/auth';
import type { UserRole } from '@/types/user';

const ALL_ROLES: UserRole[] = ['customer', 'admin', 'delivery'];

export default function ProfilePage() {
  return <RoleGuard roles={ALL_ROLES}><ProfileContent /></RoleGuard>;
}

function ProfileContent() {
  const { user, updateProfile, refresh } = useAuth();
  const router = useRouter();
  const [profileMessage, setProfileMessage] = useState('');
  const [profileError, setProfileError] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [busy, setBusy] = useState(false);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileMessage('');
    setProfileError('');
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      await updateProfile({
        name: String(form.get('name') || '').trim(),
        phone: String(form.get('phone') || '').trim(),
        avatar: String(form.get('avatar') || '').trim()
      });
      setProfileMessage('Your profile has been updated.');
    } catch (requestError) {
      setProfileError(requestError instanceof Error ? requestError.message : 'Unable to update your profile.');
    } finally {
      setBusy(false);
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordMessage('');
    setPasswordError('');
    setBusy(true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const result = await changePassword({
        currentPassword: String(form.get('currentPassword') || ''),
        newPassword: String(form.get('newPassword') || '')
      });
      setPasswordMessage(result.message);
      formElement.reset();
      await refresh();
      router.replace('/login');
    } catch (requestError) {
      setPasswordError(requestError instanceof Error ? requestError.message : 'Unable to change your password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="dashboard-page">
      <header className="dashboard-header"><Logo /><b>{user?.name}</b></header>
      <section className="dashboard-content profile-content">
        <p className="eyebrow">YOUR QUICKBASKET ACCOUNT</p>
        <h1>Profile and security</h1>
        <p className="dashboard-intro">Keep your contact details and password up to date.</p>

        <section className="dashboard-section">
          <h2>Profile details</h2>
          <form className="profile-form" onSubmit={saveProfile}>
            <label>Name<input name="name" defaultValue={user?.name} minLength={2} maxLength={80} required /></label>
            <label>Email address<input value={user?.email || ''} type="email" readOnly /></label>
            <label>Phone<input name="phone" defaultValue={user?.phone} maxLength={20} autoComplete="tel" /></label>
            <label>Avatar URL (HTTPS)<input name="avatar" type="url" defaultValue={user?.avatar} placeholder="https://…" /></label>
            {profileError && <p className="dashboard-message error" role="alert">{profileError}</p>}
            {profileMessage && <p className="dashboard-message" role="status">{profileMessage}</p>}
            <button className="auth-submit" type="submit" disabled={busy}>Save profile</button>
          </form>
        </section>

        <section className="dashboard-section">
          <h2>Change password</h2>
          <form className="profile-form" onSubmit={savePassword}>
            <label>Current password<input name="currentPassword" type="password" autoComplete="current-password" maxLength={72} required /></label>
            <label>New password<input name="newPassword" type="password" autoComplete="new-password" minLength={10} maxLength={72} pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).*" required /></label>
            <p className="auth-hint">Use at least 10 characters, including an uppercase letter, a lowercase letter, and a number.</p>
            {passwordError && <p className="dashboard-message error" role="alert">{passwordError}</p>}
            {passwordMessage && <p className="dashboard-message" role="status">{passwordMessage}</p>}
            <button className="auth-submit" type="submit" disabled={busy}>Update password</button>
          </form>
        </section>
      </section>
    </main>
  );
}
