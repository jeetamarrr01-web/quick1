import { apiRequest } from '@/services/api';
import type { ChatMessagePage, ChatUnreadCounts } from '@/types/chat';

export function getChatMessages(orderId: string, before?: string): Promise<ChatMessagePage> {
  const query = new URLSearchParams({ limit: '30' });
  if (before) query.set('before', before);
  return apiRequest<ChatMessagePage>(
    `/api/chat/orders/${encodeURIComponent(orderId)}/messages?${query}`,
    { cache: 'no-store' }
  );
}

export function getChatUnreadCounts(): Promise<ChatUnreadCounts> {
  return apiRequest<ChatUnreadCounts>('/api/chat/unread-count', { cache: 'no-store' });
}
