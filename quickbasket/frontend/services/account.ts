import { apiRequest } from '@/services/api';
import type { AddressInput, DeliveryAddress } from '@/types/address';

export type AccountProfile = {
  id: string;
  name: string;
  email: string;
  role: 'customer';
  phone: string;
  avatar: string;
  isActive: boolean;
  isEmailVerified: boolean;
  createdAt: string;
};

export type AccountResponse = {
  user: AccountProfile;
  addresses: DeliveryAddress[];
};

export function getAccount(): Promise<AccountResponse> {
  return apiRequest<AccountResponse>('/api/account');
}

export async function getAddresses(): Promise<DeliveryAddress[]> {
  const result = await apiRequest<{ addresses: DeliveryAddress[] }>('/api/account/addresses');
  return result.addresses;
}

export function createAddress(input: AddressInput): Promise<{ address: DeliveryAddress }> {
  return apiRequest('/api/account/addresses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input)
  });
}

export function updateAddress(id: string, input: Partial<AddressInput>): Promise<{ address: DeliveryAddress }> {
  return apiRequest(`/api/account/addresses/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input)
  });
}

export function deleteAddress(id: string): Promise<{ message: string; addresses: DeliveryAddress[] }> {
  return apiRequest(`/api/account/addresses/${id}`, { method: 'DELETE' });
}

export function setDefaultAddress(id: string): Promise<{ address: DeliveryAddress }> {
  return apiRequest(`/api/account/addresses/${id}/default`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({})
  });
}
