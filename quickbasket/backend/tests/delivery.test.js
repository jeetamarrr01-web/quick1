import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { after, before, test } from 'node:test';

process.env.JWT_SECRET = 'delivery-tests-secret-with-more-than-thirty-two-characters';
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.AUTH_RATE_LIMIT_MAX = '100';

const [{ default: app }, { default: User }, { default: Order }] = await Promise.all([
  import('../app.js'),
  import('../models/User.js'),
  import('../models/Order.js')
]);

const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/quickbasket';
const testDatabase = `quickbasket_delivery_test_${process.pid}`;
const password = 'DeliveryTestPassword123';
let customer;
let deliveryPartner;
let otherPartner;
let admin;
let deliveryAgent;
let otherAgent;
let customerAgent;
let assignedOrder;
let otherOrder;

async function login(email) {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password }).expect(200);
  return agent;
}

async function createOrder(partner, status, overrides = {}) {
  return Order.create({
    customerId: customer._id,
    deliveryPartner: partner._id,
    customerName: customer.name,
    phone: '9876543210',
    address: 'Flat 7, Market Road, Gurugram, Haryana 122001',
    deliveryAddress: {
      fullName: customer.name,
      phone: '9876543210',
      houseFlat: 'Flat 7',
      street: 'Market Road',
      city: 'Gurugram',
      state: 'Haryana',
      pincode: '122001',
      type: 'home'
    },
    items: [{ productId: new mongoose.Types.ObjectId(), name: 'Snapshot Apples', image: '🍎', unit: 'kg', price: 125, quantity: 2, lineTotal: 250 }],
    subtotal: 250,
    deliveryCharge: 25,
    total: 275,
    paymentMethod: 'cash_on_delivery',
    paymentStatus: 'pending',
    status,
    ...overrides
  });
}

before(async () => {
  await mongoose.connect(mongoUri, { dbName: testDatabase, serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
  const passwordHash = await bcrypt.hash(password, 4);
  [customer, deliveryPartner, otherPartner, admin] = await Promise.all([
    User.create({ name: 'Delivery Customer', email: 'customer@delivery.test', passwordHash, role: 'customer', phone: '9876543210' }),
    User.create({ name: 'Assigned Courier', email: 'courier@delivery.test', passwordHash, role: 'delivery' }),
    User.create({ name: 'Other Courier', email: 'other-courier@delivery.test', passwordHash, role: 'delivery' }),
    User.create({ name: 'Delivery Admin', email: 'admin@delivery.test', passwordHash, role: 'admin' })
  ]);
  [deliveryAgent, otherAgent, customerAgent] = await Promise.all([
    login(deliveryPartner.email),
    login(otherPartner.email),
    login(customer.email)
  ]);
  assignedOrder = await createOrder(deliveryPartner, 'assigned');
  otherOrder = await createOrder(otherPartner, 'assigned');
  await createOrder(deliveryPartner, 'confirmed');
  await createOrder(deliveryPartner, 'out_for_delivery');
  await createOrder(deliveryPartner, 'delivered', { deliveredAt: new Date() });
  await createOrder(deliveryPartner, 'cancelled');
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('delivery APIs require a delivery role and return only the authenticated partner’s assignments', async () => {
  await request(app).get('/api/delivery/dashboard').expect(401);
  await customerAgent.get('/api/delivery/dashboard').expect(403);
  const adminAgent = await login(admin.email);
  await adminAgent.get('/api/delivery/orders').expect(403);

  const list = await deliveryAgent.get('/api/delivery/orders?page=1&limit=2').expect(200);
  assert.equal(list.headers['cache-control'], 'private, no-store');
  assert.equal(list.body.orders.length, 2);
  assert.equal(list.body.pagination.total, 5);
  assert.equal(list.body.pagination.pages, 3);
  assert.ok(new Date(list.body.orders[0].createdAt) >= new Date(list.body.orders[1].createdAt));
  assert.equal(list.body.orders.some((order) => order._id === otherOrder.id), false);
  await deliveryAgent.get('/api/delivery/orders?page=0').expect(400);
  await deliveryAgent.get('/api/delivery/orders?limit=51').expect(400);
  await deliveryAgent.get('/api/delivery/orders?status=unknown').expect(400);
  await deliveryAgent.get('/api/delivery/orders/not-an-id').expect(400);
  await deliveryAgent.get(`/api/delivery/orders/${otherOrder.id}`).expect(404);
  await otherAgent.get(`/api/delivery/orders/${assignedOrder.id}`).expect(404);
  await otherAgent.patch(`/api/delivery/orders/${assignedOrder.id}/status`)
    .send({ status: 'out_for_delivery' })
    .expect(404);
  const legacyAssignments = await deliveryAgent.get('/api/delivery/assignments').expect(200);
  assert.equal(legacyAssignments.body.orders.length, 5);
  await deliveryAgent.patch(`/api/delivery/orders/${assignedOrder.id}/status`)
    .send({ status: 'out_for_delivery', deliveryPartnerId: otherPartner.id })
    .expect(400);

  for (const [status, expected] of [['pending', 'confirmed'], ['assigned', 'assigned'], ['out_for_delivery', 'out_for_delivery'], ['delivered', 'delivered']]) {
    const filtered = await deliveryAgent.get(`/api/delivery/orders?status=${status}`).expect(200);
    assert.ok(filtered.body.orders.every((order) => status === 'out_for_delivery'
      ? ['picked_up', 'out_for_delivery', 'in_transit'].includes(order.status)
      : order.status === expected));
  }
});

test('delivery dashboard statistics are database-backed and the summary API returns a small recent-order projection', async () => {
  const response = await deliveryAgent.get('/api/delivery/dashboard').expect(200);
  assert.deepEqual(response.body.stats, {
    totalAssignedOrders: 5,
    pendingDeliveries: 2,
    activeDeliveries: 1,
    completedDeliveries: 1,
    cancelledDeliveries: 1,
    completedToday: 1
  });
  assert.equal(response.body.recentOrders.length, 5);
  assert.equal(Object.hasOwn(response.body.recentOrders[0], 'customerId'), false);
  assert.equal(Object.hasOwn(response.body.recentOrders[0], 'passwordHash'), false);
});

test('delivery status transitions are atomic and Delivered requires recipient acknowledgment', async () => {
  await deliveryAgent.patch(`/api/delivery/orders/${assignedOrder.id}/status`)
    .send({ status: 'delivered', confirmation: 'recipient_received' })
    .expect(400);
  await deliveryAgent.patch(`/api/delivery/orders/${assignedOrder.id}/status`)
    .send({ status: 'out_for_delivery', extra: true })
    .expect(400);
  const dispatched = await deliveryAgent.patch(`/api/delivery/orders/${assignedOrder.id}/status`)
    .send({ status: 'out_for_delivery' })
    .expect(200);
  assert.equal(dispatched.body.order.status, 'out_for_delivery');
  assert.equal(dispatched.body.order.statusHistory.at(-1).status, 'out_for_delivery');
  assert.equal(String(dispatched.body.order.statusHistory.at(-1).actor), deliveryPartner.id);
  assert.equal(dispatched.body.order.deliveredAt, undefined);

  await deliveryAgent.patch(`/api/delivery/orders/${assignedOrder.id}/status`)
    .send({ status: 'delivered' })
    .expect(400);
  const completed = await deliveryAgent.patch(`/api/delivery/orders/${assignedOrder.id}/status`)
    .send({ status: 'delivered', confirmation: 'recipient_received' })
    .expect(200);
  assert.equal(completed.body.order.status, 'delivered');
  assert.ok(completed.body.order.deliveredAt);
  assert.equal(completed.body.order.deliveryConfirmation.method, 'recipient_acknowledgment');
  assert.equal(String(completed.body.order.deliveryConfirmation.confirmedBy), deliveryPartner.id);
  assert.equal(completed.body.order.statusHistory.at(-1).status, 'delivered');

  await deliveryAgent.patch(`/api/delivery/assignments/${assignedOrder.id}/status`)
    .send({ status: 'delivered', confirmation: 'recipient_received' })
    .expect(400);
});
