import { Router } from 'express';
import Message from '../models/Message.js';
import Order from '../models/Order.js';
import { requireAuth } from '../middleware/auth.js';
import { authorize } from '../middleware/authorize.js';
import { findChatOrder, isChatOpen, serializeMessage } from '../utils/chat.js';

const router = Router();
const MESSAGE_FIELDS = 'orderId senderRole clientMessageId text createdAt deliveredAt readAt';
const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

router.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
}, requireAuth, authorize('customer', 'delivery'));

router.get('/unread-count', async (req, res, next) => {
  try {
    const orderFilter = req.authUser.role === 'customer'
      ? { customerId: req.authUser._id, deliveryPartner: { $ne: null } }
      : { deliveryPartner: req.authUser._id };
    const orderIds = await Order.distinct('_id', orderFilter);
    if (!orderIds.length) return res.json({ total: 0, orders: {} });

    const counts = await Message.aggregate([
      {
        $match: {
          orderId: { $in: orderIds },
          recipientId: req.authUser._id,
          readAt: null
        }
      },
      { $group: { _id: '$orderId', count: { $sum: 1 } } }
    ]);
    const orders = Object.fromEntries(counts.map(({ _id, count }) => [String(_id), count]));
    return res.json({
      total: counts.reduce((sum, entry) => sum + entry.count, 0),
      orders
    });
  } catch (error) {
    return next(error);
  }
});

router.get('/orders/:orderId/messages', async (req, res, next) => {
  try {
    if (!OBJECT_ID_PATTERN.test(req.params.orderId)) {
      return res.status(400).json({ message: 'Invalid order ID.' });
    }
    const order = await findChatOrder(req.authUser._id, req.authUser.role, req.params.orderId);
    if (!order) return res.status(404).json({ message: 'Conversation not found.' });

    const rawLimit = req.query.limit === undefined ? '30' : String(req.query.limit);
    if (!/^[1-9]\d*$/.test(rawLimit) || Number(rawLimit) > 50) {
      return res.status(400).json({ message: 'Message limit must be between 1 and 50.' });
    }
    const limit = Number(rawLimit);
    const filter = { orderId: order._id };
    if (req.authUser.role === 'delivery') {
      filter.deliveryPartnerId = order.deliveryPartner;
    }
    if (req.query.before !== undefined) {
      const before = String(req.query.before);
      if (!OBJECT_ID_PATTERN.test(before)) {
        return res.status(400).json({ message: 'Invalid message cursor.' });
      }
      const cursor = await Message.findOne({ _id: before, orderId: order._id })
        .select('_id createdAt')
        .lean();
      if (!cursor) return res.status(400).json({ message: 'Invalid message cursor.' });
      filter.$or = [
        { createdAt: { $lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, _id: { $lt: cursor._id } }
      ];
    }

    const documents = await Message.find(filter)
      .select(MESSAGE_FIELDS)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .lean();
    const hasMore = documents.length > limit;
    const page = documents.slice(0, limit).reverse();
    return res.json({
      messages: page.map(serializeMessage),
      chatOpen: isChatOpen(order),
      pagination: {
        limit,
        hasMore,
        nextCursor: hasMore && page.length ? String(page[0]._id) : null
      }
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
