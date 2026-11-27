export type Product = {
  _id: string;
  name: string;
  category: string;
  price: number;
  mrp?: number;
  unit?: string;
  image?: string;
  badge?: string;
  inStock?: boolean;
  stockQuantity?: number;
};

export type CategoryOption = { name: string; icon: string };

export type CartItems = Record<string, number>;

export type CartLine = {
  productId: string;
  quantity: number;
  name: string;
  image: string;
  unit: string;
  price: number;
  originalPrice: number;
  lineTotal: number;
  stockQuantity: number | null;
  maximumQuantity: number;
  available: boolean;
};

export type CartSnapshot = {
  items: CartLine[];
  itemCount: number;
  subtotal: number;
  discount: number;
  deliveryCharge: number;
  total: number;
};

export type CreateOrderInput = {
  addressId: string;
  checkoutKey: string;
};

export type CreateOrderResponse = {
  message: string;
  cartCleared: boolean;
  order: {
    _id: string;
  };
};
