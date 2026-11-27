'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest } from '@/services/api';
import { AdminNotice, LoadingState } from '@/components/admin/AdminShell';
import type { AdminCategory, AdminProduct } from '@/types/admin';

const UNITS = ['kg', 'g', 'litre', 'ml', 'piece', 'pack'];

export function ProductForm({ productId }: { productId?: string }) {
  const router = useRouter();
  const [product, setProduct] = useState<AdminProduct | null>(null);
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [loading, setLoading] = useState(Boolean(productId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadForm = useCallback(async () => {
    setError('');
    try {
      const categoriesResponse = await apiRequest<{ categories: AdminCategory[] }>('/api/admin/categories?limit=100&status=active');
      setCategories(categoriesResponse.categories);
      if (productId) {
        const result = await apiRequest<{ product: AdminProduct }>(`/api/admin/products/${productId}`);
        setProduct(result.product);
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load product form.');
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => { void loadForm(); }, [loadForm]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setSaving(true);
    setError('');
    setSuccess('');
    const form = new FormData(formElement);
    const price = Number(form.get('price'));
    const discount = String(form.get('discountPrice') || '').trim();
    const stockQuantity = Number(form.get('stockQuantity'));
    if (discount && Number(discount) > price) {
      setError('Discount price cannot exceed the regular price.');
      setSaving(false);
      return;
    }
    if (!Number.isInteger(stockQuantity) || stockQuantity < 0) {
      setError('Stock must be a non-negative whole number.');
      setSaving(false);
      return;
    }
    const payload: Record<string, unknown> = {
      name: String(form.get('name') || '').trim(),
      description: String(form.get('description') || '').trim(),
      category: String(form.get('category') || ''),
      price,
      brand: String(form.get('brand') || '').trim(),
      unit: String(form.get('unit') || ''),
      image: String(form.get('image') || '').trim(),
      stockQuantity,
      inStock: form.get('inStock') === 'on'
    };
    if (discount) payload.discountPrice = Number(discount);
    else if (productId) payload.discountPrice = null;

    try {
      await apiRequest(productId ? `/api/admin/products/${productId}` : '/api/admin/products', {
        method: productId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      setSuccess(productId ? 'Product changes saved.' : 'Product created.');
      if (!productId) {
        formElement.reset();
        window.setTimeout(() => router.push('/admin/products'), 600);
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <LoadingState label="Loading product details…" />;
  if (productId && !product) return <AdminNotice error={error || 'Product not found.'} />;

  const image = product?.image || '';
  const isImageUrl = /^https?:\/\//i.test(image);
  const hasLegacyUnit = Boolean(product?.unit && !UNITS.includes(product.unit));

  return (
    <section className="admin-panel product-form-panel">
      <AdminNotice error={error} success={success} />
      <form className="admin-form-grid" onSubmit={submit}>
        <label className="wide">Product name<input name="name" required minLength={2} maxLength={120} defaultValue={product?.name || ''} /></label>
        <label className="wide">Description<textarea name="description" rows={4} maxLength={2000} defaultValue={product?.description || ''} placeholder="Describe the product, its origin, or key details." /></label>
        <label>Category<select name="category" required defaultValue={product?.category || ''}><option value="" disabled>Select a category</option>{categories.map((category) => <option key={category._id} value={category.name}>{category.name}</option>)}{product?.category && !categories.some((category) => category.name === product.category) && <option value={product.category}>{product.category} (current)</option>}</select></label>
        <label>Brand <span className="optional">Optional</span><input name="brand" maxLength={100} defaultValue={product?.brand || ''} /></label>
        <label>Regular price (₹)<input name="price" type="number" min="0" max="1000000" step="0.01" required defaultValue={product?.price ?? ''} /></label>
        <label>Discount price (₹) <span className="optional">Optional</span><input name="discountPrice" type="number" min="0" max="1000000" step="0.01" defaultValue={product?.discountPrice ?? ''} /></label>
        <label>Stock quantity<input name="stockQuantity" type="number" min="0" step="1" required defaultValue={product?.stockQuantity ?? 0} /></label>
        <label>Unit<select name="unit" required defaultValue={product?.unit || 'piece'}>{UNITS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}{hasLegacyUnit && <option value={product?.unit}>{product?.unit} (existing)</option>}</select></label>
        <label className="wide">Product image URL<input name="image" type="text" maxLength={2048} defaultValue={image} placeholder="https://example.com/product-image.jpg" /><small>Use an image URL. Existing demo emoji images are supported too.</small></label>
        <div className="product-preview wide">
          <span className="product-preview-image">{image && !isImageUrl ? image : isImageUrl ? <img src={image} alt="Product image preview" /> : '🛒'}</span>
          <span><b>Image preview</b><small>Cloud image uploads can be integrated later.</small></span>
        </div>
        <label className="admin-checkbox wide"><input name="inStock" type="checkbox" defaultChecked={product ? product.inStock !== false : false} /> Available for customers</label>
        <div className="admin-form-actions wide"><button className="admin-primary-button" type="submit" disabled={saving}>{saving ? 'Saving…' : productId ? 'Save changes' : 'Create product'}</button><button className="admin-secondary-button" type="button" onClick={() => router.push('/admin/products')}>Cancel</button></div>
      </form>
    </section>
  );
}
