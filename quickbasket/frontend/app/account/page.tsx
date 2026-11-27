'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AccountLayout, AccountNotice } from '@/components/account/AccountLayout';
import { getAccount, type AccountResponse } from '@/services/account';
import type { DeliveryAddress } from '@/types/address';

export default function AccountPage() {
  const [account, setAccount] = useState<AccountResponse | null>(null);
  const [addresses, setAddresses] = useState<DeliveryAddress[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    getAccount()
      .then((result) => {
        setAccount(result);
        setAddresses(result.addresses);
      })
      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Unable to load your account.'));
  }, []);

  const defaultAddress = addresses.find((address) => address.isDefault);
  return (
    <AccountLayout title="My Account">
      <AccountNotice error={error} />
      {account ? <section className="account-welcome-card">
        <div className="account-welcome-avatar">{account.user.avatar ? <img src={account.user.avatar} alt="" /> : account.user.name.slice(0, 1).toUpperCase()}</div>
        <div><p className="eyebrow">WELCOME TO QUICKBASKET</p><h2>{account.user.name}</h2><p>{account.user.email}</p><small>Customer · Member since {new Date(account.user.createdAt).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</small></div>
        <Link className="account-secondary-button" href="/account/profile">Edit profile</Link>
      </section> : !error && <p className="account-loading" role="status">Loading your account…</p>}
      <section className="account-panel">
        <div className="account-panel-heading"><div><h2>Account settings</h2><p>Manage your personal information and preferences.</p></div></div>
        <div className="account-settings-grid">
          <AccountSetting icon="♙" title="Edit profile" detail="Name, phone and profile picture" href="/account/profile" />
          <AccountSetting icon="⌖" title="My addresses" detail={`${addresses.length} saved ${addresses.length === 1 ? 'address' : 'addresses'}`} href="/account/addresses" />
          <AccountSetting icon="▣" title="My orders" detail="View your recent orders" href="/orders" />
          <AccountSetting icon="⌑" title="Change password" detail="Update your account password" href="/account/profile#password" />
        </div>
      </section>
      <section className="account-panel">
        <div className="account-panel-heading"><div><h2>Saved delivery addresses</h2><p>Choose where your groceries should arrive.</p></div><Link className="account-primary-button" href="/account/addresses">＋ Add new address</Link></div>
        {defaultAddress ? <AddressPreview address={defaultAddress} /> : <div className="account-empty"><span aria-hidden="true">⌖</span><b>No saved addresses yet</b><p>Add an address for quicker checkout.</p><Link className="account-secondary-button" href="/account/addresses">Add your first address</Link></div>}
      </section>
      <Link className="account-back-link" href="/">← Continue shopping</Link>
    </AccountLayout>
  );
}

function AccountSetting({ icon, title, detail, href }: { icon: string; title: string; detail: string; href: string }) {
  return <Link className="account-setting-card" href={href}><span>{icon}</span><div><b>{title}</b><small>{detail}</small></div><i>→</i></Link>;
}

function AddressPreview({ address }: { address: DeliveryAddress }) {
  return <article className="account-address-card"><div className="account-address-card-top"><span className="account-address-type">{address.type}</span><span className="account-default-chip">Default</span></div><b>{address.fullName}</b><p>{address.houseFlat}, {address.street}{address.landmark ? `, ${address.landmark}` : ''}<br />{address.city}, {address.state} – {address.pincode}</p><small>{address.phone}</small><Link href="/account/addresses">Manage addresses →</Link></article>;
}
