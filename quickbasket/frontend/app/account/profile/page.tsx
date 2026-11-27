'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AccountLayout, AccountNotice } from '@/components/account/AccountLayout';
import { useAuth } from '@/context/AuthContext';
import { changePassword } from '@/services/auth';
import { apiRequest } from '@/services/api';
import type { AccountProfile } from '@/services/account';

export default function AccountProfilePage() {
  const { user, updateProfile, refresh } = useAuth();
  const router = useRouter();
  const [details, setDetails] = useState<AccountProfile | null>(null);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);

  useEffect(() => {
    apiRequest<{ user: AccountProfile }>('/api/account')
      .then((result) => setDetails(result.user))
      .catch((error: unknown) => setProfileError(error instanceof Error ? error.message : 'Unable to load your profile.'));
  }, []);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setProfileSaving(true);
    setProfileError('');
    setProfileSuccess('');
    try {
      await updateProfile({
        name: String(form.get('name') || '').trim(),
        phone: String(form.get('phone') || '').trim(),
        avatar: String(form.get('avatar') || '').trim()
      });
      setProfileSuccess('Your profile has been updated.');
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'Unable to update your profile.');
    } finally {
      setProfileSaving(false);
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setPasswordSaving(true);
    setPasswordError('');
    setPasswordSuccess('');
    try {
      const result = await changePassword({
        currentPassword: String(form.get('currentPassword') || ''),
        newPassword: String(form.get('newPassword') || '')
      });
      setPasswordSuccess(result.message);
      formElement.reset();
      await refresh();
      router.replace('/login');
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : 'Unable to change your password.');
    } finally {
      setPasswordSaving(false);
    }
  }

  return (
    <AccountLayout title="Profile & security">
      <section className="account-panel">
        <div className="account-panel-heading"><div><h2>Personal information</h2><p>Keep your account contact details up to date.</p></div></div>
        <AccountNotice error={profileError} success={profileSuccess} />
        <form className="account-profile-form" onSubmit={(event) => void saveProfile(event)}>
          <label>Full name<input name="name" required minLength={2} maxLength={80} defaultValue={user?.name || ''} autoComplete="name" /></label>
          <label>Email address<input name="email" type="email" value={user?.email || ''} readOnly /><small>Email changes aren’t enabled until email verification is available.</small></label>
          <label>Phone number<input name="phone" type="tel" maxLength={20} defaultValue={user?.phone || ''} autoComplete="tel" placeholder="Add a contact phone number" /></label>
          <label>Profile picture URL <span className="account-optional">Optional</span><input name="avatar" type="url" maxLength={2048} defaultValue={user?.avatar || ''} placeholder="https://example.com/photo.jpg" /><small>Image uploads can be added later; use a secure HTTPS image URL for now.</small></label>
          {details?.createdAt && <p className="account-member-since">Account created {new Date(details.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p>}
          <button className="account-primary-button" type="submit" disabled={profileSaving}>{profileSaving ? 'Saving…' : 'Save profile'}</button>
        </form>
      </section>
      <section className="account-panel" id="password">
        <div className="account-panel-heading"><div><h2>Change password</h2><p>Use a strong password you don’t use elsewhere.</p></div></div>
        <AccountNotice error={passwordError} success={passwordSuccess} />
        <form className="account-profile-form" onSubmit={(event) => void savePassword(event)}>
          <label>Current password<input name="currentPassword" type="password" autoComplete="current-password" maxLength={72} required /></label>
          <label>New password<input name="newPassword" type="password" autoComplete="new-password" minLength={10} maxLength={72} pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).*" required /><small>At least 10 characters, including uppercase, lowercase, and a number.</small></label>
          <button className="account-primary-button" type="submit" disabled={passwordSaving}>{passwordSaving ? 'Updating…' : 'Update password'}</button>
        </form>
      </section>
      <Link className="account-back-link" href="/account">← Back to my account</Link>
    </AccountLayout>
  );
}
