import { apiRequest } from '@/services/api';
import type { AuthResponse, AuthUser } from '@/types/user';

export function getCurrentUser(): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/api/auth/me');
}

export function registerAccount(input: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input)
  });
}

export function loginAccount(input: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input)
  });
}

export function logoutAccount(): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('/api/auth/logout', { method: 'POST' });
}

export function updateProfile(input: Partial<Pick<AuthUser, 'name' | 'phone' | 'avatar'>>): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/api/auth/profile', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input)
  });
}

export function changePassword(input: { currentPassword: string; newPassword: string }): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('/api/auth/password', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input)
  });
}
