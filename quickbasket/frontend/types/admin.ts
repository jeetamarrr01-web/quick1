import type { Product } from '@/types/catalog';
import type { OrderRecord } from '@/types/user';

export type AdminProduct = Product & {
  description?: string;
  discountPrice?: number;
  brand?: string;
  stockQuantity?: number;
  createdAt?: string;
};

export type AdminCategory = {
  _id: string;
  name: string;
  description: string;
  isActive: boolean;
  productCount: number;
};

export type PageInfo = {
  page: number;
  limit: number;
  total: number;
  pages: number;
};

export type AdminOrder = OrderRecord & {
  paymentStatus?: 'pending' | 'paid' | 'failed' | 'refunded';
  customerId?: { _id: string; name: string; email: string } | string | null;
  deliveryPartner?: { _id: string; name: string; email?: string } | string | null;
  assignmentHistory?: Array<{
    deliveryPartner: { _id: string; name: string } | string;
    assignedAt: string;
    assignedBy?: { _id: string; name: string } | string;
  }>;
};

export type AdminCustomer = {
  _id: string;
  name: string;
  email: string;
  phone: string;
  isActive: boolean;
  createdAt: string;
};

export type DeliveryPartner = AdminCustomer & {
  assignedOrderCount: number;
};
