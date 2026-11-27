import { Router } from 'express';
import Cart from '../models/Cart.js';
import Product from '../models/Product.js';
import { requireAuth } from '../middleware/auth.js';
import { authorize } from '../middleware/authorize.js';
import { DELIVERY_CHARGE, effectiveProductPrice } from '../utils/pricing.js';

const router = Router();
const MAX_QUANTITY = 50;
const isObjectId = (value) => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
const hasOnlyKeys = (value, allowed) => Object.keys(value).every((key) => allowed.includes(key));
const maxForProduct = (product) => Math.min(
  MAX_QUANTITY,
  Number.isInteger(product.stockQuantity) ? product.stockQuantity : MAX_QUANTITY
);
const isProductAvailable = (product) => product && product.inStock !== false
  && (!Number.isInteger(product.stockQuantity) || product.stockQuantity > 0);

async function getOrCreateCart(customerId) {
  let cart = await Cart.findOne({ customerId });
  if (cart) return cart;

  try {
    cart = await Cart.create({ customerId, items: [] });
    return cart;
  } catch (error) {
    if (error?.code !== 11000) throw error;
    return Cart.findOne({ customerId });
  }
}

async function addQuantityToCart(cartId, product, quantity, clampToStock = false) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const cart = await Cart.findById(cartId);
    if (!cart) return { updated: false };
    const existing = cart.items.find((item) => item.productId.toString() === product.id);
    const desiredQuantity = (existing?.quantity || 0) + quantity;
    const maximumQuantity = maxForProduct(product);
    if (desiredQuantity > maximumQuantity && !clampToStock) {
      return { updated: false, maximumQuantity };
    }
    const nextQuantity = clampToStock ? Math.min(desiredQuantity, maximumQuantity) : desiredQuantity;
    const result = existing
      ? await Cart.updateOne(
        {
          _id: cartId,
          items: { $elemMatch: { productId: product._id, quantity: existing.quantity } }
        },
        {
          $set: {
            'items.$.quantity': nextQuantity,
            'items.$.name': product.name,
            'items.$.image': product.image || '',
            'items.$.unit': product.unit || ''
          }
        }
      )
      : await Cart.updateOne(
        { _id: cartId, 'items.productId': { $ne: product._id } },
        {
          $push: {
            items: {
              productId: product._id,
              quantity: nextQuantity,
              name: product.name,
              image: product.image || '',
              unit: product.unit || ''
            }
          }
        }
      );
    if (result.matchedCount === 1) {
      return { updated: true, adjusted: nextQuantity < desiredQuantity, maximumQuantity };
    }
  }
  return { updated: false };
}

async function serializeCart(cart) {
  const productIds = cart?.items.map((item) => item.productId) || [];
  const products = productIds.length
    ? await Product.find({ _id: { $in: productIds } })
    : [];
  const byId = new Map(products.map((product) => [product.id, product]));
  const items = (cart?.items || []).map((item) => {
    const productId = item.productId.toString();
    const product = byId.get(productId);
    if (!product) {
      return {
        productId,
        quantity: item.quantity,
        name: item.name,
        image: item.image,
        unit: item.unit,
        price: 0,
        originalPrice: 0,
        lineTotal: 0,
        stockQuantity: null,
        maximumQuantity: 0,
        available: false
      };
    }

    const price = effectiveProductPrice(product);
    const originalPrice = product.price;
    const maximumQuantity = maxForProduct(product);
    const available = isProductAvailable(product) && item.quantity <= maximumQuantity;
    return {
      productId,
      quantity: item.quantity,
      name: product.name,
      image: product.image || '',
      unit: product.unit || '',
      price,
      originalPrice,
      lineTotal: available ? price * item.quantity : 0,
      stockQuantity: Number.isInteger(product.stockQuantity) ? product.stockQuantity : null,
      maximumQuantity,
      available
    };
  });
  const availableItems = items.filter((item) => item.available);
  const subtotal = availableItems.reduce((sum, item) => sum + item.originalPrice * item.quantity, 0);
  const discount = availableItems.reduce((sum, item) => sum + (item.originalPrice - item.price) * item.quantity, 0);

  return {
    items,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotal,
    discount,
    deliveryCharge: availableItems.length ? DELIVERY_CHARGE : 0,
    total: subtotal - discount + (availableItems.length ? DELIVERY_CHARGE : 0)
  };
}

router.use(requireAuth, authorize('customer'));

router.get('/', async (req, res, next) => {
  try {
    const cart = await Cart.findOne({ customerId: req.authUser._id });
    return res.json({ cart: await serializeCart(cart) });
  } catch (error) {
    return next(error);
  }
});

router.post('/items', async (req, res, next) => {
  try {
    const { productId, quantity = 1 } = req.body;
    if (!hasOnlyKeys(req.body, ['productId', 'quantity']) || !isObjectId(productId)
      || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      return res.status(400).json({ message: 'A valid product ID and quantity from 1 to 50 are required.' });
    }

    const product = await Product.findById(productId);
    if (!isProductAvailable(product)) {
      return res.status(409).json({ message: 'This product is currently unavailable.' });
    }
    const cart = await getOrCreateCart(req.authUser._id);
    const result = await addQuantityToCart(cart._id, product, quantity);
    if (!result.updated) {
      if (result.maximumQuantity !== undefined) {
        return res.status(409).json({ message: `Only ${result.maximumQuantity} unit(s) are currently available.` });
      }
      return res.status(409).json({ message: 'Your cart changed. Please try again.' });
    }
    return res.json({ cart: await serializeCart(await Cart.findById(cart._id)) });
  } catch (error) {
    return next(error);
  }
});

router.patch('/items/:productId', async (req, res, next) => {
  try {
    const { productId } = req.params;
    const { quantity } = req.body;
    if (!isObjectId(productId) || !hasOnlyKeys(req.body, ['quantity'])
      || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      return res.status(400).json({ message: 'A valid product ID and quantity from 1 to 50 are required.' });
    }

    const cart = await Cart.findOne({ customerId: req.authUser._id });
    const item = cart?.items.find((entry) => entry.productId.toString() === productId);
    if (!item) return res.status(404).json({ message: 'Cart item not found.' });
    const product = await Product.findById(productId);
    if (!isProductAvailable(product) || quantity > maxForProduct(product)) {
      return res.status(409).json({ message: 'The requested quantity is not available in stock.' });
    }

    const updated = await Cart.updateOne(
      {
        _id: cart._id,
        items: { $elemMatch: { productId: product._id, quantity: item.quantity } }
      },
      {
        $set: {
          'items.$.quantity': quantity,
          'items.$.name': product.name,
          'items.$.image': product.image || '',
          'items.$.unit': product.unit || ''
        }
      }
    );
    if (updated.matchedCount !== 1) return res.status(409).json({ message: 'Your cart changed. Please try again.' });
    return res.json({ cart: await serializeCart(await Cart.findById(cart._id)) });
  } catch (error) {
    return next(error);
  }
});

router.delete('/items/:productId', async (req, res, next) => {
  try {
    const { productId } = req.params;
    if (!isObjectId(productId)) return res.status(400).json({ message: 'A valid product ID is required.' });
    const cart = await Cart.findOne({ customerId: req.authUser._id });
    if (!cart) return res.status(404).json({ message: 'Cart item not found.' });
    const removed = await Cart.updateOne(
      { _id: cart._id, 'items.productId': productId },
      { $pull: { items: { productId } } }
    );
    if (removed.matchedCount !== 1 || removed.modifiedCount !== 1) {
      return res.status(404).json({ message: 'Cart item not found.' });
    }
    return res.json({ cart: await serializeCart(await Cart.findById(cart._id)) });
  } catch (error) {
    return next(error);
  }
});

router.delete('/', async (req, res, next) => {
  try {
    await Cart.updateOne({ customerId: req.authUser._id }, { $set: { items: [] } });
    return res.json({ cart: await serializeCart(null) });
  } catch (error) {
    return next(error);
  }
});

router.post('/merge', async (req, res, next) => {
  try {
    const { items } = req.body;
    if (!hasOnlyKeys(req.body, ['items']) || !Array.isArray(items) || items.length > 100
      || items.some((item) => !item || !hasOnlyKeys(item, ['productId', 'quantity'])
        || !isObjectId(item.productId) || !Number.isInteger(item.quantity)
        || item.quantity < 1 || item.quantity > MAX_QUANTITY)) {
      return res.status(400).json({ message: 'The guest cart contains invalid items.' });
    }

    const additions = new Map();
    for (const item of items) {
      const id = item.productId.toLowerCase();
      additions.set(id, (additions.get(id) || 0) + item.quantity);
    }
    const cart = await getOrCreateCart(req.authUser._id);
    const products = additions.size
      ? await Product.find({ _id: { $in: [...additions.keys()] } })
      : [];
    const productById = new Map(products.map((product) => [product.id, product]));
    const issues = [];

    for (const [productId, addedQuantity] of additions) {
      const product = productById.get(productId);
      if (!isProductAvailable(product)) {
        issues.push({ productId, message: 'Unavailable products were not added.' });
        continue;
      }

      const result = await addQuantityToCart(cart._id, product, addedQuantity, true);
      if (result.adjusted) {
        issues.push({ productId, message: `Quantity adjusted to the ${result.maximumQuantity} unit stock limit.` });
      } else if (!result.updated) {
        issues.push({ productId, message: 'The cart changed while items were being merged. Review this product and try again.' });
      }
    }

    return res.json({ cart: await serializeCart(await Cart.findById(cart._id)), issues });
  } catch (error) {
    return next(error);
  }
});

export default router;
