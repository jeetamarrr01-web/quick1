import { apiRequest } from '@/services/api';
import type { DeliveryLocationUpdate, DeliveryOrder, DeliveryPagination, DeliveryStats, DeliveryStatusFilter } from '@/types/delivery';

export function getDeliveryDashboard() {
  return apiRequest<{ stats: DeliveryStats; recentOrders: DeliveryOrder[] }>('/api/delivery/dashboard');
}

export function getDeliveryOrders(page: number, status: DeliveryStatusFilter | 'all') {
  const query = new URLSearchParams({ page: String(page), limit: '20' });
  if (status !== 'all') query.set('status', status);
  return apiRequest<{ orders: DeliveryOrder[]; pagination: DeliveryPagination }>(`/api/delivery/orders?${query}`);
}

export function getDeliveryOrder(orderId: string) {
  return apiRequest<{ order: DeliveryOrder }>(`/api/delivery/orders/${encodeURIComponent(orderId)}`);
}

export function updateDeliveryOrderStatus(orderId: string, status: string) {
  const body: { status: string; confirmation?: string } = { status };
  if (status === 'delivered') body.confirmation = 'recipient_received';
  return apiRequest<{ order: DeliveryOrder }>(`/api/delivery/orders/${encodeURIComponent(orderId)}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

export function updateDeliveryLocation(input: DeliveryLocationUpdate) {
  return apiRequest<{ updated: boolean; recordedAt?: string; retryAfterMs?: number }>('/api/delivery/location', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input)
  });
}

export function stopDeliveryLocation(orderId: string) {
  return apiRequest<{ stopped: boolean }>(`/api/delivery/location/${encodeURIComponent(orderId)}`, {
    method: 'DELETE'
  });
}
