import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { after, before, test } from 'node:test';

process.env.JWT_SECRET = 'tracking-tests-secret-with-more-than-thirty-two-characters';
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.AUTH_RATE_LIMIT_MAX = '100';
process.env.DELIVERY_LOCATION_UPDATE_INTERVAL_MS = '5000';
process.env.DELIVERY_LOCATION_MIN_DISTANCE_METERS = '50';

const [
  { default: app },
  { default: User },
  { default: Order },
  { default: DeliveryLocation }
] = await Promise.all([
  import('../app.js'),
  import('../models/User.js'),
  import('../models/Order.js'),
  import('../models/DeliveryLocation.js')
]);

const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/quickbasket';
const testDatabase = `quickbasket_tracking_test_${process.pid}`;
const password = 'TrackingTestPassword123';
let customer;
let otherCustomer;
let deliveryPartner;
let otherPartner;
let admin;
let customerAgent;
let otherCustomerAgent;
let deliveryAgent;
let otherAgent;
let adminAgent;
let activeOrder;
let otherActiveOrder;
let assignedOrder;

async function login(email) {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password }).expect(200);
  return agent;
}

async function createOrder(partner, status, orderCustomer = customer) {
  return Order.create({
    customerId: orderCustomer._id,
    deliveryPartner: partner._id,
    customerName: orderCustomer.name,
    phone: '9876543210',
    address: '22 Orchard Road, Gurugram, Haryana 122001',
    deliveryAddress: {
      fullName: orderCustomer.name,
      phone: '9876543210',
      houseFlat: '22 Orchard Road',
      city: 'Gurugram',
      state: 'Haryana',
      pincode: '122001',
      type: 'home'
    },
    items: [{ productId: new mongoose.Types.ObjectId(), name: 'Snapshot Apples', price: 100, quantity: 1 }],
    subtotal: 100,
    total: 100,
    status,
    statusHistory: [{ status, changedAt: new Date() }]
  });
}

function share(order, agent = deliveryAgent, coordinates = {}) {
  return agent.post('/api/delivery/location').send({
    orderId: order.id,
    latitude: 28.4595,
    longitude: 77.0266,
    timestamp: Date.now(),
    ...coordinates
  });
}

before(async () => {
  await mongoose.connect(mongoUri, { dbName: testDatabase, serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
  const passwordHash = await bcrypt.hash(password, 4);
  [customer, otherCustomer, deliveryPartner, otherPartner, admin] = await Promise.all([
    User.create({ name: 'Tracking Customer', email: 'tracking-customer@test.local', passwordHash, role: 'customer' }),
    User.create({ name: 'Other Customer', email: 'other-tracking-customer@test.local', passwordHash, role: 'customer' }),
    User.create({ name: 'Tracking Courier', email: 'tracking-courier@test.local', passwordHash, role: 'delivery' }),
    User.create({ name: 'Other Courier', email: 'other-tracking-courier@test.local', passwordHash, role: 'delivery' }),
    User.create({ name: 'Tracking Admin', email: 'tracking-admin@test.local', passwordHash, role: 'admin' })
  ]);
  [customerAgent, otherCustomerAgent, deliveryAgent, otherAgent, adminAgent] = await Promise.all([
    login(customer.email),
    login(otherCustomer.email),
    login(deliveryPartner.email),
    login(otherPartner.email),
    login(admin.email)
  ]);
  [activeOrder, otherActiveOrder, assignedOrder] = await Promise.all([
    createOrder(deliveryPartner, 'out_for_delivery'),
    createOrder(otherPartner, 'out_for_delivery', otherCustomer),
    createOrder(deliveryPartner, 'assigned')
  ]);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('location updates require the assigned delivery role, active dispatch, and valid coordinates', async () => {
  await request(app).post('/api/delivery/location').send({}).expect(401);
  await customerAgent.post('/api/delivery/location').send({}).expect(403);
  await deliveryAgent.post('/api/delivery/location').send({
    orderId: activeOrder.id,
    latitude: 91,
    longitude: 77,
    timestamp: Date.now()
  }).expect(400);
  await deliveryAgent.post('/api/delivery/location').send({
    orderId: activeOrder.id,
    latitude: 28,
    longitude: 77,
    timestamp: Date.now() + 120000
  }).expect(400);
  await deliveryAgent.post('/api/delivery/location').send({
    orderId: activeOrder.id,
    latitude: 28,
    longitude: 77,
    timestamp: Date.now(),
    deliveryPartnerId: otherPartner.id
  }).expect(400);
  await otherAgent.post('/api/delivery/location').send({
    orderId: activeOrder.id,
    latitude: 28,
    longitude: 77,
    timestamp: Date.now()
  }).expect(404);
  await deliveryAgent.post('/api/delivery/location').send({
    orderId: assignedOrder.id,
    latitude: 28,
    longitude: 77,
    timestamp: Date.now()
  }).expect(409);

  const response = await share(activeOrder).expect(202);
  assert.equal(response.body.updated, true);
  assert.equal(response.headers['cache-control'], 'private, no-store');
});

test('customers see only their own active order location and admins can read active delivery location', async () => {
  await share(activeOrder).expect(202);
  await share(otherActiveOrder, otherAgent, { latitude: 28.5, longitude: 77.1 }).expect(202);

  const tracking = await customerAgent.get(`/api/orders/${activeOrder.id}/tracking`).expect(200);
  assert.equal(tracking.headers['cache-control'], 'private, no-store');
  assert.equal(tracking.body.location.latitude, 28.4595);
  assert.equal(tracking.body.order.deliveryPartner.name, deliveryPartner.name);
  assert.equal(Object.hasOwn(tracking.body.order.statusHistory[0], 'actor'), false);
  await otherCustomerAgent.get(`/api/orders/${activeOrder.id}/tracking`).expect(404);
  await customerAgent.get(`/api/orders/${otherActiveOrder.id}/tracking`).expect(404);

  await customerAgent.get(`/api/delivery/orders/${activeOrder.id}/location`).expect(403);
  await otherAgent.get(`/api/delivery/orders/${activeOrder.id}/location`).expect(404);
  const adminLocation = await adminAgent.get(`/api/delivery/orders/${activeOrder.id}/location`).expect(200);
  assert.equal(adminLocation.body.location.longitude, 77.0266);
  await otherAgent.delete(`/api/delivery/location/${activeOrder.id}`).expect(404);
});

test('concurrent first location updates cannot create multiple records for one order', async () => {
  const concurrentOrder = await createOrder(deliveryPartner, 'in_transit');
  const responses = await Promise.all([
    share(concurrentOrder).then((response) => response),
    share(concurrentOrder).then((response) => response)
  ]);
  assert.ok(responses.every((response) => [202, 409].includes(response.status)));
  assert.equal(responses.filter((response) => response.body.updated === true).length, 1);
  assert.equal(await DeliveryLocation.countDocuments({ orderId: concurrentOrder._id }), 1);
});

test('location updates are rate and distance limited, explicitly stoppable, and private after completion', async () => {
  await share(activeOrder).expect(202);
  const tooSoon = await share(activeOrder, deliveryAgent, { latitude: 28.5, longitude: 77.1 }).expect(202);
  assert.equal(tooSoon.body.updated, false);

  await DeliveryLocation.updateOne(
    { orderId: activeOrder._id },
    { $set: { recordedAt: new Date(Date.now() - 6000) } }
  );
  const tooClose = await share(activeOrder, deliveryAgent, { latitude: 28.4596, longitude: 77.0267 }).expect(202);
  assert.equal(tooClose.body.updated, false);

  await DeliveryLocation.updateOne(
    { orderId: activeOrder._id },
    { $set: { recordedAt: new Date(Date.now() - 6000) } }
  );
  await share(activeOrder, deliveryAgent, { latitude: 28.461, longitude: 77.03 }).expect(202);
  const stopped = await deliveryAgent.delete(`/api/delivery/location/${activeOrder.id}`).expect(200);
  assert.equal(stopped.body.stopped, true);
  assert.equal((await customerAgent.get(`/api/orders/${activeOrder.id}/tracking`).expect(200)).body.location, null);

  await share(activeOrder).expect(202);
  await deliveryAgent.patch(`/api/delivery/orders/${activeOrder.id}/status`)
    .send({ status: 'delivered', confirmation: 'recipient_received' })
    .expect(200);
  assert.equal(await DeliveryLocation.countDocuments({ orderId: activeOrder._id }), 0);
  const completedTracking = await customerAgent.get(`/api/orders/${activeOrder.id}/tracking`).expect(200);
  assert.equal(completedTracking.body.location, null);
  assert.equal(completedTracking.body.order.status, 'delivered');
  await adminAgent.get(`/api/delivery/orders/${activeOrder.id}/location`).expect(200)
    .expect(({ body }) => assert.equal(body.location, null));
});

test('cancellation and reassignment remove a stored location and record assignment history', async () => {
  const cancellable = await createOrder(deliveryPartner, 'assigned');
  await DeliveryLocation.create({
    orderId: cancellable._id,
    customerId: customer._id,
    deliveryPartnerId: deliveryPartner._id,
    latitude: 28.4595,
    longitude: 77.0266,
    recordedAt: new Date(),
    expiresAt: new Date(Date.now() + 60000)
  });
  await customerAgent.patch(`/api/orders/${cancellable.id}/cancel`).send({ reason: 'Changed plans' }).expect(200);
  assert.equal(await DeliveryLocation.countDocuments({ orderId: cancellable._id }), 0);
  assert.equal((await customerAgent.get(`/api/orders/${cancellable.id}/tracking`).expect(200)).body.location, null);

  const reassignable = await createOrder(deliveryPartner, 'assigned');
  await DeliveryLocation.create({
    orderId: reassignable._id,
    customerId: customer._id,
    deliveryPartnerId: deliveryPartner._id,
    latitude: 28.4595,
    longitude: 77.0266,
    recordedAt: new Date(),
    expiresAt: new Date(Date.now() + 60000)
  });
  await adminAgent.patch(`/api/admin/orders/${reassignable.id}`)
    .send({ deliveryPartnerId: otherPartner.id })
    .expect(200);
  assert.equal(await DeliveryLocation.countDocuments({ orderId: reassignable._id }), 0);
  const adminOrder = await adminAgent.get(`/api/admin/orders/${reassignable.id}`).expect(200);
  assert.equal(adminOrder.body.order.assignmentHistory.length, 1);
  assert.equal(adminOrder.body.order.assignmentHistory[0].deliveryPartner.name, otherPartner.name);

  const adminCompleted = await createOrder(deliveryPartner, 'out_for_delivery');
  await DeliveryLocation.create({
    orderId: adminCompleted._id,
    customerId: customer._id,
    deliveryPartnerId: deliveryPartner._id,
    latitude: 28.4595,
    longitude: 77.0266,
    recordedAt: new Date(),
    expiresAt: new Date(Date.now() + 60000)
  });
  await adminAgent.patch(`/api/admin/orders/${adminCompleted.id}`)
    .send({ status: 'delivered', confirmation: 'recipient_received' })
    .expect(200);
  assert.equal(await DeliveryLocation.countDocuments({ orderId: adminCompleted._id }), 0);
});

test('changing a delivery partner account state clears its saved location', async () => {
  const activeDelivery = await createOrder(deliveryPartner, 'out_for_delivery');
  await share(activeDelivery).expect(202);
  await adminAgent.patch(`/api/admin/delivery-partners/${deliveryPartner.id}`)
    .send({ isActive: false })
    .expect(200);
  assert.equal(await DeliveryLocation.countDocuments({ orderId: activeDelivery._id }), 0);
  const tracking = await customerAgent.get(`/api/orders/${activeDelivery.id}/tracking`).expect(200);
  assert.equal(tracking.body.location, null);
});
