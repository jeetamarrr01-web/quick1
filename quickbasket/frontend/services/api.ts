import type { CartSnapshot, CategoryOption, CreateOrderInput, CreateOrderResponse, Product } from '@/types/catalog';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL
  || (process.env.NODE_ENV === 'development' ? 'http://localhost:5000' : '');

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    credentials: 'include'
  });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message = data && typeof data.message === 'string'
      ? data.message
      : 'The request could not be completed.';
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export function fetchProducts(): Promise<Product[]> {
  return apiRequest<Product[]>('/api/products');
}

export async function fetchCategories(): Promise<CategoryOption[]> {
  const result = await apiRequest<{ categories: Array<{ name: string }> }>('/api/categories');
  const icons: Record<string, string> = {
    'Fruits & Vegetables': '🥦',
    'Dairy & Breakfast': '🥛',
    'Dairy & Eggs': '🥚',
    Bakery: '🍞',
    'Bakery & Bread': '🥖',
    'Meat & Seafood': '🥩',
    Snacks: '🍿',
    'Snacks & Beverages': '🥤',
    'Cold Drinks': '🧃',
    'Atta, Rice & Dal': '🌾',
    'Pantry & Staples': '🥫',
    'Frozen Foods': '🧊',
    'Health & Wellness': '💚',
    'Baby Care': '🍼',
    'Household Essentials': '🧹'
  };
  return [
    { name: 'All', icon: '🛍️' },
    ...result.categories.map(({ name }) => ({ name, icon: icons[name] || '🧺' }))
  ];
}

export function createOrder(input: CreateOrderInput): Promise<CreateOrderResponse> {
  return apiRequest<CreateOrderResponse>('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function fetchCart(): Promise<CartSnapshot> {
  const result = await apiRequest<{ cart: CartSnapshot }>('/api/cart');
  return result.cart;
}

export async function addCartItem(productId: string, quantity = 1): Promise<CartSnapshot> {
  const result = await apiRequest<{ cart: CartSnapshot }>('/api/cart/items', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ productId, quantity })
  });
  return result.cart;
}

export async function updateCartItem(productId: string, quantity: number): Promise<CartSnapshot> {
  const result = await apiRequest<{ cart: CartSnapshot }>(`/api/cart/items/${encodeURIComponent(productId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ quantity })
  });
  return result.cart;
}

export async function removeCartItem(productId: string): Promise<CartSnapshot> {
  const result = await apiRequest<{ cart: CartSnapshot }>(`/api/cart/items/${encodeURIComponent(productId)}`, {
    method: 'DELETE'
  });
  return result.cart;
}

export async function clearCart(): Promise<CartSnapshot> {
  const result = await apiRequest<{ cart: CartSnapshot }>('/api/cart', { method: 'DELETE' });
  return result.cart;
}

export async function mergeGuestCart(items: Array<{ productId: string; quantity: number }>) {
  return apiRequest<{ cart: CartSnapshot; issues: Array<{ productId: string; message: string }> }>('/api/cart/merge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items })
  });
}
