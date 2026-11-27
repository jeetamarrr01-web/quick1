import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { after, before, test } from 'node:test';

process.env.JWT_SECRET = 'account-tests-secret-with-more-than-thirty-two-characters';
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.AUTH_RATE_LIMIT_MAX = '50';

const [{ default: app }, { default: User }, { default: Product }] = await Promise.all([
  import('../app.js'),
  import('../models/User.js'),
  import('../models/Product.js')
]);

const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/quickbasket';
const testDatabase = `quickbasket_account_test_${process.pid}`;
const password = 'AccountTestPassword123';
let customer;
let otherCustomer;
let deliveryPartner;
let product;
let customerAgent;
let otherAgent;

const addressInput = (overrides = {}) => ({
  fullName: 'Rahul Sharma',
  phone: '9876543210',
  houseFlat: 'Flat 204',
  street: 'MG Road',
  landmark: 'Near City Mall',
  city: 'Gurugram',
  state: 'Haryana',
  pincode: '122001',
  type: 'home',
  ...overrides
});

async function login(email) {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password }).expect(200);
  return agent;
}

before(async () => {
  await mongoose.connect(mongoUri, { dbName: testDatabase, serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
  const passwordHash = await bcrypt.hash(password, 4);
  [customer, otherCustomer, deliveryPartner] = await Promise.all([
    User.create({ name: 'Account Customer', email: 'account-customer@example.test', passwordHash, role: 'customer', phone: '9876543210' }),
    User.create({ name: 'Other Customer', email: 'other-account@example.test', passwordHash, role: 'customer' }),
    User.create({ name: 'Account Courier', email: 'account-courier@example.test', passwordHash, role: 'delivery' })
  ]);
  product = await Product.create({ name: 'Account Test Rice', category: 'Pantry', price: 80, unit: 'kg', inStock: true });
  [customerAgent, otherAgent] = await Promise.all([login(customer.email), login(otherCustomer.email)]);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('account profile is customer protected and does not expose authentication fields', async () => {
  const result = await customerAgent.get('/api/account').expect(200);
  assert.equal(result.body.user.email, customer.email);
  assert.equal(typeof result.body.user.createdAt, 'string');
  assert.equal(Object.hasOwn(result.body.user, 'passwordHash'), false);
  await request(app).get('/api/account').expect(401);
  const deliveryAgent = await login(deliveryPartner.email);
  await deliveryAgent.get('/api/account').expect(403);
});

test('address validation rejects invalid Indian phone, PIN, and mass assignment', async () => {
  await customerAgent.post('/api/account/addresses').send(addressInput({ phone: '1234567890' })).expect(400);
  await customerAgent.post('/api/account/addresses').send(addressInput({ pincode: '012001' })).expect(400);
  await customerAgent.post('/api/account/addresses').send(addressInput({ role: 'admin' })).expect(400);
  await customerAgent.post('/api/account/addresses').send(addressInput({ type: 'warehouse' })).expect(400);
});

test('customers can create, edit, set default, and delete only their own addresses', async () => {
  const first = await customerAgent.post('/api/account/addresses').send(addressInput()).expect(201);
  const firstId = first.body.address._id;
  assert.equal(first.body.address.isDefault, true);

  const second = await customerAgent.post('/api/account/addresses')
    .send(addressInput({ type: 'work', fullName: 'Rahul Sharma', houseFlat: 'Office 8', street: 'Cyber City', isDefault: true }))
    .expect(201);
  const secondId = second.body.address._id;
  assert.equal(second.body.address.isDefault, true);

  const listed = await customerAgent.get('/api/account/addresses').expect(200);
  assert.equal(listed.body.addresses.length, 2);
  assert.equal(listed.body.addresses[0].isDefault, true);
  assert.equal(listed.body.addresses[0]._id, secondId);

  await customerAgent.patch(`/api/account/addresses/${firstId}`).send({ city: 'Delhi' }).expect(200);
  await customerAgent.patch(`/api/account/addresses/${secondId}`).send({ isDefault: false }).expect(400);
  const updated = await customerAgent.get('/api/account/addresses').expect(200);
  assert.equal(updated.body.addresses.find((address) => address._id === firstId).city, 'Delhi');

  await customerAgent.patch(`/api/account/addresses/${firstId}/default`).send({}).expect(200);
  await customerAgent.patch(`/api/account/addresses/${firstId}/default`).send({ fullName: 'Cannot update here' }).expect(400);
  const defaults = await customerAgent.get('/api/account/addresses').expect(200);
  assert.equal(defaults.body.addresses.filter((address) => address.isDefault).length, 1);
  assert.equal(defaults.body.addresses.find((address) => address.isDefault)._id, firstId);

  await otherAgent.patch(`/api/account/addresses/${firstId}`).send({ city: 'Not yours' }).expect(404);
  await otherAgent.delete(`/api/account/addresses/${firstId}`).expect(404);
  await customerAgent.patch('/api/account/addresses/not-an-id').send({ city: 'Delhi' }).expect(400);

  await customerAgent.delete(`/api/account/addresses/${firstId}`).expect(200);
  const remaining = await customerAgent.get('/api/account/addresses').expect(200);
  assert.equal(remaining.body.addresses.length, 1);
  assert.equal(remaining.body.addresses[0]._id, secondId);
  assert.equal(remaining.body.addresses[0].isDefault, true);
  await customerAgent.delete(`/api/account/addresses/${secondId}`).expect(200);
  const empty = await customerAgent.get('/api/account/addresses').expect(200);
  assert.equal(empty.body.addresses.length, 0);
});

test('checkout resolves owned saved address and stores an order address snapshot', async () => {
  const saved = await customerAgent.post('/api/account/addresses').send(addressInput({ isDefault: true })).expect(201);
  await otherAgent.post('/api/account/addresses').send(addressInput({ fullName: 'Different Owner' })).expect(201);
  const foreignAddress = (await otherAgent.get('/api/account/addresses').expect(200)).body.addresses[0];
  await customerAgent.post('/api/cart/items').send({ productId: product.id, quantity: 2 }).expect(200);

  await customerAgent.post('/api/orders').send({
    addressId: foreignAddress._id,
    checkoutKey: 'account-checkout-foreign'
  }).expect(400);

  const placed = await customerAgent.post('/api/orders').send({
    addressId: saved.body.address._id,
    checkoutKey: 'account-checkout-customer-1',
    items: [{ productId: product.id, quantity: 2, price: 0.01 }]
  }).expect(400);
  assert.equal(placed.body.message, 'Select a saved delivery address and provide a valid checkout key.');

  const order = await customerAgent.post('/api/orders').send({
    addressId: saved.body.address._id,
    checkoutKey: 'account-checkout-customer-1'
  }).expect(201);
  assert.equal(order.body.order.customerName, 'Rahul Sharma');
  assert.equal(order.body.order.phone, '9876543210');
  assert.equal(order.body.order.address, 'Flat 204, MG Road, Near City Mall, Gurugram, Haryana 122001');
  assert.equal(order.body.order.deliveryAddress.pincode, '122001');
  assert.equal(order.body.order.items[0].price, 80);
  assert.equal(order.body.order.subtotal, 160);
  assert.equal(order.body.order.total, 160);
  assert.equal(order.body.order.paymentStatus, 'pending');

  const manual = await customerAgent.post('/api/orders').send({
    phone: '9876543210',
    address: 'Existing manual checkout address'
  }).expect(400);
});
