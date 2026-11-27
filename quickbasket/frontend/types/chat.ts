export type ChatMessage = {
  id: string;
  orderId: string;
  senderRole: 'customer' | 'delivery';
  clientMessageId: string;
  text: string;
  createdAt: string;
  deliveredAt: string | null;
  readAt: string | null;
};

export type ChatMessagePage = {
  messages: ChatMessage[];
  chatOpen: boolean;
  pagination: {
    limit: number;
    hasMore: boolean;
    nextCursor: string | null;
  };
};

export type ChatUnreadCounts = {
  total: number;
  orders: Record<string, number>;
};

export type ChatAcknowledgement<T = Record<string, never>> = {
  ok: boolean;
  code?: string;
  message?: string;
} & T;
