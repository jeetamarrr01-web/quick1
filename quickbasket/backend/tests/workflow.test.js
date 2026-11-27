import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { after, before, test } from 'node:test';

process.env.JWT_SECRET = 'workflow-tests-secret-with-more-than-thirty-two-characters';
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.AUTH_RATE_LIMIT_MAX = '50';

const [{ default: app }, { default: User }, { default: Product }] = await Promise.all([
  import('../app.js'),
  import('../models/User.js'),
  import('../models/Product.js')
]);

const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/quickbasket';
const testDatabase = `quickbasket_workflow_test_${process.pid}`;
const password = 'WorkflowTestPassword123';
let customer;
let deliveryPartner;
let otherDeliveryPartner;
let product;
let customerAgent;
let adminAgent;
let deliveryAgent;
let otherDeliveryAgent;

async function login(email) {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password }).expect(200);
  return agent;
}

before(async () => {
  await mongoose.connect(mongoUri, { dbName: testDatabase, serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
  const passwordHash = await bcrypt.hash(password, 4);
  [customer, deliveryPartner, otherDeliveryPartner] = await Promise.all([
    User.create({ name: 'Workflow Customer', email: 'workflow-customer@example.test', passwordHash, role: 'customer' }),
    User.create({ name: 'Workflow Courier', email: 'workflow-courier@example.test', passwordHash, role: 'delivery' }),
    User.create({ name: 'Other Workflow Courier', email: 'other-workflow-courier@example.test', passwordHash, role: 'delivery' })
  ]);
  const admin = await User.create({
    name: 'Workflow Admin',
    email: 'workflow-admin@example.test',
    passwordHash,
    role: 'admin'
  });
  product = await Product.create({
    name: 'Workflow Test Apples',
    category: 'Fruit',
    price: 100,
    unit: 'kg',
    stockQuantity: 5,
    inStock: true
  });
  [customerAgent, adminAgent, deliveryAgent, otherDeliveryAgent] = await Promise.all([
    login(customer.email),
    login(admin.email),
    login(deliveryPartner.email),
    login(otherDeliveryPartner.email)
  ]);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('customer order flows through admin assignment to assigned delivery and completion', async () => {
  const address = await customerAgent.post('/api/account/addresses').send({
    fullName: customer.name,
    phone: '9876543210',
    houseFlat: 'Flat 5',
    street: 'Market Road',
    city: 'Gurugram',
    state: 'Haryana',
    pincode: '122001',
    type: 'home',
    isDefault: true
  }).expect(201);
  await customerAgent.post('/api/cart/items').send({ productId: product.id, quantity: 2 }).expect(200);

  const placed = await customerAgent.post('/api/orders').send({
    addressId: address.body.address._id,
    checkoutKey: 'workflow-checkout-key-0001'
  }).expect(201);
  const orderId = placed.body.order._id;
  assert.equal(placed.body.order.status, 'confirmed');
  assert.equal((await Product.findById(product._id)).stockQuantity, 3);

  const assignment = await adminAgent.patch(`/api/admin/orders/${orderId}`)
    .send({ deliveryPartnerId: deliveryPartner.id })
    .expect(200);
  assert.equal(assignment.body.order.status, 'assigned');
  assert.equal(String(assignment.body.order.deliveryPartner), deliveryPartner.id);

  const assigned = await deliveryAgent.get('/api/delivery/orders').expect(200);
  assert.ok(assigned.body.orders.some((order) => order._id === orderId));
  await otherDeliveryAgent.get(`/api/delivery/orders/${orderId}`).expect(404);

  const dispatched = await deliveryAgent.patch(`/api/delivery/orders/${orderId}/status`)
    .send({ status: 'out_for_delivery' })
    .expect(200);
  assert.equal(dispatched.body.order.status, 'out_for_delivery');
  await deliveryAgent.patch(`/api/delivery/orders/${orderId}/status`)
    .send({ status: 'delivered' })
    .expect(400);

  const delivered = await deliveryAgent.patch(`/api/delivery/orders/${orderId}/status`)
    .send({ status: 'delivered', confirmation: 'recipient_received' })
    .expect(200);
  assert.equal(delivered.body.order.status, 'delivered');
  assert.ok(delivered.body.order.deliveredAt);

  const customerOrder = await customerAgent.get(`/api/orders/${orderId}`).expect(200);
  assert.equal(customerOrder.body.order.status, 'delivered');
});
