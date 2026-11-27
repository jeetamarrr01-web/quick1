'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  addCartItem,
  clearCart as clearRemoteCart,
  fetchCart,
  mergeGuestCart,
  removeCartItem,
  updateCartItem
} from '@/services/api';
import type { CartItems, CartLine, CartSnapshot, Product } from '@/types/catalog';

const STORAGE_KEY = 'quickbasket_cart';
const EMPTY_CART: CartSnapshot = {
  items: [],
  itemCount: 0,
  subtotal: 0,
  discount: 0,
  deliveryCharge: 0,
  total: 0
};
const isProductId = (value: string) => /^[a-f\d]{24}$/i.test(value);

type CartContextValue = {
  items: CartItems;
  lines: CartLine[];
  count: number;
  total: number;
  subtotal: number;
  discount: number;
  deliveryCharge: number;
  loading: boolean;
  error: string;
  add: (productId: string) => Promise<void>;
  remove: (productId: string) => Promise<void>;
  removeItem: (productId: string) => Promise<void>;
  setQuantity: (productId: string, quantity: number) => Promise<void>;
  clear: () => Promise<void>;
  refresh: () => Promise<void>;
  clearError: () => void;
  registerProducts: (products: Product[]) => void;
};

const CartContext = createContext<CartContextValue | null>(null);

function sumCart(lines: CartLine[]): CartSnapshot {
  const availableLines = lines.filter((line) => line.available);
  const subtotal = availableLines.reduce((sum, line) => sum + line.originalPrice * line.quantity, 0);
  const discount = availableLines.reduce((sum, line) => sum + (line.originalPrice - line.price) * line.quantity, 0);
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const deliveryCharge = 0;
  return {
    items: lines,
    itemCount,
    subtotal,
    discount,
    deliveryCharge,
    total: subtotal - discount + deliveryCharge
  };
}

function parseSavedCart(value: string | null): { items: CartItems; productNames: Record<string, string> } {
  if (!value) return { items: {}, productNames: {} };
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { items: {}, productNames: {} };
  const data = parsed as Record<string, unknown>;
  const rawItems = data.items && typeof data.items === 'object' && !Array.isArray(data.items)
    ? data.items as Record<string, unknown>
    : data;
  const items = Object.fromEntries(
    Object.entries(rawItems).filter((entry): entry is [string, number] =>
      Number.isInteger(entry[1]) && Number(entry[1]) > 0 && Number(entry[1]) <= 50
    )
  );
  const productNames = data.productNames && typeof data.productNames === 'object' && !Array.isArray(data.productNames)
    ? Object.fromEntries(Object.entries(data.productNames).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string'
    ))
    : {};
  return { items, productNames };
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [guestItems, setGuestItems] = useState<CartItems>({});
  const [productNames, setProductNames] = useState<Record<string, string>>({});
  const [guestReady, setGuestReady] = useState(false);
  const [activeUserId, setActiveUserId] = useState('');
  const [remoteCart, setRemoteCart] = useState<CartSnapshot>(EMPTY_CART);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [error, setError] = useState('');
  const [catalogRevision, setCatalogRevision] = useState(0);
  const productsById = useRef(new Map<string, Product>());
  const guestItemsRef = useRef<CartItems>({});
  const currentUserId = useRef('');
  const mergedSignature = useRef('');
  const merging = useRef(false);
  currentUserId.current = user?.id || '';

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY)
        || window.sessionStorage.getItem(STORAGE_KEY);
      const parsed = parseSavedCart(saved);
      setGuestItems(parsed.items);
      setProductNames(parsed.productNames);
    } catch (loadError) {
      console.warn('Unable to restore the saved QuickBasket cart.', loadError);
    } finally {
      setGuestReady(true);
    }
  }, []);

  useEffect(() => {
    guestItemsRef.current = guestItems;
    if (!guestReady) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ items: guestItems, productNames }));
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch (saveError) {
      console.warn('Unable to save the QuickBasket cart in this browser.', saveError);
    }
  }, [guestItems, productNames, guestReady]);

  const mergeSavedGuestItems = useCallback(async (userId: string) => {
    const savedItems = guestItemsRef.current;
    const validEntries = Object.entries(savedItems)
      .filter(([productId]) => isProductId(productId));
    if (!validEntries.length) return;

    const signature = JSON.stringify(validEntries.sort(([a], [b]) => a.localeCompare(b)));
    if (signature === mergedSignature.current || merging.current) return;
    merging.current = true;
    try {
      const result = await mergeGuestCart(validEntries.map(([productId, quantity]) => ({ productId, quantity })));
      if (userId !== currentUserId.current) return;
      mergedSignature.current = signature;
      setRemoteCart(result.cart);
      setGuestItems((current) => Object.fromEntries(
        Object.entries(current).filter(([productId]) => !validEntries.some(([mergedId]) => mergedId === productId))
      ));
      if (result.issues.length) setError(result.issues.map((issue) => issue.message).join(' '));
    } catch (mergeError) {
      setError(mergeError instanceof Error ? mergeError.message : 'Unable to merge your saved cart.');
    } finally {
      merging.current = false;
    }
  }, [user?.id]);

  useEffect(() => {
    if (authLoading || !guestReady) return;
    if (user?.role !== 'customer') {
      setActiveUserId('');
      setRemoteCart(EMPTY_CART);
      setRemoteLoading(false);
      mergedSignature.current = '';
      return;
    }

    if (activeUserId === user.id) return;
    let active = true;
    setRemoteLoading(true);
    setRemoteCart(EMPTY_CART);
    setError('');
    fetchCart()
      .then(async (cart) => {
        if (!active) return;
        setRemoteCart(cart);
        await mergeSavedGuestItems(user.id);
        if (active) setActiveUserId(user.id);
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Unable to load your cart.');
      })
      .finally(() => {
        if (active) setRemoteLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeUserId, authLoading, guestReady, mergeSavedGuestItems, user?.id, user?.role]);

  useEffect(() => {
    if (user?.role === 'customer' && activeUserId === user.id && !remoteLoading) {
      void mergeSavedGuestItems(user.id);
    }
  }, [activeUserId, guestItems, mergeSavedGuestItems, remoteLoading, user?.id, user?.role]);

  const registerProducts = useCallback((products: Product[]) => {
    productsById.current = new Map(products.map((product) => [product._id, product]));
    setCatalogRevision((revision) => revision + 1);
    setProductNames((current) => {
      const next = { ...current };
      let changed = false;
      for (const product of products) {
        if (guestItemsRef.current[product._id] && next[product._id] !== product.name) {
          next[product._id] = product.name;
          changed = true;
        }
      }
      return changed ? next : current;
    });
    setGuestItems((current) => {
      const next = { ...current };
      let changed = false;
      for (const [productId, quantity] of Object.entries(current)) {
        if (productsById.current.has(productId)) continue;
        const oldName = productNames[productId]?.trim().toLowerCase();
        const replacement = oldName
          ? products.find((product) => product.name.trim().toLowerCase() === oldName)
          : undefined;
        if (!replacement) continue;
        next[replacement._id] = Math.min(50, (next[replacement._id] || 0) + quantity);
        delete next[productId];
        changed = true;
      }
      return changed ? next : current;
    });
  }, [productNames]);

  const isCustomer = user?.role === 'customer';
  const lines = useMemo(() => {
    if (isCustomer) return remoteCart.items;
    return Object.entries(guestItems).map(([productId, quantity]) => {
      const product = productsById.current.get(productId);
      const price = product?.price ?? 0;
      const originalPrice = product?.mrp ?? price;
      const stockQuantity = product?.stockQuantity;
      const maximumQuantity = Math.min(50, typeof stockQuantity === 'number' && Number.isInteger(stockQuantity)
        ? stockQuantity
        : 50);
      const available = !!product && product.inStock !== false && maximumQuantity > 0 && quantity <= maximumQuantity;
      return {
        productId,
        quantity,
        name: product?.name || productNames[productId] || 'Product unavailable',
        image: product?.image || '',
        unit: product?.unit || '',
        price,
        originalPrice,
        lineTotal: available ? price * quantity : 0,
        stockQuantity: typeof stockQuantity === 'number' && Number.isInteger(stockQuantity) ? stockQuantity : null,
        maximumQuantity,
        available
      };
    });
  }, [catalogRevision, guestItems, isCustomer, productNames, remoteCart.items]);
  const guestSummary = useMemo(() => sumCart(lines), [lines]);
  const visibleCart = isCustomer ? remoteCart : guestSummary;
  const items = useMemo(
    () => Object.fromEntries(lines.map((line) => [line.productId, line.quantity])),
    [lines]
  );

  const add = useCallback(async (productId: string) => {
    setError('');
    if (isCustomer) {
      if (remoteLoading || activeUserId !== user.id) {
        setError('Your account cart is syncing. Please try again in a moment.');
        return;
      }
      try {
        setRemoteCart(await addCartItem(productId));
      } catch (requestError) {
        setError(requestError instanceof Error ? requestError.message : 'Unable to add this product.');
      }
      return;
    }

    const product = productsById.current.get(productId);
    if (!product || product.inStock === false || product.stockQuantity === 0) {
      setError('This product is currently unavailable.');
      return;
    }
    const nextQuantity = (guestItemsRef.current[productId] || 0) + 1;
    if (nextQuantity > Math.min(50, product.stockQuantity ?? 50)) {
      setError('The requested quantity is not available in stock.');
      return;
    }
    setProductNames((current) => ({ ...current, [productId]: product.name }));
    setGuestItems((current) => ({ ...current, [productId]: nextQuantity }));
  }, [activeUserId, isCustomer, remoteLoading, user?.id]);

  const setQuantity = useCallback(async (productId: string, quantity: number) => {
    setError('');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      setError('Quantity must be between 1 and 50.');
      return;
    }
    if (isCustomer) {
      try {
        setRemoteCart(await updateCartItem(productId, quantity));
      } catch (requestError) {
        setError(requestError instanceof Error ? requestError.message : 'Unable to update this quantity.');
      }
      return;
    }
    const product = productsById.current.get(productId);
    if (!product || quantity > Math.min(50, product.stockQuantity ?? 50)) {
      setError('The requested quantity is not available in stock.');
      return;
    }
    setProductNames((current) => ({ ...current, [productId]: product.name }));
    setGuestItems((current) => ({ ...current, [productId]: quantity }));
  }, [isCustomer]);

  const removeItem = useCallback(async (productId: string) => {
    setError('');
    if (isCustomer) {
      try {
        setRemoteCart(await removeCartItem(productId));
      } catch (requestError) {
        setError(requestError instanceof Error ? requestError.message : 'Unable to remove this product.');
      }
      return;
    }
    setGuestItems((current) => {
      const next = { ...current };
      delete next[productId];
      return next;
    });
  }, [isCustomer]);

  const remove = useCallback(async (productId: string) => {
    const currentQuantity = items[productId] || 0;
    if (currentQuantity <= 1) {
      await removeItem(productId);
      return;
    }
    await setQuantity(productId, currentQuantity - 1);
  }, [items, removeItem, setQuantity]);

  const clear = useCallback(async () => {
    setError('');
    if (isCustomer) {
      try {
        setRemoteCart(await clearRemoteCart());
      } catch (requestError) {
        setError(requestError instanceof Error ? requestError.message : 'Unable to clear your cart.');
      }
      return;
    }
    setGuestItems({});
    setProductNames({});
  }, [isCustomer]);

  const refresh = useCallback(async () => {
    setError('');
    if (!isCustomer) return;
    setRemoteLoading(true);
    try {
      const cart = await fetchCart();
      setRemoteCart(cart);
      mergedSignature.current = '';
      await mergeSavedGuestItems(user.id);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to refresh your cart.');
    } finally {
      setRemoteLoading(false);
    }
  }, [isCustomer, mergeSavedGuestItems, user?.id]);

  const value = useMemo<CartContextValue>(() => ({
    items,
    lines,
    count: visibleCart.itemCount,
    total: visibleCart.total,
    subtotal: visibleCart.subtotal,
    discount: visibleCart.discount,
    deliveryCharge: visibleCart.deliveryCharge,
    loading: authLoading || !guestReady || (isCustomer && (remoteLoading || activeUserId !== user.id)),
    error,
    add,
    remove,
    removeItem,
    setQuantity,
    clear,
    refresh,
    clearError: () => setError(''),
    registerProducts
  }), [
    activeUserId, add, authLoading, clear, error, guestReady, isCustomer, items, lines,
    refresh, registerProducts, remoteLoading, remove, removeItem, setQuantity, user?.id, visibleCart
  ]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCartContext() {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used inside CartProvider.');
  return context;
}

export function useCart(products?: Product[]) {
  const cart = useCartContext();
  useEffect(() => {
    if (products) cart.registerProducts(products);
  }, [cart.registerProducts, products]);
  return cart;
}
