import type { Metadata } from 'next';
import { AuthProvider } from '@/context/AuthContext';
import { CartProvider } from '@/context/CartContext';
import './globals.css';
export const metadata: Metadata = { title: 'QuickBasket — groceries in minutes', description: 'Fresh groceries and everyday essentials delivered fast.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" data-scroll-behavior="smooth"><body><AuthProvider><CartProvider>{children}</CartProvider></AuthProvider></body></html>;
}
