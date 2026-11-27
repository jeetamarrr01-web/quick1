import { Router } from 'express';
import mongoose from 'mongoose';
import Cart from '../models/Cart.js';
import DeliveryLocation from '../models/DeliveryLocation.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { authorize } from '../middleware/authorize.js';
import { formatDeliveryAddress } from '../controllers/accountController.js';
import { DELIVERY_CHARGE, effectiveProductPrice } from '../utils/pricing.js';
import { cancelOrder, CANCELLABLE_ORDER_STATUSES } from '../utils/orderCancellation.js';
import { DELIVERY_LOCATION_ACTIVE_STATUSES } from '../utils/deliveryTracking.js';

const router = Router();
const isObjectId = (value) => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const unavailableMessage = 'A product in your cart is no longer available in the requested quantity.';

function stockFilter(product, quantity) {
  const filter = { _id: product._id, inStock: { $ne: false }, price: product.price };
  filter.discountPrice = product.discountPrice === undefined
    ? { $exists: false }
    : product.discountPrice;
  if (Number.isInteger(product.stockQuantity)) filter.stockQuantity = { $gte: quantity };
  else filter.stockQuantity = { $exists: false };
  return filter;
}

async function rollbackStock(reservations) {
  while (reservations.length) {
    const reservation = reservations.pop();
    if (!reservation.tracked) continue;
    await Product.updateOne(
      { _id: reservation.productId },
      { $inc: { stockQuantity: reservation.quantity } }
    );
  }
}

function orderResponse(res, order, status = 201, cartCleared = true) {
  return res.status(status).json({
    message: 'Order placed successfully.',
    cartCleared,
    order
  });
}

router.post('/', requireAuth, authorize('customer'), async (req, res, next) => {
  const reservations = [];
  try {
    const { addressId, checkoutKey } = req.body;
    if (Object.keys(req.body).some((key) => !['addressId', 'checkoutKey'].includes(key))
      || !isObjectId(addressId)
      || (checkoutKey !== undefined && (typeof checkoutKey !== 'string'
        || !/^[a-zA-Z0-9._:-]{16,100}$/.test(checkoutKey)))) {
      return res.status(400).json({ message: 'Select a saved delivery address and provide a valid checkout key.' });
    }

    if (checkoutKey) {
      const existingOrder = await Order.findOne({ customerId: req.authUser._id, checkoutKey });
      if (existingOrder) return orderResponse(res, existingOrder, 200, false);
    }

    const savedAddress = req.authUser.addresses.id(addressId);
    if (!savedAddress) return res.status(400).json({ message: 'Select one of your saved delivery addresses.' });

    const cart = await Cart.findOne({ customerId: req.authUser._id });
    if (!cart?.items.length) return res.status(400).json({ message: 'Your cart is empty.' });
    const quantityById = new Map();
    for (const item of cart.items) {
      const productId = item.productId.toString();
      quantityById.set(productId, (quantityById.get(productId) || 0) + item.quantity);
    }
    const products = await Product.find({ _id: { $in: [...quantityById.keys()] } });
    const productById = new Map(products.map((product) => [product.id, product]));
    const orderItems = [];

    for (const [productId, quantity] of quantityById) {
      const product = productById.get(productId);
      if (!product || product.inStock === false
        || (Number.isInteger(product.stockQuantity) && product.stockQuantity < quantity)) {
        return res.status(409).json({ message: unavailableMessage });
      }
      const unitPrice = effectiveProductPrice(product);
      orderItems.push({
        product,
        quantity,
        item: {
          productId: product._id,
          name: product.name,
          image: product.image || '',
          unit: product.unit || '',
          price: unitPrice,
          quantity,
          lineTotal: roundMoney(unitPrice * quantity),
          stockReserved: Number.isInteger(product.stockQuantity)
        }
      });
    }

    const subtotal = roundMoney(orderItems.reduce(
      (sum, entry) => sum + entry.product.price * entry.quantity,
      0
    ));
    const discount = roundMoney(orderItems.reduce(
      (sum, entry) => sum + (entry.product.price - effectiveProductPrice(entry.product)) * entry.quantity,
      0
    ));
    const total = roundMoney(subtotal - discount + DELIVERY_CHARGE);

    for (const { product, quantity } of [...orderItems].sort((a, b) => a.product.id.localeCompare(b.product.id))) {
      const tracked = Number.isInteger(product.stockQuantity);
      const update = tracked
        ? { $inc: { stockQuantity: -quantity } }
        : { $set: { inStock: true } };
      const result = await Product.updateOne(stockFilter(product, quantity), update);
      if (result.matchedCount !== 1) {
        await rollbackStock(reservations);
        if (checkoutKey) {
          const existingOrder = await Order.findOne({ customerId: req.authUser._id, checkoutKey });
          if (existingOrder) return orderResponse(res, existingOrder, 200, false);
        }
        return res.status(409).json({ message: unavailableMessage });
      }
      if (tracked) reservations.push({ productId: product._id, quantity, tracked });
    }

    const order = await Order.create({
      customerId: req.authUser._id,
      customerName: savedAddress.fullName,
      phone: savedAddress.phone,
      address: formatDeliveryAddress(savedAddress),
      deliveryAddress: {
        fullName: savedAddress.fullName,
        phone: savedAddress.phone,
        houseFlat: savedAddress.houseFlat,
        street: savedAddress.street,
        landmark: savedAddress.landmark,
        city: savedAddress.city,
        state: savedAddress.state,
        pincode: savedAddress.pincode,
        type: savedAddress.type
      },
      items: orderItems.map(({ item }) => item),
      subtotal,
      deliveryCharge: DELIVERY_CHARGE,
      discount,
      total,
      paymentStatus: 'pending',
      statusHistory: [{ status: 'confirmed', changedAt: new Date() }],
      ...(checkoutKey ? { checkoutKey } : {})
    });

    try {
      await Cart.deleteOne({ _id: cart._id, customerId: req.authUser._id });
    } catch (cleanupError) {
      console.error('Order placed but cart cleanup failed:', cleanupError);
      return orderResponse(res, order, 201, false);
    }
    return orderResponse(res, order);
  } catch (error) {
    try {
      await rollbackStock(reservations);
    } catch (rollbackError) {
      console.error('Unable to restore reserved product stock after checkout failure:', rollbackError);
      return next(rollbackError);
    }
    if (error?.code === 11000 && req.body.checkoutKey) {
      try {
        const existingOrder = await Order.findOne({
          customerId: req.authUser._id,
          checkoutKey: req.body.checkoutKey
        });
        if (existingOrder) return orderResponse(res, existingOrder, 200, false);
      } catch (lookupError) {
        return next(lookupError);
      }
    }
    return next(error);
  }
});

async function listCustomerOrders(req, res, next, legacy = false) {
  try {
    const rawPage = req.query.page === undefined ? 1
      : typeof req.query.page === 'string' && /^\d+$/.test(req.query.page) ? Number(req.query.page) : NaN;
    const rawLimit = req.query.limit === undefined ? (legacy ? 100 : 10)
      : typeof req.query.limit === 'string' && /^\d+$/.test(req.query.limit) ? Number(req.query.limit) : NaN;
    if (!Number.isInteger(rawPage) || rawPage < 1 || rawPage > 100000
      || !Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 100) {
      return res.status(400).json({ message: 'Page and limit must be positive integers; limit cannot exceed 100.' });
    }

    const filter = { customerId: req.authUser._id };
    const [orders, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1, _id: -1 }).skip((rawPage - 1) * rawLimit).limit(rawLimit),
      Order.countDocuments(filter)
    ]);
    return res.json({
      orders,
      pagination: {
        page: rawPage,
        limit: rawLimit,
        total,
        pages: Math.ceil(total / rawLimit)
      }
    });
  } catch (error) {
    return next(error);
  }
}

router.get('/my-orders', requireAuth, authorize('customer'), (req, res, next) => {
  return listCustomerOrders(req, res, next);
});

router.get('/mine', requireAuth, authorize('customer'), (req, res, next) => {
  return listCustomerOrders(req, res, next, true);
});

router.get('/:orderId/tracking', requireAuth, authorize('customer'), async (req, res, next) => {
  try {
    res.set('Cache-Control', 'private, no-store');
    if (!mongoose.isValidObjectId(req.params.orderId)) {
      return res.status(400).json({ message: 'Invalid order ID.' });
    }
    const order = await Order.findOne({
      _id: req.params.orderId,
      customerId: req.authUser._id
    }).select('_id createdAt status statusHistory deliveryPartner deliveryAddress address').lean();
    if (!order) return res.status(404).json({ message: 'Order not found.' });

    const activeDelivery = DELIVERY_LOCATION_ACTIVE_STATUSES.includes(order.status)
      && Boolean(order.deliveryPartner);
    const [deliveryPartner, location] = await Promise.all([
      order.deliveryPartner
        ? User.findById(order.deliveryPartner).select('name isActive').lean()
        : null,
      activeDelivery
        ? DeliveryLocation.findOne({
          orderId: order._id,
          deliveryPartnerId: order.deliveryPartner,
          active: true,
          expiresAt: { $gt: new Date() }
        }).select('latitude longitude recordedAt').lean()
        : null
    ]);

    return res.json({
      order: {
        _id: order._id,
        createdAt: order.createdAt,
        status: order.status,
        statusHistory: (order.statusHistory || []).map(({ status, changedAt }) => ({ status, changedAt })),
        deliveryAddress: order.deliveryAddress,
        address: order.address,
        deliveryPartner: deliveryPartner ? { name: deliveryPartner.name } : null
      },
      location: activeDelivery && deliveryPartner?.isActive && location ? {
        latitude: location.latitude,
        longitude: location.longitude,
        recordedAt: location.recordedAt
      } : null
    });
  } catch (error) {
    return next(error);
  }
});

router.get('/:orderId', requireAuth, authorize('customer'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.orderId)) {
      return res.status(400).json({ message: 'Invalid order ID.' });
    }
    const order = await Order.findOne({ _id: req.params.orderId, customerId: req.authUser._id });
    if (!order) return res.status(404).json({ message: 'Order not found.' });
    return res.json({ order });
  } catch (error) {
    return next(error);
  }
});

router.patch('/:orderId/cancel', requireAuth, authorize('customer'), async (req, res, next) => {
  try {
    if (!isObjectId(req.params.orderId)) {
      return res.status(400).json({ message: 'Invalid order ID.' });
    }
    if (Object.keys(req.body).some((key) => key !== 'reason')
      || (req.body.reason !== undefined
        && (typeof req.body.reason !== 'string' || req.body.reason.trim().length > 500))) {
      return res.status(400).json({ message: 'Cancellation reason must be text no longer than 500 characters.' });
    }

    const filter = { _id: req.params.orderId, customerId: req.authUser._id };
    const currentOrder = await Order.findOne(filter);
    if (!currentOrder) return res.status(404).json({ message: 'Order not found.' });
    if (currentOrder.status === 'cancelled') {
      return res.json({ message: 'This order has already been cancelled.', order: currentOrder });
    }
    if (!CANCELLABLE_ORDER_STATUSES.includes(currentOrder.status)) {
      return res.status(409).json({ message: 'This order can no longer be cancelled after delivery dispatch.' });
    }

    const order = await cancelOrder(filter, currentOrder.status, req.body.reason?.trim() || '');
    if (!order) {
      return res.status(409).json({ message: 'The order status changed. Refresh the order and try again.' });
    }
    return res.json({ message: 'Your order has been cancelled.', order });
  } catch (error) {
    return next(error);
  }
});

export default router;
