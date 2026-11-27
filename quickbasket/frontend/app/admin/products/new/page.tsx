import Link from 'next/link';
import { AdminPageHeading, AdminShell } from '@/components/admin/AdminShell';
import { ProductForm } from '@/components/admin/ProductForm';

export default function NewAdminProductPage() {
  return <AdminShell title="Add product"><AdminPageHeading title="Add a product" description="Add an item to the QuickBasket catalog." action={<Link className="admin-secondary-button" href="/admin/products">Back to products</Link>} /><ProductForm /></AdminShell>;
}
