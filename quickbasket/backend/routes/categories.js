import { Router } from 'express';
import Category from '../models/Category.js';

const router = Router();

router.get('/', async (_req, res, next) => {
  try {
    const categories = await Category.find({ isActive: true })
      .select('name')
      .sort({ name: 1 })
      .lean();
    return res.json({ categories });
  } catch (error) {
    return next(error);
  }
});

export default router;
