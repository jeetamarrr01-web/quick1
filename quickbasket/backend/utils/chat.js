import Order from '../models/Order.js';

export const CLOSED_CHAT_STATUSES = ['delivered', 'cancelled'];
const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

export function chatRoomName(orderId) {
  return `chat:order:${orderId}`;
}

export function isChatOpen(order) {
  return !CLOSED_CHAT_STATUSES.includes(order.status);
}

export async function findChatOrder(userId, role, orderId) {
  if (typeof orderId !== 'string' || !OBJECT_ID_PATTERN.test(orderId)
    || !['customer', 'delivery'].includes(role)) return null;
  const filter = role === 'customer'
    ? { _id: orderId, customerId: userId }
    : { _id: orderId, deliveryPartner: userId };
  const order = await Order.findOne(filter)
    .select('_id customerId deliveryPartner status')
    .lean();
  return order?.deliveryPartner ? order : null;
}

export function serializeMessage(message) {
  return {
    id: String(message._id),
    orderId: String(message.orderId),
    senderRole: message.senderRole,
    clientMessageId: message.clientMessageId,
    text: message.text,
    createdAt: message.createdAt,
    deliveredAt: message.deliveredAt || null,
    readAt: message.readAt || null
  };
}
