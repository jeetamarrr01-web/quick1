import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import Message from '../models/Message.js';
import Order from '../models/Order.js';
import User from '../models/User.js';
import { AUTH_COOKIE_NAME, verifySessionToken } from '../utils/auth.js';
import { findChatOrder, isChatOpen, serializeMessage, chatRoomName } from '../utils/chat.js';

const SOCKET_EVENT_LIMIT = 120;
const MESSAGE_LIMIT = 20;
const RATE_WINDOW_MS = 60 * 1000;
const MAX_JOINED_ORDERS = 5;
const MAX_READ_MESSAGE_IDS = 50;
const MESSAGE_ID_PATTERN = /^[\da-f]{8}-([\da-f]{4}-){3}[\da-f]{12}$/i;

class ChatError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function sessionCookie(cookieHeader) {
  if (typeof cookieHeader !== 'string') return null;
  const matches = cookieHeader.split(';').map((part) => part.trim())
    .filter((part) => part.startsWith(`${AUTH_COOKIE_NAME}=`));
  if (matches.length !== 1) return null;
  const value = matches[0].slice(AUTH_COOKIE_NAME.length + 1);
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

function socketAuthError(code = 'AUTH_REQUIRED') {
  const error = new Error(code === 'ROLE_FORBIDDEN'
    ? 'Chat is available to customers and delivery partners only.'
    : 'Authentication required.');
  error.data = { code };
  return error;
}

function allowedOrigins() {
  return (process.env.CLIENT_URL || 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function consumeLimit(bucketMap, key, limit, now) {
  const bucket = bucketMap.get(key);
  if (!bucket || now - bucket.startedAt >= RATE_WINDOW_MS) {
    bucketMap.set(key, { startedAt: now, count: 1 });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

function validObjectId(value) {
  return typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
}

function canonicalObjectId(value) {
  return String(new mongoose.Types.ObjectId(value));
}

function validPayload(payload, requiredKeys) {
  return payload && typeof payload === 'object' && !Array.isArray(payload)
    && Object.keys(payload).length === requiredKeys.length
    && requiredKeys.every((key) => Object.hasOwn(payload, key));
}

function acknowledgement(socket, callback, result) {
  if (typeof callback === 'function') callback(result);
  if (!result.ok) {
    socket.emit('chat:error', { code: result.code, message: result.message });
  }
}

function allowedError(error) {
  return error instanceof ChatError
    ? { ok: false, code: error.code, message: error.message }
    : { ok: false, code: 'CHAT_UNAVAILABLE', message: 'Chat is temporarily unavailable.' };
}

async function authenticateSocket(socket, next) {
  try {
    const token = sessionCookie(socket.handshake.headers.cookie);
    if (!token) return next(socketAuthError());
    const payload = verifySessionToken(token);
    if (typeof payload === 'string' || typeof payload.sub !== 'string'
      || !Number.isSafeInteger(payload.exp) || !Number.isSafeInteger(payload.sv)) {
      return next(socketAuthError());
    }
    const user = await User.findById(payload.sub).select('role isActive +sessionVersion').lean();
    if (!user || !user.isActive || payload.sv !== user.sessionVersion) {
      return next(socketAuthError());
    }
    if (!['customer', 'delivery'].includes(user.role)) {
      return next(socketAuthError('ROLE_FORBIDDEN'));
    }

    socket.data.auth = {
      userId: String(user._id),
      role: user.role,
      sessionVersion: user.sessionVersion,
      expiresAt: payload.exp * 1000
    };
    const expiryDelay = payload.exp * 1000 - Date.now();
    socket.data.expiryTimer = setTimeout(() => socket.disconnect(true), expiryDelay);
    socket.data.expiryTimer.unref?.();
    return next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) return next(socketAuthError());
    console.error('Socket authentication lookup failed:', error?.name || 'Error');
    const unavailable = new Error('Chat authentication is temporarily unavailable.');
    unavailable.data = { code: 'CHAT_UNAVAILABLE' };
    return next(unavailable);
  }
}

async function currentSocketUser(socket) {
  const auth = socket.data.auth;
  if (!auth || auth.expiresAt <= Date.now()) {
    socket.disconnect(true);
    throw new ChatError('AUTH_REQUIRED', 'Your session has expired. Sign in again.');
  }
  const user = await User.findById(auth.userId).select('role isActive +sessionVersion').lean();
  if (!user || !user.isActive || user.role !== auth.role || user.sessionVersion !== auth.sessionVersion) {
    socket.disconnect(true);
    throw new ChatError('AUTH_REQUIRED', 'Your session is no longer valid. Sign in again.');
  }
  return user;
}

async function currentMembers(io, orderId, roomName) {
  const order = await Order.findById(orderId)
    .select('_id customerId deliveryPartner')
    .lean();
  if (!order?.customerId || !order.deliveryPartner) return [];
  const members = new Map([
    [String(order.customerId), 'customer'],
    [String(order.deliveryPartner), 'delivery']
  ]);
  const users = await User.find({
    _id: { $in: [...members.keys()] },
    isActive: true
  }).select('role +sessionVersion').lean();
  const authorized = new Map(users.map((user) => [
    String(user._id),
    { role: user.role, sessionVersion: user.sessionVersion }
  ]));
  const roomSockets = await io.in(roomName).fetchSockets();
  return roomSockets.filter((socket) => {
    const auth = socket.data.auth;
    const member = auth && authorized.get(auth.userId);
    return member
      && member.role === members.get(auth.userId)
      && member.role === auth.role
      && member.sessionVersion === auth.sessionVersion
      && auth.expiresAt > Date.now();
  });
}

async function emitToCurrentMembers(io, orderId, event, payload) {
  const room = chatRoomName(orderId);
  const sockets = await currentMembers(io, orderId, room);
  for (const socket of sockets) socket.emit(event, payload);
}

export function createChatSocketServer(httpServer) {
  const origins = allowedOrigins();
  const io = new Server(httpServer, {
    cors: {
      origin(origin, callback) {
        callback(null, typeof origin === 'string' && origins.includes(origin));
      },
      credentials: true
    },
    allowRequest(request, callback) {
      const origin = request.headers.origin;
      callback(null, typeof origin === 'string' && origins.includes(origin));
    },
    maxHttpBufferSize: 16 * 1024
  });
  const messageBuckets = new Map();
  let rateBucketChecks = 0;

  io.use(authenticateSocket);
  io.on('connection', (socket) => {
    socket.data.joinedOrders = new Set();
    socket.data.eventBucket = { startedAt: Date.now(), count: 0 };
    socket.on('disconnect', () => clearTimeout(socket.data.expiryTimer));
    socket.onAny(() => {
      const now = Date.now();
      const bucket = socket.data.eventBucket;
      if (now - bucket.startedAt >= RATE_WINDOW_MS) {
        bucket.startedAt = now;
        bucket.count = 0;
      }
      if (bucket.count >= SOCKET_EVENT_LIMIT) {
        socket.data.eventLimitExceeded = true;
        socket.disconnect(true);
        return;
      }
      bucket.count += 1;
    });

    async function handleEvent(eventName, payload, callback, handler, isMessage = false) {
      if (socket.data.eventLimitExceeded) return;
      const now = Date.now();
      const userId = socket.data.auth.userId;
      if (isMessage && !consumeLimit(messageBuckets, userId, MESSAGE_LIMIT, now)) {
        acknowledgement(socket, callback, {
          ok: false,
          code: 'RATE_LIMITED',
          message: 'You have sent too many messages. Please wait before sending more.'
        });
        return;
      }
      rateBucketChecks += 1;
      if (rateBucketChecks % 200 === 0) {
        for (const [key, bucket] of messageBuckets) {
          if (now - bucket.startedAt >= RATE_WINDOW_MS * 2) messageBuckets.delete(key);
        }
      }

      try {
        const user = await currentSocketUser(socket);
        const result = await handler(user);
        acknowledgement(socket, callback, { ok: true, ...result });
      } catch (error) {
        if (!(error instanceof ChatError)) {
          console.error(`Chat ${eventName} handler failed:`, error?.name || 'Error');
        }
        acknowledgement(socket, callback, allowedError(error));
      }
    }

    socket.on('chat:join', (payload, callback) => {
      void handleEvent('chat:join', payload, callback, async (user) => {
        if (!validPayload(payload, ['orderId']) || !validObjectId(payload.orderId)) {
          throw new ChatError('INVALID_PAYLOAD', 'Provide a valid order ID.');
        }
        const orderId = canonicalObjectId(payload.orderId);
        if (!socket.data.joinedOrders.has(orderId)
          && socket.data.joinedOrders.size >= MAX_JOINED_ORDERS) {
          throw new ChatError('RATE_LIMITED', 'Too many open conversations on this connection.');
        }
        const order = await findChatOrder(user._id, user.role, orderId);
        if (!order) throw new ChatError('CONVERSATION_NOT_FOUND', 'Conversation not found.');
        const room = chatRoomName(String(order._id));
        await socket.join(room);
        socket.data.joinedOrders.add(String(order._id));
        return { orderId: String(order._id), chatOpen: isChatOpen(order) };
      });
    });

    socket.on('chat:leave', (payload, callback) => {
      void handleEvent('chat:leave', payload, callback, async () => {
        if (!validPayload(payload, ['orderId']) || !validObjectId(payload.orderId)) {
          throw new ChatError('INVALID_PAYLOAD', 'Provide a valid order ID.');
        }
        const orderId = canonicalObjectId(payload.orderId);
        await socket.leave(chatRoomName(orderId));
        socket.data.joinedOrders.delete(orderId);
        return { orderId };
      });
    });

    socket.on('message:send', (payload, callback) => {
      void handleEvent('message:send', payload, callback, async (user) => {
        if (!validPayload(payload, ['orderId', 'text', 'clientMessageId'])
          || !validObjectId(payload.orderId)
          || typeof payload.text !== 'string'
          || typeof payload.clientMessageId !== 'string'
          || !MESSAGE_ID_PATTERN.test(payload.clientMessageId)) {
          throw new ChatError('INVALID_PAYLOAD', 'Message content or identifier is invalid.');
        }
        const text = payload.text.trim();
        if (!text || text.length > 1000) {
          throw new ChatError('INVALID_MESSAGE', 'Messages must contain 1-1,000 characters.');
        }
        const orderId = canonicalObjectId(payload.orderId);
        if (!socket.data.joinedOrders.has(orderId)) {
          throw new ChatError('JOIN_REQUIRED', 'Join this conversation before sending a message.');
        }
        const order = await findChatOrder(user._id, user.role, orderId);
        if (!order) throw new ChatError('CONVERSATION_NOT_FOUND', 'Conversation not found.');
        if (!isChatOpen(order)) {
          throw new ChatError('CHAT_CLOSED', 'Messaging is closed for this order.');
        }

        const existing = await Message.findOne({
          senderId: user._id,
          clientMessageId: payload.clientMessageId
        }).lean();
        if (existing) {
          if (String(existing.orderId) !== orderId || existing.text !== text) {
            throw new ChatError('DUPLICATE_ID_CONFLICT', 'This message identifier was already used.');
          }
          return { message: serializeMessage(existing), duplicate: true };
        }

        const recipientId = user.role === 'customer' ? order.deliveryPartner : order.customerId;
        let message;
        try {
          message = await Message.create({
            orderId: order._id,
            deliveryPartnerId: order.deliveryPartner,
            senderId: user._id,
            senderRole: user.role,
            recipientId,
            clientMessageId: payload.clientMessageId,
            text
          });
        } catch (error) {
          if (error?.code !== 11000) throw error;
          const duplicate = await Message.findOne({
            senderId: user._id,
            clientMessageId: payload.clientMessageId
          }).lean();
          if (!duplicate || String(duplicate.orderId) !== orderId || duplicate.text !== text) {
            throw new ChatError('DUPLICATE_ID_CONFLICT', 'This message identifier was already used.');
          }
          return { message: serializeMessage(duplicate), duplicate: true };
        }

        const currentOrder = await findChatOrder(user._id, user.role, orderId);
        if (!currentOrder || !isChatOpen(currentOrder)
          || String(currentOrder.deliveryPartner) !== String(order.deliveryPartner)
          || String(currentOrder.customerId) !== String(order.customerId)) {
          await Message.deleteOne({ _id: message._id, senderId: user._id });
          throw new ChatError('CHAT_CLOSED', 'This conversation changed and is no longer available.');
        }

        const serialized = serializeMessage(message);
        await emitToCurrentMembers(io, order._id, 'message:new', serialized);
        return { message: serialized, duplicate: false };
      }, true);
    });

    async function updateReceipt(eventName, payload, callback, field) {
      void handleEvent(eventName, payload, callback, async (user) => {
        if (!validPayload(payload, ['orderId', 'messageIds'])
          || !validObjectId(payload.orderId)
          || !Array.isArray(payload.messageIds)
          || payload.messageIds.length > MAX_READ_MESSAGE_IDS
          || payload.messageIds.some((id) => !validObjectId(id))) {
          throw new ChatError('INVALID_PAYLOAD', 'Message receipt data is invalid.');
        }
        const orderId = canonicalObjectId(payload.orderId);
        const normalizedMessageIds = [...new Set(payload.messageIds.map(canonicalObjectId))];
        if (!socket.data.joinedOrders.has(orderId)) {
          throw new ChatError('JOIN_REQUIRED', 'Join this conversation first.');
        }
        const order = await findChatOrder(user._id, user.role, orderId);
        if (!order) throw new ChatError('CONVERSATION_NOT_FOUND', 'Conversation not found.');
        const query = {
          orderId: order._id,
          _id: { $in: normalizedMessageIds },
          recipientId: user._id,
          senderId: { $ne: user._id },
          [field]: null
        };
        const unread = await Message.find(query).select('_id').lean();
        const messageIds = unread.map((message) => String(message._id));
        if (!messageIds.length) return { orderId, messageIds: [] };
        const changedAt = new Date();
        await Message.updateMany(
          { ...query, _id: { $in: unread.map((message) => message._id) } },
          { $set: { [field]: changedAt } }
        );
        await emitToCurrentMembers(io, order._id, 'message:status', {
          orderId,
          messageIds,
          [field]: changedAt
        });
        return { orderId, messageIds, [field]: changedAt };
      });
    }

    socket.on('message:delivered', (payload, callback) => {
      updateReceipt('message:delivered', payload, callback, 'deliveredAt');
    });
    socket.on('message:read', (payload, callback) => {
      updateReceipt('message:read', payload, callback, 'readAt');
    });
  });

  return io;
}
