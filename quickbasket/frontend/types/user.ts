export type UserRole = 'customer' | 'admin' | 'delivery';

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone: string;
  avatar: string;
  isActive: boolean;
  isEmailVerified: boolean;
};

export type AuthResponse = {
  user: AuthUser;
};

export type OrderRecord = {
  _id: string;
  customerName: string;
  phone: string;
  address: string;
  total: number;
  subtotal?: number;
  deliveryCharge?: number;
  discount?: number;
  paymentStatus?: string;
  paymentMethod?: 'cash_on_delivery' | 'online' | string;
  status: string;
  deliveryAddress?: {
    fullName?: string;
    phone?: string;
    houseFlat?: string;
    street?: string;
    landmark?: string;
    city?: string;
    state?: string;
    pincode?: string;
    type?: string;
  };
  cancellationReason?: string;
  cancelledAt?: string;
  cancelledFromStatus?: string;
  statusHistory?: Array<{ status: string; changedAt: string; actor?: string }>;
  deliveredAt?: string;
  items: Array<{
    productId?: string;
    name: string;
    price: number;
    quantity: number;
    lineTotal?: number;
    image?: string;
    unit?: string;
  }>;
  createdAt: string;
};

export type OrderPagination = {
  page: number;
  limit: number;
  total: number;
  pages: number;
};

export type CustomerOrderPage = {
  orders: OrderRecord[];
  pagination: OrderPagination;
};

export type CustomerOrderTracking = {
  order: {
    _id: string;
    createdAt: string;
    status: string;
    statusHistory: Array<{ status: string; changedAt: string }>;
    deliveryAddress?: OrderRecord['deliveryAddress'];
    address: string;
    deliveryPartner: { name: string } | null;
  };
  location: {
    latitude: number;
    longitude: number;
    recordedAt: string;
  } | null;
};
