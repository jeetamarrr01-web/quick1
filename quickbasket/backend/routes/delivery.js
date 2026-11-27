import { Router } from 'express';
import mongoose from 'mongoose';
import DeliveryLocation from '../models/DeliveryLocation.js';
import Order from '../models/Order.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { authorize } from '../middleware/authorize.js';
import {
  clearDeliveryLocation,
  DELIVERY_LOCATION_ACTIVE_STATUSES,
  DELIVERY_LOCATION_MIN_DISTANCE_METERS,
  DELIVERY_LOCATION_RETENTION_MINUTES,
  DELIVERY_LOCATION_UPDATE_INTERVAL_MS,
  distanceInMeters
} from '../utils/deliveryTracking.js';

const router = Router();
const NEXT_DELIVERY_STATUS = {
  assigned: 'out_for_delivery',
  confirmed: 'picked_up',
  picking: 'picked_up',
  ready: 'picked_up',
  picked_up: 'in_transit',
  out_for_delivery: 'delivered',
  in_transit: 'delivered'
};
const PENDING_STATUSES = ['pending', 'confirmed', 'assigned', 'picking', 'ready'];
const ACTIVE_STATUSES = ['picked_up', 'out_for_delivery', 'in_transit'];
const ORDER_SUMMARY_FIELDS = [
  '_id', 'createdAt', 'customerName', 'phone', 'address', 'deliveryAddress',
  'items.name', 'items.image', 'items.unit', 'items.quantity', 'total',
  'paymentMethod', 'paymentStatus', 'status'
].join(' ');
const ORDER_DETAIL_FIELDS = [
  ORDER_SUMMARY_FIELDS, 'items.price', 'items.lineTotal', 'subtotal',
  'deliveryCharge', 'discount', 'statusHistory', 'deliveredAt', 'deliveryConfirmation'
].join(' ');

router.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  return next();
});

router.get('/orders/:orderId/location', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.orderId)) {
      return res.status(400).json({ message: 'Invalid order ID.' });
    }
    if (!['delivery', 'admin'].includes(req.authUser.role)) {
      return res.status(403).json({ message: 'You are not authorized to view delivery location.' });
    }
    const filter = { _id: req.params.orderId };
    if (req.authUser.role === 'delivery') filter.deliveryPartner = req.authUser._id;
    const order = await Order.findOne(filter).select('_id status deliveryPartner').lean();
    if (!order) return res.status(404).json({ message: 'Assigned delivery not found.' });
    if (!DELIVERY_LOCATION_ACTIVE_STATUSES.includes(order.status) || !order.deliveryPartner) {
      return res.json({ location: null });
    }
    if (req.authUser.role === 'admin') {
      const partner = await User.findById(order.deliveryPartner).select('isActive').lean();
      if (!partner?.isActive) return res.json({ location: null });
    }
    const location = await DeliveryLocation.findOne({
      orderId: order._id,
      deliveryPartnerId: order.deliveryPartner,
      active: true,
      expiresAt: { $gt: new Date() }
    }).select('latitude longitude recordedAt').lean();
    return res.json({
      location: location ? {
        latitude: location.latitude,
        longitude: location.longitude,
        recordedAt: location.recordedAt
      } : null
    });
  } catch (error) {
    return next(error);
  }
});

router.use(requireAuth, authorize('delivery'));

router.post('/location', async (req, res, next) => {
  try {
    const fields = Object.keys(req.body);
    if (fields.length !== 4
      || fields.some((field) => !['orderId', 'latitude', 'longitude', 'timestamp'].includes(field))
      || typeof req.body.orderId !== 'string'
      || !mongoose.isValidObjectId(req.body.orderId)) {
      return res.status(400).json({ message: 'Provide only a valid order ID, coordinates, and location timestamp.' });
    }
    const { latitude, longitude, timestamp } = req.body;
    const receivedAt = Date.now();
    if (typeof latitude !== 'number' || !Number.isFinite(latitude) || latitude < -90 || latitude > 90
      || typeof longitude !== 'number' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      return res.status(400).json({ message: 'Location coordinates are invalid.' });
    }
    if (!Number.isSafeInteger(timestamp)
      || timestamp < receivedAt - 5 * 60 * 1000
      || timestamp > receivedAt + 60 * 1000) {
      return res.status(400).json({ message: 'Location timestamp is invalid or too old.' });
    }

    const orderFilter = { _id: req.body.orderId, deliveryPartner: req.authUser._id };
    const order = await Order.findOne(orderFilter).select('_id customerId status').lean();
    if (!order) return res.status(404).json({ message: 'Assigned delivery not found.' });
    if (!DELIVERY_LOCATION_ACTIVE_STATUSES.includes(order.status)) {
      return res.status(409).json({ message: 'Location sharing is available only during an active delivery.' });
    }

    const existing = await DeliveryLocation.findOne({
      orderId: order._id,
      deliveryPartnerId: req.authUser._id,
      active: true
    }).select('_id latitude longitude recordedAt').lean();
    const now = new Date(receivedAt);
    if (existing) {
      const elapsed = receivedAt - new Date(existing.recordedAt).getTime();
      const distance = distanceInMeters(
        { latitude: existing.latitude, longitude: existing.longitude },
        { latitude, longitude }
      );
      if (elapsed < DELIVERY_LOCATION_UPDATE_INTERVAL_MS
        || distance < DELIVERY_LOCATION_MIN_DISTANCE_METERS) {
        return res.status(202).json({
          updated: false,
          retryAfterMs: Math.max(0, DELIVERY_LOCATION_UPDATE_INTERVAL_MS - elapsed)
        });
      }
      const updatedLocation = await DeliveryLocation.findOneAndUpdate({
        _id: existing._id,
        deliveryPartnerId: req.authUser._id,
        recordedAt: existing.recordedAt
      }, {
        $set: {
          latitude,
          longitude,
          recordedAt: now,
          expiresAt: new Date(receivedAt + DELIVERY_LOCATION_RETENTION_MINUTES * 60 * 1000),
          active: true
        }
      }, { new: true, runValidators: true }).select('recordedAt').lean();
      if (!updatedLocation) {
        return res.status(202).json({ updated: false, retryAfterMs: DELIVERY_LOCATION_UPDATE_INTERVAL_MS });
      }
    } else {
      try {
        await DeliveryLocation.create({
          orderId: order._id,
          customerId: order.customerId,
          deliveryPartnerId: req.authUser._id,
          latitude,
          longitude,
          recordedAt: now,
          expiresAt: new Date(receivedAt + DELIVERY_LOCATION_RETENTION_MINUTES * 60 * 1000),
          active: true
        });
      } catch (error) {
        if (error?.code === 11000) {
          return res.status(409).json({ message: 'A location update is already being processed. Try again shortly.' });
        }
        throw error;
      }
    }

    const [stillAssigned, partnerStillActive] = await Promise.all([
      Order.exists({
        ...orderFilter,
        status: { $in: DELIVERY_LOCATION_ACTIVE_STATUSES }
      }),
      User.exists({ _id: req.authUser._id, role: 'delivery', isActive: true })
    ]);
    if (!stillAssigned || !partnerStillActive) {
      await clearDeliveryLocation(order._id, req.authUser._id);
      return res.status(409).json({ message: 'This delivery is no longer active.' });
    }
    return res.status(202).json({ updated: true, recordedAt: now });
  } catch (error) {
    return next(error);
  }
});

router.delete('/location/:orderId', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.orderId)) {
      return res.status(400).json({ message: 'Invalid order ID.' });
    }
    const order = await Order.exists({
      _id: req.params.orderId,
      deliveryPartner: req.authUser._id
    });
    if (!order) return res.status(404).json({ message: 'Assigned delivery not found.' });
    await clearDeliveryLocation(req.params.orderId, req.authUser._id);
    return res.json({ stopped: true });
  } catch (error) {
    return next(error);
  }
});

function parsePagination(query, maxLimit = 50) {
  const rawPage = query.page === undefined ? '1' : String(query.page);
  const rawLimit = query.limit === undefined ? '20' : String(query.limit);
  if (!/^[1-9]\d*$/.test(rawPage) || !/^[1-9]\d*$/.test(rawLimit)) return null;
  const page = Number(rawPage);
  const limit = Number(rawLimit);
  if (!Number.isSafeInteger(page) || page > 100000 || !Number.isSafeInteger(limit) || limit > maxLimit) return null;
  return { page, limit, skip: (page - 1) * limit };
}

async function getAssignedOrders(req, res, next, defaultLimit = 20, maxLimit = 50) {
  try {
    const rawLimit = req.query.limit === undefined ? String(defaultLimit) : String(req.query.limit);
    const pagination = parsePagination({ ...req.query, limit: rawLimit }, maxLimit);
    if (!pagination) return res.status(400).json({ message: `Invalid page or limit. Limit must be between 1 and ${maxLimit}.` });

    const filter = { deliveryPartner: req.authUser._id };
    const status = req.query.status;
    if (status !== undefined) {
      const filters = {
        pending: PENDING_STATUSES.filter((value) => value !== 'assigned'),
        assigned: ['assigned'],
        out_for_delivery: ACTIVE_STATUSES,
        delivered: ['delivered']
      };
      if (typeof status !== 'string' || !Object.hasOwn(filters, status)) {
        return res.status(400).json({ message: 'Invalid delivery status filter.' });
      }
      filter.status = { $in: filters[status] };
    }

    const [orders, total] = await Promise.all([
      Order.find(filter).select(ORDER_SUMMARY_FIELDS).sort({ createdAt: -1 })
        .skip(pagination.skip).limit(pagination.limit).lean(),
      Order.countDocuments(filter)
    ]);
    return res.json({
      orders,
      pagination: {
        page: pagination.page,
        limit: pagination.limit,
        total,
        pages: Math.ceil(total / pagination.limit)
      }
    });
  } catch (error) {
    return next(error);
  }
}

router.get('/dashboard', async (req, res, next) => {
  try {
    const today = new Date();
    const startOfDay = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    const startOfTomorrow = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);
    const partnerFilter = { deliveryPartner: req.authUser._id };
    const [statsResult, recentOrders] = await Promise.all([
      Order.aggregate([
        { $match: partnerFilter },
        {
          $group: {
            _id: null,
            totalAssignedOrders: { $sum: 1 },
            pendingDeliveries: { $sum: { $cond: [{ $in: ['$status', PENDING_STATUSES] }, 1, 0] } },
            activeDeliveries: { $sum: { $cond: [{ $in: ['$status', ACTIVE_STATUSES] }, 1, 0] } },
            completedDeliveries: { $sum: { $cond: [{ $eq: ['$status', 'delivered'] }, 1, 0] } },
            cancelledDeliveries: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
            completedToday: {
              $sum: {
                $cond: [{
                  $and: [
                    { $eq: ['$status', 'delivered'] },
                    { $gte: ['$deliveredAt', startOfDay] },
                    { $lt: ['$deliveredAt', startOfTomorrow] }
                  ]
                }, 1, 0]
              }
            }
          }
        }
      ]),
      Order.find(partnerFilter).select(ORDER_SUMMARY_FIELDS).sort({ createdAt: -1 }).limit(5).lean()
    ]);
    const stats = statsResult[0] ? (({ _id, ...values }) => values)(statsResult[0]) : {
      totalAssignedOrders: 0,
      pendingDeliveries: 0,
      activeDeliveries: 0,
      completedDeliveries: 0,
      cancelledDeliveries: 0,
      completedToday: 0
    };
    return res.json({ stats, recentOrders });
  } catch (error) {
    return next(error);
  }
});

router.get('/orders', (req, res, next) => getAssignedOrders(req, res, next));
router.get('/assignments', (req, res, next) => getAssignedOrders(req, res, next, 100, 100));

router.get('/orders/:orderId', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.orderId)) {
      return res.status(400).json({ message: 'Invalid order ID.' });
    }
    const order = await Order.findOne({
      _id: req.params.orderId,
      deliveryPartner: req.authUser._id
    }).select(ORDER_DETAIL_FIELDS).lean();
    if (!order) return res.status(404).json({ message: 'Assigned delivery not found.' });
    return res.json({ order });
  } catch (error) {
    return next(error);
  }
});

async function updateDeliveryStatus(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.orderId)) {
      return res.status(400).json({ message: 'Invalid order ID.' });
    }
    const requestFields = Object.keys(req.body);
    if (typeof req.body.status !== 'string'
      || (req.body.status === 'delivered'
        ? requestFields.length !== 2 || req.body.confirmation !== 'recipient_received'
        : requestFields.length !== 1)) {
      return res.status(400).json({
        message: req.body.status === 'delivered'
          ? 'Confirm that the recipient has received the order.'
          : 'Provide only the next delivery status.'
      });
    }

    const validFromStatuses = Object.entries(NEXT_DELIVERY_STATUS)
      .filter(([, nextStatus]) => nextStatus === req.body.status)
      .map(([status]) => status);
    if (!validFromStatuses.length) {
      return res.status(400).json({ message: 'That delivery status transition is not allowed.' });
    }

    const changedAt = new Date();
    const update = {
      $set: { status: req.body.status },
      $push: { statusHistory: { status: req.body.status, changedAt, actor: req.authUser._id } }
    };
    if (req.body.status === 'delivered') {
      update.$set.deliveredAt = changedAt;
      update.$set.deliveryConfirmation = {
        method: 'recipient_acknowledgment',
        confirmedAt: changedAt,
        confirmedBy: req.authUser._id
      };
    }
    const updatedOrder = await Order.findOneAndUpdate(
      { _id: req.params.orderId, deliveryPartner: req.authUser._id, status: { $in: validFromStatuses } },
      update,
      { new: true, runValidators: true }
    ).select(ORDER_DETAIL_FIELDS).lean();
    if (updatedOrder) {
      if (req.body.status === 'delivered') await clearDeliveryLocation(updatedOrder._id);
      return res.json({ order: updatedOrder });
    }

    const currentOrder = await Order.findOne({
      _id: req.params.orderId,
      deliveryPartner: req.authUser._id
    }).select('status').lean();
    if (!currentOrder) return res.status(404).json({ message: 'Assigned delivery not found.' });
    if (!validFromStatuses.includes(currentOrder.status)) {
      return res.status(400).json({ message: 'That delivery status transition is not allowed.' });
    }
    return res.status(409).json({ message: 'The order status changed. Refresh and try again.' });
  } catch (error) {
    return next(error);
  }
}

router.patch('/orders/:orderId/status', updateDeliveryStatus);
router.patch('/assignments/:orderId/status', updateDeliveryStatus);

export default router;
