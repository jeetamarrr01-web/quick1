'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { AddressInput, DeliveryAddress } from '@/types/address';

const EMPTY_ADDRESS: AddressInput = {
  fullName: '',
  phone: '',
  houseFlat: '',
  street: '',
  landmark: '',
  city: '',
  state: '',
  pincode: '',
  type: 'home',
  isDefault: false
};

export function AddressForm({
  address,
  saving,
  onCancel,
  onSubmit
}: {
  address?: DeliveryAddress | null;
  saving: boolean;
  onCancel: () => void;
  onSubmit: (input: AddressInput) => Promise<void>;
}) {
  const [values, setValues] = useState<AddressInput>(EMPTY_ADDRESS);
  const [error, setError] = useState('');

  useEffect(() => {
    setValues(address ? {
      fullName: address.fullName,
      phone: address.phone,
      houseFlat: address.houseFlat,
      street: address.street,
      landmark: address.landmark || '',
      city: address.city,
      state: address.state,
      pincode: address.pincode,
      type: address.type,
      isDefault: address.isDefault
    } : EMPTY_ADDRESS);
    setError('');
  }, [address]);

  function change(field: keyof AddressInput, value: string | boolean) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!/^[6-9]\d{9}$/.test(values.phone.trim())) {
      setError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (!/^[1-9]\d{5}$/.test(values.pincode.trim())) {
      setError('Enter a valid six-digit Indian PIN code.');
      return;
    }
    await onSubmit({ ...values, phone: values.phone.trim(), pincode: values.pincode.trim() });
  }

  return (
    <form className="account-address-form" onSubmit={(event) => void submit(event)}>
      <div className="account-form-heading"><div><h3>{address ? 'Edit address' : 'Add a delivery address'}</h3><p>Your details are saved securely to your account.</p></div><button type="button" className="account-close-form" onClick={onCancel} aria-label="Close address form">×</button></div>
      <div className="account-form-grid">
        <label>Full name<input required minLength={2} maxLength={80} autoComplete="name" value={values.fullName} onChange={(event) => change('fullName', event.target.value)} /></label>
        <label>Mobile number<input required type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} pattern="[6-9][0-9]{9}" placeholder="10-digit Indian mobile" value={values.phone} onChange={(event) => change('phone', event.target.value.replace(/\D/g, '').slice(0, 10))} /></label>
        <label>House / Flat<input required maxLength={120} autoComplete="address-line1" value={values.houseFlat} onChange={(event) => change('houseFlat', event.target.value)} placeholder="Flat 204, Tower A" /></label>
        <label>Street / Area<input required maxLength={160} autoComplete="address-line2" value={values.street} onChange={(event) => change('street', event.target.value)} placeholder="MG Road" /></label>
        <label>Landmark <span className="account-optional">Optional</span><input maxLength={120} value={values.landmark} onChange={(event) => change('landmark', event.target.value)} placeholder="Near City Mall" /></label>
        <label>City<input required maxLength={80} autoComplete="address-level2" value={values.city} onChange={(event) => change('city', event.target.value)} /></label>
        <label>State<input required maxLength={80} autoComplete="address-level1" value={values.state} onChange={(event) => change('state', event.target.value)} /></label>
        <label>PIN code<input required inputMode="numeric" autoComplete="postal-code" maxLength={6} pattern="[1-9][0-9]{5}" placeholder="6-digit PIN code" value={values.pincode} onChange={(event) => change('pincode', event.target.value.replace(/\D/g, '').slice(0, 6))} /></label>
        <label>Address type<select value={values.type} onChange={(event) => change('type', event.target.value)}><option value="home">Home</option><option value="work">Work</option><option value="other">Other</option></select></label>
      </div>
      <label className="account-default-checkbox"><input type="checkbox" checked={Boolean(values.isDefault)} disabled={Boolean(address?.isDefault)} onChange={(event) => change('isDefault', event.target.checked)} /> {address?.isDefault ? 'This is your default delivery address' : 'Set as my default delivery address'}</label>
      {error && <p className="account-notice error" role="alert">{error}</p>}
      <div className="account-form-actions"><button className="account-primary-button" type="submit" disabled={saving}>{saving ? 'Saving…' : address ? 'Save changes' : 'Save address'}</button><button className="account-secondary-button" type="button" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
