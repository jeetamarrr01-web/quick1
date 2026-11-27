import type { OrderRecord } from '@/types/user';

export type DeliveryOrder = OrderRecord & {
  deliveredAt?: string;
  deliveryConfirmation?: {
    method: 'recipient_acknowledgment';
    confirmedAt: string;
    confirmedBy: string;
  };
};

export type DeliveryStats = {
  totalAssignedOrders: number;
  pendingDeliveries: number;
  activeDeliveries: number;
  completedDeliveries: number;
  cancelledDeliveries: number;
  completedToday: number;
};

export type DeliveryPagination = {
  page: number;
  limit: number;
  total: number;
  pages: number;
};

export type DeliveryStatusFilter = 'pending' | 'assigned' | 'out_for_delivery' | 'delivered';

export type DeliveryLocationUpdate = {
  orderId: string;
  latitude: number;
  longitude: number;
  timestamp: number;
};
