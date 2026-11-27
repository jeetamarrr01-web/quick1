import { Router } from 'express';
import Product from '../models/Product.js';
const router = Router();
function storefrontProduct(product) {
  const value = product.toObject();
  if (value.discountPrice !== undefined) {
    value.mrp = value.price;
    value.price = value.discountPrice;
  }
  if (value.stockQuantity === 0) value.inStock = false;
  delete value.discountPrice;
  return value;
}

router.get('/', async (req, res, next) => {
  try {
    const { q, category } = req.query;
    const filter = {};
    if (typeof q === 'string' && q.trim()) {
      const escaped = q.trim().slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.name = { $regex: escaped, $options: 'i' };
    }
    if (category && category !== 'All') filter.category = category;
    const products = await Product.find(filter).sort({ name: 1 });
    res.json(products.map(storefrontProduct));
  } catch (error) { next(error); }
});
router.get('/:id', async (req, res, next) => {
  try { const item = await Product.findById(req.params.id); if (!item) return res.status(404).json({ message: 'Product not found' }); res.json(storefrontProduct(item)); }
  catch (error) { next(error); }
});
export default router;
