import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { performance } from 'node:perf_hooks';
import { io as createClient } from 'socket.io-client';
import request from 'supertest';
import { after, before, test } from 'node:test';

process.env.JWT_SECRET = 'chat-tests-secret-with-more-than-thirty-two-characters';
process.env.CLIENT_URL = 'http://localhost:3000';

const [
  { default: app },
  { default: User },
  { default: Order },
  { default: Message },
  { createChatSocketServer },
  { createSessionToken, AUTH_COOKIE_NAME }
] = await Promise.all([
  import('../app.js'),
  import('../models/User.js'),
  import('../models/Order.js'),
  import('../models/Message.js'),
  import('../socket/chatServer.js'),
  import('../utils/auth.js')
]);

const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/quickbasket';
const testDatabase = `quickbasket_chat_test_${process.pid}`;
let httpServer;
let socketServer;
let serverUrl;
let customer;
let otherCustomer;
let deliveryPartner;
let otherPartner;
let admin;
let order;
let otherOrder;

function createOrder(customerUser, partner, status = 'assigned') {
  return Order.create({
    customerId: customerUser._id,
    deliveryPartner: partner._id,
    customerName: customerUser.name,
    phone: '9876543210',
    address: '22 Orchard Road, Gurugram, Haryana 122001',
    deliveryAddress: {
      fullName: customerUser.name,
      phone: '9876543210',
      houseFlat: '22 Orchard Road',
      city: 'Gurugram',
      state: 'Haryana',
      pincode: '122001',
      type: 'home'
    },
    items: [{ productId: new mongoose.Types.ObjectId(), name: 'Test Apples', price: 100, quantity: 1 }],
    subtotal: 100,
    total: 100,
    status,
    statusHistory: [{ status, changedAt: new Date() }]
  });
}

function sessionCookie(user) {
  return `${AUTH_COOKIE_NAME}=${createSessionToken(user)}`;
}

function socketClient(user) {
  const socket = createClient(serverUrl, {
    autoConnect: false,
    reconnection: false,
    transports: ['websocket'],
    extraHeaders: {
      Cookie: sessionCookie(user),
      Origin: 'http://localhost:3000'
    }
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error('Socket connection timed out.'));
    }, 5000);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('connect_error', (error) => {
      clearTimeout(timer);
      socket.disconnect();
      reject(error);
    });
    socket.connect();
  });
}

function socketAck(socket, event, payload) {
  return new Promise((resolve, reject) => {
    socket.timeout(5000).emit(event, payload, (error, response) => {
      if (error) reject(error);
      else resolve(response);
    });
  });
}

function nextSocketEvent(socket, event) {
  return new Promise((resolve) => socket.once(event, resolve));
}

before(async () => {
  await mongoose.connect(mongoUri, { dbName: testDatabase, serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
  const passwordHash = 'unused-chat-test-password-hash';
  [customer, otherCustomer, deliveryPartner, otherPartner, admin] = await Promise.all([
    User.create({ name: 'Chat Customer', email: 'chat-customer@test.local', passwordHash, role: 'customer' }),
    User.create({ name: 'Other Customer', email: 'other-chat-customer@test.local', passwordHash, role: 'customer' }),
    User.create({ name: 'Chat Courier', email: 'chat-courier@test.local', passwordHash, role: 'delivery' }),
    User.create({ name: 'Other Courier', email: 'other-chat-courier@test.local', passwordHash, role: 'delivery' }),
    User.create({ name: 'Chat Admin', email: 'chat-admin@test.local', passwordHash, role: 'admin' })
  ]);
  [order, otherOrder] = await Promise.all([
    createOrder(customer, deliveryPartner),
    createOrder(otherCustomer, otherPartner)
  ]);
  await Message.init();

  httpServer = createServer(app);
  socketServer = createChatSocketServer(httpServer);
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  serverUrl = `http://127.0.0.1:${httpServer.address().port}`;
});

after(async () => {
  if (socketServer) await new Promise((resolve) => socketServer.close(resolve));
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('chat history and unread counts are private, paginated, and uncached', async (t) => {
  await request(app).get(`/api/chat/orders/${order.id}/messages`).expect(401);
  await request(app).get('/api/chat/unread-count').expect(401);

  const messages = await Message.create([
    {
      orderId: order._id,
      deliveryPartnerId: deliveryPartner._id,
      senderId: customer._id,
      senderRole: 'customer',
      recipientId: deliveryPartner._id,
      clientMessageId: '00000000-0000-4000-8000-000000000001',
      text: 'First message'
    },
    {
      orderId: order._id,
      deliveryPartnerId: deliveryPartner._id,
      senderId: customer._id,
      senderRole: 'customer',
      recipientId: deliveryPartner._id,
      clientMessageId: '00000000-0000-4000-8000-000000000002',
      text: 'Second message'
    },
    {
      orderId: order._id,
      deliveryPartnerId: deliveryPartner._id,
      senderId: deliveryPartner._id,
      senderRole: 'delivery',
      recipientId: customer._id,
      clientMessageId: '00000000-0000-4000-8000-000000000003',
      text: 'Courier reply'
    }
  ]);
  const customerCookie = sessionCookie(customer);
  const partnerCookie = sessionCookie(deliveryPartner);
  const otherCookie = sessionCookie(otherCustomer);

  await request(app).get(`/api/chat/orders/${order.id}/messages`)
    .set('Cookie', otherCookie).expect(404);
  await request(app).get(`/api/chat/orders/${otherOrder.id}/messages`)
    .set('Cookie', customerCookie).expect(404);
  await request(app).get(`/api/chat/orders/${order.id}/messages?limit=51`)
    .set('Cookie', customerCookie).expect(400);
  await request(app).get('/api/chat/orders/abcdefghijkl/messages')
    .set('Cookie', customerCookie).expect(400);
  await request(app).get(`/api/chat/orders/${order.id}/messages?before=abcdefghijkl`)
    .set('Cookie', customerCookie).expect(400);

  const apiStartedAt = performance.now();
  const firstPage = await request(app).get(`/api/chat/orders/${order.id}/messages?limit=2`)
    .set('Cookie', customerCookie).expect(200);
  t.diagnostic(`Chat history API round trip: ${(performance.now() - apiStartedAt).toFixed(1)} ms (local Supertest and MongoDB).`);
  assert.equal(firstPage.headers['cache-control'], 'private, no-store');
  assert.equal(firstPage.body.messages.length, 2);
  assert.equal(firstPage.body.messages[0].text, 'Second message');
  assert.equal(firstPage.body.messages[1].text, 'Courier reply');
  assert.equal(firstPage.body.pagination.hasMore, true);
  assert.equal(Object.hasOwn(firstPage.body.messages[0], 'senderId'), false);
  assert.equal(Object.hasOwn(firstPage.body.messages[0], 'recipientId'), false);

  const olderPage = await request(app)
    .get(`/api/chat/orders/${order.id}/messages?limit=2&before=${firstPage.body.pagination.nextCursor}`)
    .set('Cookie', customerCookie).expect(200);
  assert.deepEqual(olderPage.body.messages.map(({ text }) => text), ['First message']);
  const queryStartedAt = performance.now();
  await Message.find({ orderId: order._id })
    .select('text createdAt')
    .sort({ createdAt: -1, _id: -1 })
    .limit(30)
    .lean();
  t.diagnostic(`MongoDB paginated history query: ${(performance.now() - queryStartedAt).toFixed(1)} ms (local test database).`);

  const customerUnread = await request(app).get('/api/chat/unread-count')
    .set('Cookie', customerCookie).expect(200);
  const partnerUnread = await request(app).get('/api/chat/unread-count')
    .set('Cookie', partnerCookie).expect(200);
  assert.equal(customerUnread.body.total, 1);
  assert.equal(partnerUnread.body.total, 2);
  assert.equal(customerUnread.headers['cache-control'], 'private, no-store');
  assert.equal(messages.length, 3);

  const reassignedOrder = await createOrder(customer, deliveryPartner);
  await Message.create({
    orderId: reassignedOrder._id,
    deliveryPartnerId: deliveryPartner._id,
    senderId: customer._id,
    senderRole: 'customer',
    recipientId: deliveryPartner._id,
    clientMessageId: '00000000-0000-4000-8000-000000000004',
    text: 'Previous partner conversation'
  });
  await Order.updateOne({ _id: reassignedOrder._id }, { $set: { deliveryPartner: otherPartner._id } });
  const newPartnerHistory = await request(app)
    .get(`/api/chat/orders/${reassignedOrder.id}/messages`)
    .set('Cookie', sessionCookie(otherPartner)).expect(200);
  assert.equal(newPartnerHistory.body.messages.length, 0);
  await request(app).get(`/api/chat/orders/${reassignedOrder.id}/messages`)
    .set('Cookie', partnerCookie).expect(404);
  const customerHistory = await request(app)
    .get(`/api/chat/orders/${reassignedOrder.id}/messages`)
    .set('Cookie', customerCookie).expect(200);
  assert.equal(customerHistory.body.messages.length, 1);
});

test('socket chat enforces membership, persists idempotently, tracks receipts, and closes on delivery', async (t) => {
  const customerSocket = await socketClient(customer);
  const partnerSocket = await socketClient(deliveryPartner);
  const otherSocket = await socketClient(otherPartner);
  const adminCookie = sessionCookie(admin);
  const adminClient = createClient(serverUrl, {
    autoConnect: false,
    reconnection: false,
    transports: ['websocket'],
    extraHeaders: { Cookie: adminCookie, Origin: 'http://localhost:3000' }
  });
  try {
    const customerJoin = await socketAck(customerSocket, 'chat:join', { orderId: order.id });
    const partnerJoin = await socketAck(partnerSocket, 'chat:join', { orderId: order.id });
    assert.equal(customerJoin.ok, true);
    assert.equal(partnerJoin.ok, true);

    const refusedCustomerJoin = await socketAck(customerSocket, 'chat:join', { orderId: otherOrder.id });
    const refusedPartnerJoin = await socketAck(otherSocket, 'chat:join', { orderId: order.id });
    assert.equal(refusedCustomerJoin.code, 'CONVERSATION_NOT_FOUND');
    assert.equal(refusedPartnerJoin.code, 'CONVERSATION_NOT_FOUND');

    const connectionError = new Promise((resolve) => adminClient.once('connect_error', resolve));
    adminClient.connect();
    const adminError = await connectionError;
    assert.equal(adminError.data.code, 'ROLE_FORBIDDEN');

    const clientMessageId = '10000000-0000-4000-8000-000000000001';
    const received = nextSocketEvent(partnerSocket, 'message:new');
    const messageStartedAt = performance.now();
    const sent = await socketAck(customerSocket, 'message:send', {
      orderId: order.id,
      text: 'I am at the entrance.',
      clientMessageId
    });
    assert.equal(sent.ok, true);
    assert.equal(sent.duplicate, false);
    const deliveredMessage = await received;
    t.diagnostic(`Socket message acknowledgement and peer delivery: ${(performance.now() - messageStartedAt).toFixed(1)} ms (local integration test).`);
    assert.equal(deliveredMessage.text, 'I am at the entrance.');
    assert.equal(await Message.countDocuments({ orderId: order._id, clientMessageId }), 1);

    const duplicate = await socketAck(customerSocket, 'message:send', {
      orderId: order.id,
      text: 'I am at the entrance.',
      clientMessageId
    });
    assert.equal(duplicate.ok, true);
    assert.equal(duplicate.duplicate, true);
    assert.equal(await Message.countDocuments({ orderId: order._id, clientMessageId }), 1);

    const invalidMessage = await socketAck(customerSocket, 'message:send', {
      orderId: order.id,
      text: 'x'.repeat(1001),
      clientMessageId: '10000000-0000-4000-8000-000000000002'
    });
    assert.equal(invalidMessage.code, 'INVALID_MESSAGE');

    const statusUpdate = nextSocketEvent(customerSocket, 'message:status');
    const receipt = await socketAck(partnerSocket, 'message:delivered', {
      orderId: order.id,
      messageIds: [sent.message.id]
    });
    assert.deepEqual(receipt.messageIds, [sent.message.id]);
    await statusUpdate;
    const readReceipt = await socketAck(partnerSocket, 'message:read', {
      orderId: order.id,
      messageIds: [sent.message.id]
    });
    assert.deepEqual(readReceipt.messageIds, [sent.message.id]);
    const storedMessage = await Message.findById(sent.message.id).lean();
    assert.ok(storedMessage.deliveredAt);
    assert.ok(storedMessage.readAt);

    partnerSocket.disconnect();
    const reconnected = new Promise((resolve) => partnerSocket.once('connect', resolve));
    partnerSocket.connect();
    await reconnected;
    assert.equal((await socketAck(partnerSocket, 'chat:join', { orderId: order.id })).ok, true);
    const reloadedHistory = await request(app)
      .get(`/api/chat/orders/${order.id}/messages`)
      .set('Cookie', sessionCookie(deliveryPartner)).expect(200);
    assert.ok(reloadedHistory.body.messages.some((message) => message.clientMessageId === clientMessageId));
    assert.equal(await Message.countDocuments({ orderId: order._id, clientMessageId }), 1);

    const closedOrder = await createOrder(customer, deliveryPartner, 'delivered');
    await socketAck(customerSocket, 'chat:join', { orderId: closedOrder.id });
    const closedMessage = await socketAck(customerSocket, 'message:send', {
      orderId: closedOrder.id,
      text: 'Can you hear me?',
      clientMessageId: '10000000-0000-4000-8000-000000000003'
    });
    assert.equal(closedMessage.code, 'CHAT_CLOSED');
    assert.equal(await Message.countDocuments({ orderId: closedOrder._id }), 0);

    for (let index = 4; index <= 19; index += 1) {
      const rateMessage = await socketAck(customerSocket, 'message:send', {
        orderId: order.id,
        text: `Rate test message ${index}`,
        clientMessageId: `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`
      });
      assert.equal(rateMessage.ok, true);
    }
    const rateLimited = await socketAck(customerSocket, 'message:send', {
      orderId: order.id,
      text: 'This message exceeds the rate limit.',
      clientMessageId: '10000000-0000-4000-8000-000000000020'
    });
    assert.equal(rateLimited.code, 'RATE_LIMITED');
  } finally {
    customerSocket.disconnect();
    partnerSocket.disconnect();
    otherSocket.disconnect();
    adminClient.disconnect();
  }
});

test('socket authentication rejects missing cookies and inactive users', async () => {
  const unauthenticated = createClient(serverUrl, {
    autoConnect: false,
    reconnection: false,
    transports: ['websocket'],
    extraHeaders: { Origin: 'http://localhost:3000' }
  });
  const inactive = await User.create({
    name: 'Inactive Courier',
    email: 'inactive-chat-courier@test.local',
    passwordHash: 'unused-chat-test-password-hash',
    role: 'delivery',
    isActive: false
  });
  const inactiveClient = createClient(serverUrl, {
    autoConnect: false,
    reconnection: false,
    transports: ['websocket'],
    extraHeaders: { Cookie: sessionCookie(inactive), Origin: 'http://localhost:3000' }
  });
  const untrustedOriginClient = createClient(serverUrl, {
    autoConnect: false,
    reconnection: false,
    transports: ['websocket'],
    extraHeaders: { Cookie: sessionCookie(customer), Origin: 'https://untrusted.example' }
  });
  try {
    const unauthenticatedError = new Promise((resolve) => unauthenticated.once('connect_error', resolve));
    unauthenticated.connect();
    assert.equal((await unauthenticatedError).data.code, 'AUTH_REQUIRED');

    const inactiveError = new Promise((resolve) => inactiveClient.once('connect_error', resolve));
    inactiveClient.connect();
    assert.equal((await inactiveError).data.code, 'AUTH_REQUIRED');

    const originError = new Promise((resolve) => untrustedOriginClient.once('connect_error', resolve));
    untrustedOriginClient.connect();
    await originError;
    assert.equal(untrustedOriginClient.connected, false);
  } finally {
    unauthenticated.disconnect();
    inactiveClient.disconnect();
    untrustedOriginClient.disconnect();
  }
});
