'use client';

import { useCallback, useEffect, useState } from 'react';
import { AccountLayout, AccountNotice } from '@/components/account/AccountLayout';
import { AddressForm } from '@/app/account/addresses/components/AddressForm';
import { createAddress, deleteAddress, getAddresses, setDefaultAddress, updateAddress } from '@/services/account';
import type { AddressInput, DeliveryAddress } from '@/types/address';

export default function AccountAddressesPage() {
  const [addresses, setAddresses] = useState<DeliveryAddress[]>([]);
  const [editing, setEditing] = useState<DeliveryAddress | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadAddresses = useCallback(async () => {
    setError('');
    try {
      setAddresses(await getAddresses());
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load your saved addresses.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadAddresses(); }, [loadAddresses]);

  function startAdd() {
    setEditing(null);
    setFormOpen(true);
    setError('');
    setSuccess('');
  }

  function startEdit(address: DeliveryAddress) {
    setEditing(address);
    setFormOpen(true);
    setError('');
    setSuccess('');
  }

  async function saveAddress(input: AddressInput) {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      if (editing) await updateAddress(editing._id, input);
      else await createAddress(input);
      setSuccess(editing ? 'Address updated.' : 'Address saved.');
      setFormOpen(false);
      setEditing(null);
      await loadAddresses();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to save address.');
    } finally {
      setSaving(false);
    }
  }

  async function makeDefault(address: DeliveryAddress) {
    setError('');
    setSuccess('');
    try {
      await setDefaultAddress(address._id);
      setSuccess(`${address.type[0].toUpperCase()}${address.type.slice(1)} address is now your default.`);
      await loadAddresses();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to set default address.');
    }
  }

  async function removeAddress(address: DeliveryAddress) {
    if (!window.confirm(`Delete your ${address.type} address for ${address.city}?`)) return;
    setError('');
    setSuccess('');
    try {
      const result = await deleteAddress(address._id);
      setAddresses(result.addresses);
      setSuccess('Address deleted.');
      if (editing?._id === address._id) {
        setEditing(null);
        setFormOpen(false);
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to delete address.');
    }
  }

  return (
    <AccountLayout title="My Addresses">
      <div className="account-address-heading"><div><p className="eyebrow">DELIVERY DETAILS</p><h2>Saved addresses</h2><p>Save addresses for a faster, easier checkout.</p></div><button className="account-primary-button" type="button" onClick={startAdd}>＋ Add new address</button></div>
      <AccountNotice error={error} success={success} />
      {formOpen && <AddressForm key={editing?._id || 'new-address'} address={editing} saving={saving} onCancel={() => { setFormOpen(false); setEditing(null); }} onSubmit={saveAddress} />}
      {loading ? <p className="account-loading" role="status">Loading your addresses…</p> : addresses.length ? <div className="account-address-grid">{addresses.map((address) => <AddressCard key={address._id} address={address} onEdit={() => startEdit(address)} onDelete={() => void removeAddress(address)} onDefault={() => void makeDefault(address)} />)}</div> : !formOpen && <div className="account-empty"><span aria-hidden="true">⌖</span><b>No saved addresses yet</b><p>Save your first delivery address to select it at checkout.</p><button className="account-primary-button" type="button" onClick={startAdd}>Add an address</button></div>}
    </AccountLayout>
  );
}

function AddressCard({ address, onEdit, onDelete, onDefault }: {
  address: DeliveryAddress;
  onEdit: () => void;
  onDelete: () => void;
  onDefault: () => void;
}) {
  return (
    <article className={`account-address-card${address.isDefault ? ' is-default' : ''}`}>
      <div className="account-address-card-top"><span className="account-address-type">{address.type}</span>{address.isDefault && <span className="account-default-chip">Default</span>}</div>
      <b>{address.fullName}</b>
      <p>{address.houseFlat}, {address.street}{address.landmark ? `, ${address.landmark}` : ''}<br />{address.city}, {address.state} – {address.pincode}</p>
      <small>{address.phone}</small>
      <div className="account-address-actions"><button type="button" onClick={onEdit}>Edit</button><button type="button" className="account-danger-link" onClick={onDelete}>Delete</button>{!address.isDefault && <button type="button" onClick={onDefault}>Set as default</button>}</div>
    </article>
  );
}
