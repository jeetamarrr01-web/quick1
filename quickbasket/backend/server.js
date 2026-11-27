import 'dotenv/config';
import { createServer } from 'node:http';
import mongoose from 'mongoose';
import Product from './models/Product.js';
import Category from './models/Category.js';
import { DEFAULT_CATEGORIES } from './constants/categories.js';
import app from './app.js';
import { getJwtSecret } from './utils/auth.js';
import { createChatSocketServer } from './socket/chatServer.js';
const sample = [
 ['Farm Fresh Milk','Dairy & Breakfast',29,32,'500 ml','🥛','Bestseller'],['Brown Bread','Bakery',45,50,'400 g','🍞',''],['Farm Eggs (6 pcs)','Dairy & Breakfast',54,60,'6 pieces','🥚',''],['Bananas','Fruits & Vegetables',40,48,'6 pieces','🍌','Fresh'],['Red Apples','Fruits & Vegetables',129,150,'4 pieces','🍎',''],['Potato','Fruits & Vegetables',32,40,'1 kg','🥔',''],['Classic Potato Chips','Snacks',20,20,'1 pack','🥔',''],['Chocolate Cookies','Snacks',35,40,'1 pack','🍪',''],['Orange Juice','Cold Drinks',85,99,'1 L','🧃',''],['Paneer','Dairy & Breakfast',89,100,'200 g','🧀',''],['Basmati Rice','Atta, Rice & Dal',110,125,'1 kg','🍚',''],['Toor Dal','Atta, Rice & Dal',95,110,'500 g','🫘','']
].map(([name,category,price,mrp,unit,image,badge])=>({name,category,price,mrp,unit,image,badge,inStock:true,stockQuantity:30}));
const start = async () => {
 try {
  getJwtSecret();
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/quickbasket');
  if (await Product.countDocuments() === 0) await Product.insertMany(sample);
  if (await Category.countDocuments() === 0) {
   await Category.insertMany(DEFAULT_CATEGORIES.map((name) => ({
    name,
    slug: name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
   })));
  }
  const port = process.env.PORT || 5000;
  const httpServer = createServer(app);
  const io = createChatSocketServer(httpServer);
  httpServer.listen(port, () => console.log(`QuickBasket API running on http://localhost:${port}`));

  let shuttingDown = false;
  const shutdown = (signal) => {
   if (shuttingDown) return;
   shuttingDown = true;
   console.log(`QuickBasket API shutting down (${signal}).`);
   const timeout = setTimeout(() => {
    console.error('QuickBasket API shutdown timed out.');
    process.exitCode = 1;
    httpServer.closeAllConnections?.();
   }, 10000);
   timeout.unref();
   io.close(async () => {
    clearTimeout(timeout);
    try {
     await mongoose.disconnect();
    } catch (error) {
     console.error('QuickBasket API database shutdown failed:', error.message);
     process.exitCode = 1;
    }
   });
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
 } catch (error) { console.error('QuickBasket API failed to start:', error.message); process.exit(1); }
};
start();
