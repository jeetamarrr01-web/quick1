import Link from 'next/link';
import { AdminPageHeading, AdminShell } from '@/components/admin/AdminShell';
import { ProductForm } from '@/components/admin/ProductForm';

export default async function EditAdminProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminShell title="Edit product"><AdminPageHeading title="Edit product" description="Update catalog details, pricing, or availability." action={<Link className="admin-secondary-button" href="/admin/products">Back to products</Link>} /><ProductForm productId={id} /></AdminShell>;
}
