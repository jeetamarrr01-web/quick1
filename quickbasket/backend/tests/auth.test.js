import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { after, before, test } from 'node:test';

process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.AUTH_RATE_LIMIT_MAX = '20';

const [{ default: app }, { default: User }, { default: Product }, { default: Order }] = await Promise.all([
  import('../app.js'),
  import('../models/User.js'),
  import('../models/Product.js'),
  import('../models/Order.js')
]);
const { sessionCookieOptions } = await import('../utils/auth.js');

const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/quickbasket';
const testDatabase = `quickbasket_auth_test_${process.pid}`;
const testPassword = 'TestPassword123';
const adminPassword = 'AdminPassword123';
const deliveryPassword = 'DeliveryPassword123';
let customer;
let product;
let admin;
let deliveryPartner;

before(async () => {
  await mongoose.connect(mongoUri, { dbName: testDatabase, serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();

  const [adminHash, deliveryHash] = await Promise.all([
    bcrypt.hash(adminPassword, 4),
    bcrypt.hash(deliveryPassword, 4)
  ]);
  [admin, deliveryPartner] = await Promise.all([
    User.create({ name: 'Test Admin', email: 'admin@example.test', passwordHash: adminHash, role: 'admin', isEmailVerified: true }),
    User.create({ name: 'Test Courier', email: 'courier@example.test', passwordHash: deliveryHash, role: 'delivery', isEmailVerified: true })
  ]);
  product = await Product.create({
    name: 'Test Apples',
    category: 'Fruits',
    price: 10,
    mrp: 12,
    unit: '1 piece',
    inStock: true
  });
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('registration, duplicate handling, login, profile, password change, and logout', { timeout: 30000 }, async () => {
  const agent = request.agent(app);

  const registration = await agent
    .post('/api/auth/register')
    .send({
      name: 'Test Customer',
      email: ' CUSTOMER@Example.Test ',
      password: testPassword,
      role: 'admin'
    })
    .expect(201);
  customer = await User.findById(registration.body.user.id).select('+passwordHash');

  assert.equal(registration.body.user.email, 'customer@example.test');
  assert.equal(registration.body.user.role, 'customer');
  assert.equal(registration.body.user.passwordHash, undefined);
  assert.match(registration.headers['set-cookie'][0], /HttpOnly/i);
  assert.match(registration.headers['set-cookie'][0], /SameSite=Lax/i);
  assert.equal(await bcrypt.compare(testPassword, customer.passwordHash), true);

  await request(app).post('/api/auth/register')
    .send({ name: 'Weak Password', email: 'weak@example.test', password: 'password' })
    .expect(400);

  await agent.post('/api/auth/register')
    .send({ name: 'Duplicate User', email: 'customer@example.test', password: testPassword })
    .expect(409);

  const invalidLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'customer@example.test', password: 'WrongPassword123' })
    .expect(401);
  assert.equal(invalidLogin.body.message, 'Invalid email or password.');

  const currentUser = await agent.get('/api/auth/me').expect(200);
  assert.equal(currentUser.body.user.id, customer.id);
  assert.equal(currentUser.body.user.passwordHash, undefined);

  const profile = await agent.patch('/api/auth/profile')
    .send({ name: 'Updated Customer', role: 'admin' })
    .expect(200);
  assert.equal(profile.body.user.name, 'Updated Customer');
  assert.equal(profile.body.user.role, 'customer');

  await agent.patch('/api/auth/password')
    .send({ currentPassword: testPassword, newPassword: 'NewCustomerPass456' })
    .expect(200);
  await agent.get('/api/auth/me').expect(401);
  await request(app).post('/api/auth/login')
    .send({ email: customer.email, password: testPassword })
    .expect(401);

  await agent.post('/api/auth/logout').expect(200);
  await agent.get('/api/auth/me').expect(401);

  const newPasswordLogin = await request.agent(app);
  await newPasswordLogin.post('/api/auth/login')
    .send({ email: customer.email, password: 'NewCustomerPass456' })
    .expect(200);
  await newPasswordLogin.get('/api/auth/me').expect(200);
});

test('untrusted browser origins cannot submit mutations', async () => {
  const allowedOrigin = await request(app)
    .get('/api/health')
    .set('Origin', process.env.CLIENT_URL)
    .expect(200);
  assert.equal(allowedOrigin.headers['access-control-allow-credentials'], 'true');

  await request(app)
    .post('/api/auth/register')
    .set('Origin', 'https://attacker.example')
    .send({ name: 'Bad Origin', email: 'origin@example.test', password: testPassword })
    .expect(403);
});

test('session cookies are marked secure in production', () => {
  const originalEnvironment = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    assert.equal(sessionCookieOptions().secure, true);
    assert.equal(sessionCookieOptions().httpOnly, true);
  } finally {
    if (originalEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnvironment;
  }
});

test('customers can place orders and only read their own order history', { timeout: 30000 }, async () => {
  const customerAgent = request.agent(app);
  await customerAgent.post('/api/auth/login')
    .send({ email: customer.email, password: 'NewCustomerPass456' })
    .expect(200);

  const address = await customerAgent.post('/api/account/addresses')
    .send({
      fullName: 'Updated Customer',
      phone: '9876543210',
      houseFlat: '12',
      street: 'Test Street',
      city: 'Test City',
      state: 'Delhi',
      pincode: '110001',
      type: 'home'
    })
    .expect(201);
  await customerAgent.post('/api/cart/items')
    .send({ productId: product.id, quantity: 2 })
    .expect(200);

  const created = await customerAgent.post('/api/orders')
    .send({
      addressId: address.body.address._id,
      checkoutKey: 'auth-checkout-example-001'
    })
    .expect(201);
  assert.equal(created.body.order.customerId, customer.id);
  assert.equal(created.body.order.customerName, 'Updated Customer');
  assert.equal(created.body.order.total, 20);
  assert.equal(created.body.order.items[0].price, 10);

  const otherCustomer = await User.create({
    name: 'Other Customer',
    email: 'other@example.test',
    passwordHash: await bcrypt.hash(testPassword, 4),
    role: 'customer'
  });
  await Order.create({
    customerId: otherCustomer._id,
    customerName: otherCustomer.name,
    phone: '1234567890',
    address: 'Another Street, Test City',
    items: [],
    total: 0
  });
  const history = await customerAgent.get('/api/orders/mine').expect(200);
  assert.equal(history.body.orders.length, 1);
  assert.equal(history.body.orders[0]._id, created.body.order._id);
  await customerAgent.post('/api/admin/products')
    .send({ name: 'Forbidden', category: 'Test', price: 1 })
    .expect(403);
});

test('admin and delivery roles can only use their authorized routes', { timeout: 30000 }, async () => {
  const unauthenticated = await request(app).get('/api/admin/users').expect(401);
  assert.equal(unauthenticated.body.message, 'Authentication required.');
  await request(app).get('/api/delivery/assignments').expect(401);

  const adminAgent = request.agent(app);
  await adminAgent.post('/api/auth/login')
    .send({ email: admin.email, password: adminPassword })
    .expect(200);
  const adminUsers = await adminAgent.get('/api/admin/users').expect(200);
  assert.equal(adminUsers.body.users.some((user) => user._id === admin.id), true);
  assert.equal(adminUsers.body.users.some((user) => Object.hasOwn(user, 'passwordHash')), false);

  const createdProduct = await adminAgent.post('/api/admin/products')
    .send({ name: 'Managed Pears', category: 'Fruit', price: 24, inStock: true })
    .expect(201);
  await adminAgent.patch(`/api/admin/products/${createdProduct.body.product._id}`)
    .send({ inStock: false })
    .expect(200);

  const customerAgent = request.agent(app);
  await customerAgent.post('/api/auth/login')
    .send({ email: customer.email, password: 'NewCustomerPass456' })
    .expect(200);
  await customerAgent.get('/api/admin/users').expect(403);
  await customerAgent.get('/api/delivery/assignments').expect(403);
  await adminAgent.patch(`/api/admin/orders/${(await Order.findOne({ customerId: customer._id })).id}`)
    .send({ deliveryPartnerId: deliveryPartner.id })
    .expect(200);

  const deliveryAgent = request.agent(app);
  await deliveryAgent.post('/api/auth/login')
    .send({ email: deliveryPartner.email, password: deliveryPassword })
    .expect(200);
  const assigned = await deliveryAgent.get('/api/delivery/assignments').expect(200);
  assert.equal(assigned.body.orders.length, 1);
  const assignedOrderId = assigned.body.orders[0]._id;
  await deliveryAgent.patch(`/api/delivery/assignments/${assignedOrderId}/status`)
    .send({ status: 'out_for_delivery' })
    .expect(200);
  await deliveryAgent.patch(`/api/delivery/assignments/${assignedOrderId}/status`)
    .send({ status: 'delivered' })
    .expect(400);
  const completed = await deliveryAgent.patch(`/api/delivery/assignments/${assignedOrderId}/status`)
    .send({ status: 'delivered', confirmation: 'recipient_received' })
    .expect(200);
  assert.ok(completed.body.order.deliveredAt);
});

test('authentication endpoints apply rate limits', async () => {
  const attempts = await Promise.all(Array.from({ length: 12 }, () =>
    request(app).post('/api/auth/login')
      .send({ email: 'rate@example.test', password: 'WrongPassword123' })
  ));
  assert.equal(attempts.some((response) => response.status === 429), true);
});
