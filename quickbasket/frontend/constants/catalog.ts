import type { Product } from '@/types/catalog';

export const categories = [
  { name: 'All', icon: '🛍️' },
  { name: 'Fruits & Vegetables', icon: '🥦' },
  { name: 'Dairy & Breakfast', icon: '🥛' },
  { name: 'Bakery', icon: '🍞' },
  { name: 'Snacks', icon: '🍿' },
  { name: 'Cold Drinks', icon: '🥤' },
  { name: 'Atta, Rice & Dal', icon: '🌾' },
];

export const fallbackProducts: Product[] = [
  { _id: '1', name: 'Farm Fresh Milk', category: 'Dairy & Breakfast', price: 29, mrp: 32, unit: '500 ml', image: '🥛', badge: 'Bestseller' },
  { _id: '2', name: 'Brown Bread', category: 'Bakery', price: 45, mrp: 50, unit: '400 g', image: '🍞' },
  { _id: '3', name: 'Farm Eggs (6 pcs)', category: 'Dairy & Breakfast', price: 54, mrp: 60, unit: '6 pieces', image: '🥚' },
  { _id: '4', name: 'Bananas', category: 'Fruits & Vegetables', price: 40, mrp: 48, unit: '6 pieces', image: '🍌', badge: 'Fresh' },
  { _id: '5', name: 'Red Apples', category: 'Fruits & Vegetables', price: 129, mrp: 150, unit: '4 pieces', image: '🍎' },
  { _id: '6', name: 'Potato', category: 'Fruits & Vegetables', price: 32, mrp: 40, unit: '1 kg', image: '🥔' },
  { _id: '7', name: 'Classic Potato Chips', category: 'Snacks', price: 20, mrp: 20, unit: '1 pack', image: '🥔' },
  { _id: '8', name: 'Chocolate Cookies', category: 'Snacks', price: 35, mrp: 40, unit: '1 pack', image: '🍪' },
  { _id: '9', name: 'Orange Juice', category: 'Cold Drinks', price: 85, mrp: 99, unit: '1 L', image: '🧃' },
  { _id: '10', name: 'Paneer', category: 'Dairy & Breakfast', price: 89, mrp: 100, unit: '200 g', image: '🧀' },
  { _id: '11', name: 'Basmati Rice', category: 'Atta, Rice & Dal', price: 110, mrp: 125, unit: '1 kg', image: '🍚' },
  { _id: '12', name: 'Toor Dal', category: 'Atta, Rice & Dal', price: 95, mrp: 110, unit: '500 g', image: '🫘' },
];
