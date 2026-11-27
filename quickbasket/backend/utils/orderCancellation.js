import Order from '../models/Order.js';
import Product from '../models/Product.js';
import { clearDeliveryLocation } from './deliveryTracking.js';

export const CANCELLABLE_ORDER_STATUSES = [
  'pending',
  'confirmed',
  'assigned',
  'picking',
  'ready'
];

export async function cancelOrder(filter, expectedStatus, reason = '') {
  if (!CANCELLABLE_ORDER_STATUSES.includes(expectedStatus)) return null;
  const cancelledAt = new Date();
  const order = await Order.findOneAndUpdate(
    { ...filter, status: expectedStatus },
    {
      $set: {
        status: 'cancelled',
        cancelledAt,
        cancelledFromStatus: expectedStatus,
        ...(reason ? { cancellationReason: reason } : {})
      },
      $push: { statusHistory: { status: 'cancelled', changedAt: cancelledAt } }
    },
    { new: true, runValidators: true }
  );
  if (!order) return null;

  for (const item of order.items) {
    if (!item.stockReserved || !item.productId) continue;
    await Product.updateOne(
      { _id: item.productId },
      {
        $inc: { stockQuantity: item.quantity },
        $set: { inStock: true }
      }
    );
  }
  await clearDeliveryLocation(order._id);
  return order;
}
