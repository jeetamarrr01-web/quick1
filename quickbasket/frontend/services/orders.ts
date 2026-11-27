import { apiRequest } from '@/services/api';
import type { CustomerOrderPage, CustomerOrderTracking, OrderRecord } from '@/types/user';

export function getMyOrders(page = 1, limit = 10): Promise<CustomerOrderPage> {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) });
  return apiRequest<CustomerOrderPage>(`/api/orders/my-orders?${query}`);
}

export async function getMyOrder(orderId: string): Promise<OrderRecord> {
  const result = await apiRequest<{ order: OrderRecord }>(
    `/api/orders/${encodeURIComponent(orderId)}`
  );
  return result.order;
}

export function getMyOrderTracking(orderId: string, signal?: AbortSignal): Promise<CustomerOrderTracking> {
  return apiRequest<CustomerOrderTracking>(
    `/api/orders/${encodeURIComponent(orderId)}/tracking`,
    { signal }
  );
}

export async function cancelMyOrder(orderId: string, reason?: string): Promise<OrderRecord> {
  const result = await apiRequest<{ message: string; order: OrderRecord }>(
    `/api/orders/${encodeURIComponent(orderId)}/cancel`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reason ? { reason } : {})
    }
  );
  return result.order;
}
