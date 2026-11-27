import { Router } from 'express';
import mongoose from 'mongoose';
import Category from '../models/Category.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { authorize } from '../middleware/authorize.js';
import { cancelOrder } from '../utils/orderCancellation.js';
import {
  clearDeliveryLocation,
  clearDeliveryLocationsForPartner
} from '../utils/deliveryTracking.js';

const router = Router();
const USER_ROLES = ['customer', 'admin', 'delivery'];
const ORDER_STATUSES = [
  'pending', 'confirmed', 'assigned', 'picking', 'ready',
  'picked_up', 'out_for_delivery', 'in_transit', 'delivered', 'cancelled'
];
const ORDER_TRANSITIONS = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['assigned', 'picking', 'cancelled'],
  assigned: ['out_for_delivery', 'picking', 'cancelled'],
  picking: ['ready', 'cancelled'],
  ready: ['assigned', 'picked_up', 'cancelled'],
  picked_up: ['out_for_delivery', 'in_transit'],
  out_for_delivery: ['in_transit', 'delivered'],
  in_transit: ['delivered'],
  delivered: [],
  cancelled: []
};
const PRODUCT_FIELDS = [
  'name', 'description', 'category', 'price', 'discountPrice', 'mrp',
  'brand', 'unit', 'image', 'badge', 'stockQuantity', 'inStock'
];
const SORT_FIELDS = ['name', 'price', 'category', 'createdAt', 'stockQuantity'];

router.use(requireAuth, authorize('admin'));

function escapedRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pagination(query, defaultLimit = 20) {
  const rawPage = Number.parseInt(query.page, 10);
  const rawLimit = Number.parseInt(query.limit, 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.min(rawPage, 100000) : 1;
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : defaultLimit;
  return { page, limit, skip: (page - 1) * limit };
}

function paginatedResponse(items, total, page, limit) {
  return {
    items,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) }
  };
}

function searchFilter(query, fields) {
  if (typeof query !== 'string' || !query.trim()) return null;
  const regex = new RegExp(escapedRegex(query.trim().slice(0, 80)), 'i');
  return { $or: fields.map((field) => ({ [field]: regex })) };
}

function slugify(value) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function stockStatus(product) {
  if (!product.inStock || product.stockQuantity === 0) return 'out-of-stock';
  if (Number.isInteger(product.stockQuantity)) {
    return product.stockQuantity <= lowStockThreshold() ? 'low-stock' : 'in-stock';
  }
  return 'unknown';
}

function lowStockThreshold() {
  const threshold = Number.parseInt(process.env.LOW_STOCK_THRESHOLD || '10', 10);
  return Number.isInteger(threshold) && threshold >= 0 ? threshold : 10;
}

function validateProductInput(body, partial = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  const fields = Object.keys(body);
  if (!fields.length || fields.some((field) => !PRODUCT_FIELDS.includes(field))) return false;
  if (!partial || Object.hasOwn(body, 'name')) {
    if (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 120) return false;
  }
  if (!partial || Object.hasOwn(body, 'category')) {
    if (typeof body.category !== 'string' || !body.category.trim() || body.category.trim().length > 80) return false;
  }
  for (const field of ['price', 'discountPrice', 'mrp']) {
    if ((!partial && field === 'price') || Object.hasOwn(body, field)) {
      if (field === 'discountPrice' && body[field] === null) continue;
      if (!Number.isFinite(body[field]) || body[field] < 0 || body[field] > 1000000) return false;
    }
  }
  if (Object.hasOwn(body, 'stockQuantity')
    && (!Number.isInteger(body.stockQuantity) || body.stockQuantity < 0 || body.stockQuantity > 10000000)) return false;
  if (Object.hasOwn(body, 'inStock') && typeof body.inStock !== 'boolean') return false;
  for (const field of ['description', 'brand', 'unit', 'image', 'badge']) {
    if (Object.hasOwn(body, field) && typeof body[field] !== 'string') return false;
  }
  if (Object.hasOwn(body, 'unit') && body.unit
    && !['kg', 'g', 'litre', 'ml', 'piece', 'pack'].includes(body.unit)
    && !/^\d+(?:\.\d+)?\s*(?:kg|g|l|litres?|ml|pieces?|packs?)$/i.test(body.unit.trim())) return false;
  if (Object.hasOwn(body, 'description') && body.description.length > 2000) return false;
  if (Object.hasOwn(body, 'brand') && body.brand.length > 100) return false;
  if (Object.hasOwn(body, 'unit') && body.unit.length > 40) return false;
  if (Object.hasOwn(body, 'badge') && body.badge.length > 40) return false;
  if (Object.hasOwn(body, 'image')) {
    const image = body.image.trim();
    if (image.length > 2048) return false;
    if (image && !/^https?:\/\//i.test(image) && Array.from(image).length > 4) return false;
    if (/^https?:\/\//i.test(image)) {
      try {
        const url = new URL(image);
        if (!['http:', 'https:'].includes(url.protocol)) return false;
      } catch {
        return false;
      }
    }
  }
  if (body.stockQuantity === 0 && body.inStock === true) return false;
  if (body.discountPrice !== undefined && body.price !== undefined && body.discountPrice > body.price) return false;
  return true;
}

function validateCategoryInput(body, partial = false) {
  const allowedFields = ['name', 'description', 'isActive'];
  const fields = Object.keys(body || {});
  if (!fields.length || fields.some((field) => !allowedFields.includes(field))) return false;
  if ((!partial || Object.hasOwn(body, 'name'))
    && (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 80)) return false;
  if (Object.hasOwn(body, 'description')
    && (typeof body.description !== 'string' || body.description.length > 500)) return false;
  if (Object.hasOwn(body, 'isActive') && typeof body.isActive !== 'boolean') return false;
  return true;
}

router.get('/dashboard', async (_req, res, next) => {
  try {
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - 29);
    since.setUTCHours(0, 0, 0, 0);
    const threshold = lowStockThreshold();
    const [
      revenueResult, totalOrders, totalProducts, totalCustomers, pendingOrders,
      lowStockProducts, outOfStockProducts, dailySales, recentOrders,
      topProducts, recentCustomers, lowStockItems
    ] = await Promise.all([
      Order.aggregate([
        { $match: { paymentStatus: 'paid' } },
        { $group: { _id: null, total: { $sum: '$total' } } }
      ]),
      Order.countDocuments(),
      Product.countDocuments(),
      User.countDocuments({ role: 'customer' }),
      Order.countDocuments({ status: { $nin: ['delivered', 'cancelled'] } }),
      Product.countDocuments({
        inStock: true,
        stockQuantity: { $gt: 0, $lte: threshold }
      }),
      Product.countDocuments({
        $or: [{ inStock: false }, { stockQuantity: 0 }]
      }),
      Order.aggregate([
        { $match: { paymentStatus: 'paid', createdAt: { $gte: since } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
            revenue: { $sum: '$total' }
          }
        },
        { $sort: { _id: 1 } }
      ]),
      Order.find().sort({ createdAt: -1 }).limit(8)
        .populate('customerId', 'name email'),
      Order.aggregate([
        { $match: { status: { $ne: 'cancelled' } } },
        { $unwind: '$items' },
        {
          $group: {
            _id: '$items.productId',
            name: { $first: '$items.name' },
            quantity: { $sum: '$items.quantity' }
          }
        },
        { $sort: { quantity: -1, name: 1 } },
        { $limit: 5 }
      ]),
      User.find({ role: 'customer' }).select('name email createdAt')
        .sort({ createdAt: -1 }).limit(6).lean(),
      Product.find({
        inStock: true,
        stockQuantity: { $gt: 0, $lte: threshold }
      }).select('name category stockQuantity unit').sort({ stockQuantity: 1, name: 1 }).limit(8).lean()
    ]);

    return res.json({
      stats: {
        totalRevenue: revenueResult[0]?.total || 0,
        totalOrders,
        totalProducts,
        totalCustomers,
        pendingOrders,
        lowStockProducts,
        outOfStockProducts
      },
      salesOverview: dailySales.map(({ _id, revenue }) => ({ date: _id, revenue })),
      recentOrders,
      topProducts,
      recentCustomers,
      inventoryAlerts: lowStockItems,
      lowStockThreshold: threshold
    });
  } catch (error) {
    return next(error);
  }
});

router.get('/products', async (req, res, next) => {
  try {
    const { page, limit, skip } = pagination(req.query);
    const filter = {};
    const conditions = [];
    const textFilter = searchFilter(req.query.search ?? req.query.q, ['name', 'description', 'brand']);
    if (textFilter) conditions.push(textFilter);
    if (req.query.category && req.query.category !== 'all') conditions.push({ category: req.query.category });
    const availability = req.query.availability;
    if (availability === 'available') {
      conditions.push({ inStock: true, $or: [{ stockQuantity: { $gt: 0 } }, { stockQuantity: { $exists: false } }] });
    } else if (availability === 'unavailable') {
      conditions.push({ $or: [{ inStock: false }, { stockQuantity: 0 }] });
    } else if (availability && availability !== 'all') {
      return res.status(400).json({ message: 'Invalid availability filter.' });
    }
    if (conditions.length) filter.$and = conditions;
    const sortField = SORT_FIELDS.includes(req.query.sort) ? req.query.sort : 'name';
    const direction = req.query.direction === 'desc' ? -1 : 1;
    const [products, total] = await Promise.all([
      Product.find(filter || {}).sort({ [sortField]: direction, _id: 1 }).skip(skip).limit(limit).lean(),
      Product.countDocuments(filter || {})
    ]);
    return res.json({ products, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) {
    return next(error);
  }
});

router.post('/products', async (req, res, next) => {
  try {
    if (!validateProductInput(req.body)) return res.status(400).json({ message: 'Invalid product data.' });
    const product = await Product.create({
      ...req.body,
      name: req.body.name.trim(),
      category: req.body.category.trim(),
      ...(req.body.stockQuantity !== undefined && req.body.inStock === undefined
        ? { inStock: req.body.stockQuantity > 0 }
        : {})
    });
    return res.status(201).json({ product });
  } catch (error) {
    return next(error);
  }
});

router.get('/products/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid product ID.' });
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found.' });
    return res.json({ product });
  } catch (error) {
    return next(error);
  }
});

router.patch('/products/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid product ID.' });
    if (!validateProductInput(req.body, true)) return res.status(400).json({ message: 'Invalid product data.' });
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found.' });
    if (req.body.discountPrice !== undefined
      && req.body.discountPrice > (req.body.price ?? product.price)) {
      return res.status(400).json({ message: 'Discount price cannot exceed the regular price.' });
    }
    Object.assign(product, req.body);
    if (Object.hasOwn(req.body, 'stockQuantity') && req.body.inStock === undefined) {
      product.inStock = req.body.stockQuantity > 0;
    }
    await product.save();
    return res.json({ product });
  } catch (error) {
    return next(error);
  }
});

router.delete('/products/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid product ID.' });
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found.' });
    return res.json({ message: 'Product deleted.' });
  } catch (error) {
    return next(error);
  }
});

router.get('/categories', async (req, res, next) => {
  try {
    const { page, limit, skip } = pagination(req.query);
    const filter = searchFilter(req.query.search ?? req.query.q, ['name', 'description']) || {};
    if (req.query.status === 'active') filter.isActive = true;
    else if (req.query.status === 'inactive') filter.isActive = false;
    else if (req.query.status && req.query.status !== 'all') return res.status(400).json({ message: 'Invalid category status filter.' });
    const [categories, total] = await Promise.all([
      Category.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(),
      Category.countDocuments(filter)
    ]);
    const counts = await Product.aggregate([
      { $match: { category: { $in: categories.map((category) => category.name) } } },
      { $group: { _id: '$category', productCount: { $sum: 1 } } }
    ]);
    const productCounts = new Map(counts.map((item) => [item._id, item.productCount]));
    return res.json({
      categories: categories.map((category) => ({ ...category, productCount: productCounts.get(category.name) || 0 })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    return next(error);
  }
});

router.post('/categories', async (req, res, next) => {
  try {
    if (!validateCategoryInput(req.body) || !req.body.name.trim()) {
      return res.status(400).json({ message: 'Invalid category data.' });
    }
    const name = req.body.name.trim();
    if (!slugify(name)) return res.status(400).json({ message: 'Category name must include letters or numbers.' });
    const category = await Category.create({
      name,
      slug: slugify(name),
      description: req.body.description?.trim() || ''
    });
    return res.status(201).json({ category });
  } catch (error) {
    return next(error);
  }
});

router.patch('/categories/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid category ID.' });
    if (!validateCategoryInput(req.body, true)) return res.status(400).json({ message: 'Invalid category data.' });
    const category = await Category.findById(req.params.id);
    if (!category) return res.status(404).json({ message: 'Category not found.' });
    if (req.body.name && req.body.name.trim() !== category.name) {
      const productCount = await Product.countDocuments({ category: category.name });
      if (productCount > 0) {
        return res.status(409).json({ message: 'Move this category’s products before changing its name.' });
      }
      category.name = req.body.name.trim();
      category.slug = slugify(category.name);
    }
    if (req.body.description !== undefined) category.description = req.body.description.trim();
    if (req.body.isActive !== undefined) category.isActive = req.body.isActive;
    await category.save();
    return res.json({ category });
  } catch (error) {
    return next(error);
  }
});

router.delete('/categories/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid category ID.' });
    const category = await Category.findById(req.params.id);
    if (!category) return res.status(404).json({ message: 'Category not found.' });
    if (await Product.exists({ category: category.name })) {
      return res.status(409).json({ message: 'Move this category’s products before deleting it.' });
    }
    await category.deleteOne();
    return res.json({ message: 'Category deleted.' });
  } catch (error) {
    return next(error);
  }
});

router.get('/inventory/summary', async (_req, res, next) => {
  try {
    const threshold = lowStockThreshold();
    const [productCount, availableProducts, lowStockProducts, outOfStockProducts, stockTotals] = await Promise.all([
      Product.countDocuments(),
      Product.countDocuments({
        inStock: true,
        $or: [{ stockQuantity: { $gt: 0 } }, { stockQuantity: { $exists: false } }]
      }),
      Product.countDocuments({ inStock: true, stockQuantity: { $gt: 0, $lte: threshold } }),
      Product.countDocuments({ $or: [{ inStock: false }, { stockQuantity: 0 }] }),
      Product.aggregate([{ $group: { _id: null, units: { $sum: { $ifNull: ['$stockQuantity', 0] } } } }])
    ]);
    return res.json({
      totalProducts: productCount,
      availableProducts,
      lowStockProducts,
      outOfStockProducts,
      totalStockUnits: stockTotals[0]?.units || 0,
      lowStockThreshold: threshold
    });
  } catch (error) {
    return next(error);
  }
});

router.get('/inventory', async (req, res, next) => {
  try {
    const { page, limit, skip } = pagination(req.query);
    const filter = {};
    const conditions = [];
    const textFilter = searchFilter(req.query.search ?? req.query.q, ['name', 'category', 'brand']);
    if (textFilter) conditions.push(textFilter);
    const status = req.query.status || 'all';
    if (status === 'low-stock') {
      conditions.push({ inStock: true, stockQuantity: { $gt: 0, $lte: lowStockThreshold() } });
    } else if (status === 'out-of-stock') {
      conditions.push({ $or: [{ inStock: false }, { stockQuantity: 0 }] });
    } else if (status === 'available') {
      conditions.push({
        inStock: true,
        $or: [{ stockQuantity: { $gt: 0 } }, { stockQuantity: { $exists: false } }]
      });
    } else if (status !== 'all') {
      return res.status(400).json({ message: 'Invalid inventory status filter.' });
    }
    if (conditions.length) filter.$and = conditions;
    const [products, total] = await Promise.all([
      Product.find(filter).sort({ stockQuantity: 1, name: 1 }).skip(skip).limit(limit).lean(),
      Product.countDocuments(filter)
    ]);
    return res.json({
      products: products.map((product) => ({ ...product, stockStatus: stockStatus(product) })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    return next(error);
  }
});

router.patch('/inventory/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid product ID.' });
    if (Object.keys(req.body).length !== 1 || !Number.isInteger(req.body.stockQuantity)
      || req.body.stockQuantity < 0 || req.body.stockQuantity > 10000000) {
      return res.status(400).json({ message: 'Stock quantity must be a non-negative whole number.' });
    }
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found.' });
    product.stockQuantity = req.body.stockQuantity;
    product.inStock = req.body.stockQuantity > 0;
    await product.save();
    return res.json({ product, stockStatus: stockStatus(product) });
  } catch (error) {
    return next(error);
  }
});

router.get('/customers', async (req, res, next) => {
  try {
    const { page, limit, skip } = pagination(req.query);
    const filter = { role: 'customer' };
    const text = searchFilter(req.query.search ?? req.query.q, ['name', 'email', 'phone']);
    if (text) Object.assign(filter, text);
    if (req.query.status === 'active') filter.isActive = true;
    else if (req.query.status === 'inactive') filter.isActive = false;
    else if (req.query.status && req.query.status !== 'all') return res.status(400).json({ message: 'Invalid customer status filter.' });
    const [customers, total] = await Promise.all([
      User.find(filter).select('name email role phone avatar isActive isEmailVerified createdAt')
        .sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      User.countDocuments(filter)
    ]);
    return res.json({
      customers,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    return next(error);
  }
});

router.get('/customers/:id/orders', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid customer ID.' });
    const customer = await User.findOne({ _id: req.params.id, role: 'customer' }).select('_id');
    if (!customer) return res.status(404).json({ message: 'Customer not found.' });
    const { page, limit, skip } = pagination(req.query);
    const [orders, total] = await Promise.all([
      Order.find({ customerId: customer._id }).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Order.countDocuments({ customerId: customer._id })
    ]);
    return res.json({ orders, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) {
    return next(error);
  }
});

router.get('/customers/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid customer ID.' });
    const customer = await User.findOne({ _id: req.params.id, role: 'customer' })
      .select('name email role phone avatar isActive isEmailVerified createdAt');
    if (!customer) return res.status(404).json({ message: 'Customer not found.' });
    return res.json({ customer });
  } catch (error) {
    return next(error);
  }
});

router.patch('/customers/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid customer ID.' });
    if (Object.keys(req.body).length !== 1 || typeof req.body.isActive !== 'boolean') {
      return res.status(400).json({ message: 'Only customer account status may be changed here.' });
    }
    const customer = await User.findOneAndUpdate(
      { _id: req.params.id, role: 'customer' },
      { $set: { isActive: req.body.isActive } },
      { new: true, projection: 'name email role phone avatar isActive isEmailVerified createdAt' }
    );
    if (!customer) return res.status(404).json({ message: 'Customer not found.' });
    return res.json({ customer });
  } catch (error) {
    return next(error);
  }
});

router.get('/orders', async (req, res, next) => {
  try {
    const { page, limit, skip } = pagination(req.query);
    const filter = {};
    if (req.query.status && req.query.status !== 'all') {
      if (!ORDER_STATUSES.includes(req.query.status)) return res.status(400).json({ message: 'Invalid order status filter.' });
      filter.status = req.query.status;
    }
    const text = typeof (req.query.search ?? req.query.q) === 'string'
      ? String(req.query.search ?? req.query.q).trim().slice(0, 80)
      : '';
    if (text) {
      const regex = new RegExp(escapedRegex(text), 'i');
      const matchingCustomers = await User.find({
        role: 'customer',
        $or: [{ name: regex }, { email: regex }]
      }).select('_id').limit(50).lean();
      const searchConditions = [{ customerName: regex }];
      if (matchingCustomers.length) searchConditions.push({ customerId: { $in: matchingCustomers.map((user) => user._id) } });
      if (mongoose.isValidObjectId(text)) searchConditions.push({ _id: text });
      filter.$or = searchConditions;
    }
    const [orders, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
        .populate('customerId', 'name email')
        .populate('deliveryPartner', 'name email phone'),
      Order.countDocuments(filter)
    ]);
    return res.json({ orders, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) {
    return next(error);
  }
});

router.get('/orders/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid order ID.' });
    const order = await Order.findById(req.params.id)
      .populate('customerId', 'name email phone')
      .populate('deliveryPartner', 'name email phone')
      .populate('assignmentHistory.deliveryPartner', 'name')
      .populate('assignmentHistory.assignedBy', 'name');
    if (!order) return res.status(404).json({ message: 'Order not found.' });
    return res.json({ order });
  } catch (error) {
    return next(error);
  }
});

router.patch('/orders/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid order ID.' });
    const fields = Object.keys(req.body);
    if (!fields.length || fields.some((field) => !['status', 'deliveryPartnerId', 'confirmation'].includes(field))) {
      return res.status(400).json({ message: 'Only order status, delivery assignment, and delivery confirmation may be changed here.' });
    }
    if (req.body.status !== undefined && !ORDER_STATUSES.includes(req.body.status)) {
      return res.status(400).json({ message: 'Invalid order status.' });
    }
    if ((req.body.status === 'delivered' && req.body.confirmation !== 'recipient_received')
      || (req.body.status !== 'delivered' && Object.hasOwn(req.body, 'confirmation'))) {
      return res.status(400).json({ message: 'Confirm that the recipient has received the order before marking it delivered.' });
    }

    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found.' });
    const currentStatus = order.status;
    const previousDeliveryPartnerId = order.deliveryPartner;
    let nextStatus = req.body.status;
    let deliveryPartnerId = order.deliveryPartner;
    const assigningPartner = Object.hasOwn(req.body, 'deliveryPartnerId');
    if (assigningPartner) {
      if (typeof req.body.deliveryPartnerId !== 'string'
        || !mongoose.isValidObjectId(req.body.deliveryPartnerId)) {
        return res.status(400).json({ message: 'Select an active delivery partner.' });
      }
      if (!['confirmed', 'assigned', 'ready'].includes(currentStatus)) {
        return res.status(409).json({ message: 'Delivery partners can only be assigned or changed before dispatch.' });
      }
      const partner = await User.findOne({
        _id: req.body.deliveryPartnerId,
        role: 'delivery',
        isActive: true
      }).select('_id').lean();
      if (!partner) return res.status(400).json({ message: 'An active delivery partner account is required.' });
      deliveryPartnerId = partner._id;
      if (currentStatus !== 'assigned') {
        if (nextStatus !== undefined && nextStatus !== 'assigned') {
          return res.status(400).json({ message: 'Assigning a delivery partner moves the order to assigned.' });
        }
        nextStatus = 'assigned';
      }
    }
    if (nextStatus !== undefined && !ORDER_STATUSES.includes(nextStatus)) {
      return res.status(400).json({ message: 'Invalid order status.' });
    }
    if (nextStatus && nextStatus !== currentStatus
      && !ORDER_TRANSITIONS[currentStatus]?.includes(nextStatus)) {
      return res.status(400).json({ message: 'That order status transition is not allowed.' });
    }
    if (nextStatus === 'assigned' && !deliveryPartnerId) {
      return res.status(400).json({ message: 'Assign an active delivery partner before marking this order assigned.' });
    }
    if (nextStatus === 'cancelled' && currentStatus !== 'cancelled') {
      const cancelled = await cancelOrder({ _id: order._id }, currentStatus);
      if (!cancelled) return res.status(409).json({ message: 'The order status changed. Refresh and try again.' });
      return res.json({ order: cancelled });
    }

    const update = {};
    if (assigningPartner) update.deliveryPartner = deliveryPartnerId;
    if (nextStatus !== undefined) update.status = nextStatus;
    const changedAt = new Date();
    if (nextStatus === 'delivered' && currentStatus !== 'delivered') {
      update.deliveredAt = changedAt;
      update.deliveryConfirmation = {
        method: 'recipient_acknowledgment',
        confirmedAt: changedAt,
        confirmedBy: req.authUser._id
      };
    }
    if (!Object.keys(update).length) {
      return res.status(400).json({ message: 'No order changes were provided.' });
    }

    const changes = {};
    changes.$set = update;
    const push = {};
    if (nextStatus && nextStatus !== currentStatus) {
      push.statusHistory = { status: nextStatus, changedAt, actor: req.authUser._id };
    }
    const assignmentChanged = assigningPartner && (
      !previousDeliveryPartnerId
      || String(previousDeliveryPartnerId) !== String(deliveryPartnerId)
      || currentStatus !== 'assigned'
    );
    if (assignmentChanged) {
      push.assignmentHistory = {
        $each: [{ deliveryPartner: deliveryPartnerId, assignedAt: changedAt, assignedBy: req.authUser._id }],
        $slice: -10
      };
    }
    if (Object.keys(push).length) changes.$push = push;
    const updatedOrder = await Order.findOneAndUpdate(
      { _id: order._id, status: currentStatus, deliveryPartner: order.deliveryPartner ?? null },
      changes,
      { new: true, runValidators: true }
    ).populate('assignmentHistory.deliveryPartner', 'name')
      .populate('assignmentHistory.assignedBy', 'name');
    if (!updatedOrder) return res.status(409).json({ message: 'The order status changed. Refresh and try again.' });
    if (assigningPartner && previousDeliveryPartnerId
      && String(previousDeliveryPartnerId) !== String(deliveryPartnerId)) {
      await clearDeliveryLocation(order._id, previousDeliveryPartnerId);
    }
    if (nextStatus === 'delivered' && currentStatus !== 'delivered') {
      await clearDeliveryLocation(order._id);
    }
    return res.json({ order: updatedOrder });
  } catch (error) {
    return next(error);
  }
});

router.get('/delivery-partners', async (req, res, next) => {
  try {
    const { page, limit, skip } = pagination(req.query);
    const filter = { role: 'delivery' };
    const text = searchFilter(req.query.search ?? req.query.q, ['name', 'email', 'phone']);
    if (text) Object.assign(filter, text);
    if (req.query.status === 'active') filter.isActive = true;
    else if (req.query.status === 'inactive') filter.isActive = false;
    else if (req.query.status && req.query.status !== 'all') return res.status(400).json({ message: 'Invalid delivery partner status filter.' });
    const [partners, total, assignments] = await Promise.all([
      User.find(filter).select('name email role phone avatar isActive isEmailVerified createdAt')
        .sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      User.countDocuments(filter),
      Order.aggregate([
        { $match: { deliveryPartner: { $ne: null } } },
        { $group: { _id: '$deliveryPartner', assignedOrderCount: { $sum: 1 } } }
      ])
    ]);
    const counts = new Map(assignments.map((entry) => [String(entry._id), entry.assignedOrderCount]));
    return res.json({
      deliveryPartners: partners.map((partner) => ({
        ...partner,
        assignedOrderCount: counts.get(String(partner._id)) || 0
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    return next(error);
  }
});

router.patch('/delivery-partners/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid delivery partner ID.' });
    if (Object.keys(req.body).length !== 1 || typeof req.body.isActive !== 'boolean') {
      return res.status(400).json({ message: 'Only delivery partner account status may be changed here.' });
    }
    const partner = await User.findOneAndUpdate(
      { _id: req.params.id, role: 'delivery' },
      { $set: { isActive: req.body.isActive } },
      { new: true, projection: 'name email role phone avatar isActive isEmailVerified createdAt' }
    );
    if (!partner) return res.status(404).json({ message: 'Delivery partner not found.' });
    await clearDeliveryLocationsForPartner(partner._id);
    return res.json({ deliveryPartner: partner });
  } catch (error) {
    return next(error);
  }
});

router.get('/users', async (req, res, next) => {
  try {
    const { page, limit, skip } = pagination(req.query);
    const filter = {};
    if (req.query.role) {
      if (!USER_ROLES.includes(req.query.role)) return res.status(400).json({ message: 'Invalid user role filter.' });
      filter.role = req.query.role;
    }
    const text = searchFilter(req.query.search ?? req.query.q, ['name', 'email', 'phone']);
    if (text) Object.assign(filter, text);
    const [users, total] = await Promise.all([
      User.find(filter).select('name email role phone avatar isActive isEmailVerified createdAt')
        .sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      User.countDocuments(filter)
    ]);
    return res.json({ users, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) {
    return next(error);
  }
});

router.patch('/users/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid user ID.' });
    const fields = Object.keys(req.body);
    if (!fields.length || fields.some((field) => !['role', 'isActive'].includes(field))) {
      return res.status(400).json({ message: 'Only role and account status may be changed here.' });
    }
    if (req.body.role !== undefined && !USER_ROLES.includes(req.body.role)) {
      return res.status(400).json({ message: 'Invalid user role.' });
    }
    if (req.body.isActive !== undefined && typeof req.body.isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive must be a boolean.' });
    }
    if (req.params.id === req.authUser.id && (
      req.body.isActive === false || (req.body.role && req.body.role !== 'admin')
    )) {
      return res.status(400).json({ message: 'You cannot deactivate or demote your own account.' });
    }

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    const removesActiveAdmin = user.role === 'admin' && user.isActive
      && (req.body.isActive === false || (req.body.role && req.body.role !== 'admin'));
    if (removesActiveAdmin && await User.countDocuments({ role: 'admin', isActive: true }) <= 1) {
      return res.status(400).json({ message: 'At least one active admin account must remain.' });
    }
    if (req.body.role !== undefined) user.role = req.body.role;
    if (req.body.isActive !== undefined) user.isActive = req.body.isActive;
    await user.save();
    return res.json({ user: user.toJSON() });
  } catch (error) {
    return next(error);
  }
});

export default router;
