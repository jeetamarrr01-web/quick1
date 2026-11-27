import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { after, before, test } from 'node:test';

process.env.JWT_SECRET = 'admin-tests-secret-with-more-than-thirty-two-characters';
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.AUTH_RATE_LIMIT_MAX = '100';
process.env.LOW_STOCK_THRESHOLD = '5';

const [{ default: app }, { default: User }, { default: Product }, { default: Order }] = await Promise.all([
  import('../app.js'),
  import('../models/User.js'),
  import('../models/Product.js'),
  import('../models/Order.js')
]);

const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/quickbasket';
const testDatabase = `quickbasket_admin_test_${process.pid}`;
const password = 'AdminTestPassword123';
let admin;
let customer;
let deliveryPartner;
let adminAgent;
let product;
let order;

async function login(email) {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password }).expect(200);
  return agent;
}

before(async () => {
  await mongoose.connect(mongoUri, { dbName: testDatabase, serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
  const passwordHash = await bcrypt.hash(password, 4);
  [admin, customer, deliveryPartner] = await Promise.all([
    User.create({ name: 'Dashboard Admin', email: 'admin@dashboard.test', passwordHash, role: 'admin', isEmailVerified: true }),
    User.create({ name: 'Fresh Customer', email: 'customer@dashboard.test', passwordHash, role: 'customer', phone: '5551234567' }),
    User.create({ name: 'Delivery Partner', email: 'delivery@dashboard.test', passwordHash, role: 'delivery' })
  ]);
  product = await Product.create({
    name: 'Admin Test Apples',
    description: 'Crisp apples',
    category: 'Fruits & Vegetables',
    price: 100,
    discountPrice: 90,
    unit: 'kg',
    stockQuantity: 3,
    inStock: true
  });
  order = await Order.create({
    customerId: customer._id,
    customerName: customer.name,
    phone: customer.phone,
    address: '12 Test Street, Test City',
    items: [{ productId: product._id, name: product.name, price: 90, quantity: 2 }],
    total: 180,
    paymentStatus: 'paid',
    status: 'confirmed',
    deliveryPartner: deliveryPartner._id
  });
  adminAgent = await login(admin.email);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('admin APIs reject customers and delivery partners', async () => {
  const customerAgent = await login(customer.email);
  const deliveryAgent = await login(deliveryPartner.email);
  for (const agent of [customerAgent, deliveryAgent]) {
    await agent.get('/api/admin/dashboard').expect(403);
    await agent.get('/api/admin/products').expect(403);
    await agent.post('/api/admin/categories').send({ name: 'Unauthorized' }).expect(403);
  }
});

test('product create, update, delete, search, availability, and pagination are validated', async () => {
  const created = await adminAgent.post('/api/admin/products').send({
    name: 'Admin Test Pears',
    description: 'Green pears',
    category: 'Fruits & Vegetables',
    price: 120,
    discountPrice: 110,
    brand: 'Orchard',
    unit: 'kg',
    stockQuantity: 8,
    inStock: true
  }).expect(201);
  const productId = created.body.product._id;
  assert.equal(created.body.product.discountPrice, 110);

  const search = await adminAgent.get('/api/admin/products?search=Test%20Pears&availability=available').expect(200);
  assert.equal(search.body.products.length, 1);
  assert.equal(search.body.products[0]._id, productId);
  const storefrontProduct = await request(app).get('/api/products?q=Admin%20Test%20Apples').expect(200);
  assert.equal(storefrontProduct.body[0].price, 90);
  assert.equal(storefrontProduct.body[0].mrp, 100);
  assert.equal(Object.hasOwn(storefrontProduct.body[0], 'discountPrice'), false);

  const page = await adminAgent.get('/api/admin/products?limit=1&page=1&sort=price').expect(200);
  assert.equal(page.body.products.length, 1);
  assert.equal(page.body.pagination.limit, 1);
  assert.ok(page.body.pagination.total >= 2);

  await adminAgent.patch(`/api/admin/products/${productId}`).send({ discountPrice: 121 }).expect(400);
  await adminAgent.patch(`/api/admin/products/${productId}`).send({ brand: 'Local Orchard', stockQuantity: 7 }).expect(200);
  await adminAgent.delete(`/api/admin/products/${productId}`).expect(200);
  await adminAgent.get(`/api/admin/products/${productId}`).expect(404);
  await adminAgent.post('/api/admin/products').send({
    name: 'Negative stock',
    category: 'Fruits & Vegetables',
    price: 10,
    stockQuantity: -1
  }).expect(400);
});

test('category create, product counts, status, protected deletion, and deletion are correct', async () => {
  const created = await adminAgent.post('/api/admin/categories').send({
    name: 'Test Pantry',
    description: 'Test category'
  }).expect(201);
  const categoryId = created.body.category._id;
  const storefrontCategories = await request(app).get('/api/categories').expect(200);
  assert.equal(storefrontCategories.body.categories.some((category) => category.name === 'Test Pantry'), true);
  await adminAgent.post('/api/admin/products').send({
    name: 'Pantry Category Product',
    category: 'Test Pantry',
    price: 15,
    stockQuantity: 2
  }).expect(201);

  const list = await adminAgent.get('/api/admin/categories?search=Test%20Pantry').expect(200);
  assert.equal(list.body.categories[0].productCount, 1);
  await adminAgent.patch(`/api/admin/categories/${categoryId}`).send({ name: 'Renamed Pantry' }).expect(409);
  await adminAgent.patch(`/api/admin/categories/${categoryId}`).send({ isActive: false }).expect(200);
  const activeCategories = await request(app).get('/api/categories').expect(200);
  assert.equal(activeCategories.body.categories.some((category) => category.name === 'Test Pantry'), false);
  await adminAgent.delete(`/api/admin/categories/${categoryId}`).expect(409);

  const emptyCategory = await adminAgent.post('/api/admin/categories').send({ name: 'Empty Category' }).expect(201);
  await adminAgent.delete(`/api/admin/categories/${emptyCategory.body.category._id}`).expect(200);
  await adminAgent.post('/api/admin/categories').send({ name: 'Invalid' , extra: true }).expect(400);
});

test('inventory rejects invalid quantities and synchronizes availability', async () => {
  await adminAgent.patch(`/api/admin/inventory/${product.id}`).send({ stockQuantity: -4 }).expect(400);
  await adminAgent.patch(`/api/admin/inventory/${product.id}`).send({ stockQuantity: 1.5 }).expect(400);
  const updated = await adminAgent.patch(`/api/admin/inventory/${product.id}`).send({ stockQuantity: 0 }).expect(200);
  assert.equal(updated.body.product.inStock, false);
  assert.equal(updated.body.stockStatus, 'out-of-stock');
  const inventory = await adminAgent.get('/api/admin/inventory?status=out-of-stock').expect(200);
  assert.equal(inventory.body.products.some((item) => item._id === product.id), true);
  const summary = await adminAgent.get('/api/admin/inventory/summary').expect(200);
  assert.ok(summary.body.outOfStockProducts >= 1);
});

test('customer details and order history exclude authentication secrets', async () => {
  await adminAgent.patch(`/api/admin/inventory/${product.id}`).send({ stockQuantity: 3 }).expect(200);
  const customerAgent = await login(customer.email);
  const savedAddress = await customerAgent.post('/api/account/addresses').send({
    fullName: customer.name,
    phone: '9876543210',
    houseFlat: '12',
    street: 'Test Street',
    city: 'Test City',
    state: 'Delhi',
    pincode: '110001',
    type: 'home'
  }).expect(201);
  await customerAgent.post('/api/cart/items').send({ productId: product.id, quantity: 1 }).expect(200);
  const placedOrder = await customerAgent.post('/api/orders').send({
    addressId: savedAddress.body.address._id,
    checkoutKey: 'admin-checkout-integration-001'
  }).expect(201);
  assert.equal(placedOrder.body.order.total, 90);
  assert.equal(placedOrder.body.order.paymentStatus, 'pending');

  const customers = await adminAgent.get('/api/admin/customers?search=customer%40dashboard.test').expect(200);
  assert.equal(customers.body.customers.length, 1);
  assert.equal(Object.hasOwn(customers.body.customers[0], 'passwordHash'), false);

  const details = await adminAgent.get(`/api/admin/customers/${customer.id}`).expect(200);
  assert.equal(details.body.customer.email, customer.email);
  assert.equal(Object.hasOwn(details.body.customer, 'passwordHash'), false);
  const history = await adminAgent.get(`/api/admin/customers/${customer.id}/orders`).expect(200);
  assert.equal(history.body.orders.length, 2);

  await adminAgent.patch(`/api/admin/customers/${customer.id}`)
    .send({ isActive: false, role: 'admin' })
    .expect(400);
  await adminAgent.patch(`/api/admin/customers/${customer.id}`).send({ isActive: false }).expect(200);
  const partners = await adminAgent.get('/api/admin/delivery-partners').expect(200);
  assert.equal(partners.body.deliveryPartners[0].assignedOrderCount, 1);
  assert.equal(Object.hasOwn(partners.body.deliveryPartners[0], 'passwordHash'), false);
  await adminAgent.patch(`/api/admin/delivery-partners/${deliveryPartner.id}`).send({ isActive: false }).expect(200);
  await adminAgent.patch(`/api/admin/delivery-partners/${deliveryPartner.id}`).send({ isActive: 'false' }).expect(400);
});

test('dashboard uses paid order totals and order statuses cannot skip transitions', async () => {
  const dashboard = await adminAgent.get('/api/admin/dashboard').expect(200);
  assert.equal(dashboard.body.stats.totalRevenue, 180);
  assert.ok(dashboard.body.stats.totalOrders >= 2);
  assert.equal(dashboard.body.stats.lowStockProducts >= 1, true);
  assert.equal(dashboard.body.recentOrders.some((recent) => recent.paymentStatus === 'paid'), true);

  await adminAgent.patch(`/api/admin/orders/${order.id}`).send({ status: 'delivered' }).expect(400);
  const assigned = await adminAgent.patch(`/api/admin/orders/${order.id}`).send({ status: 'assigned' }).expect(200);
  assert.equal(assigned.body.order.paymentStatus, 'paid');
  assert.equal(assigned.body.order.statusHistory.at(-1).status, 'assigned');
  await adminAgent.patch(`/api/admin/orders/${order.id}`).send({ status: 'out_for_delivery' }).expect(200);
  const delivered = await adminAgent.patch(`/api/admin/orders/${order.id}`)
    .send({ status: 'delivered', confirmation: 'recipient_received' })
    .expect(200);
  assert.ok(delivered.body.order.deliveredAt);
  assert.equal(delivered.body.order.deliveryConfirmation.method, 'recipient_acknowledgment');
  await adminAgent.patch(`/api/admin/orders/${order.id}`).send({ status: 'confirmed' }).expect(400);
  await adminAgent.patch(`/api/admin/orders/${order.id}`).send({ paymentStatus: 'paid' }).expect(400);
});

test('admin order list and details retain customer cancellation metadata and admin cancellation restores stock', async () => {
  const cancellableProduct = await Product.create({
    name: 'Admin Cancelled Order Test',
    category: 'Fruit',
    price: 20,
    stockQuantity: 2,
    inStock: true
  });
  await Product.updateOne({ _id: cancellableProduct._id }, { $inc: { stockQuantity: -1 } });
  const cancellableOrder = await Order.create({
    customerId: customer._id,
    customerName: customer.name,
    phone: customer.phone,
    address: 'Historical address snapshot',
    items: [{
      productId: cancellableProduct._id,
      name: cancellableProduct.name,
      price: 20,
      quantity: 1,
      stockReserved: true
    }],
    total: 20,
    status: 'confirmed',
    paymentStatus: 'pending'
  });

  const cancelled = await adminAgent.patch(`/api/admin/orders/${cancellableOrder.id}`)
    .send({ status: 'cancelled' })
    .expect(200);
  assert.equal(cancelled.body.order.status, 'cancelled');
  assert.equal((await Product.findById(cancellableProduct._id)).stockQuantity, 2);

  const customerCancelled = await Order.create({
    customerId: customer._id,
    customerName: customer.name,
    phone: customer.phone,
    address: 'Original delivery address',
    items: [],
    total: 0,
    status: 'cancelled',
    cancellationReason: 'Customer requested cancellation',
    cancelledAt: new Date(),
    cancelledFromStatus: 'confirmed',
    statusHistory: [{ status: 'confirmed', changedAt: new Date() }, { status: 'cancelled', changedAt: new Date() }]
  });
  const cancelledOrders = await adminAgent.get('/api/admin/orders?status=cancelled').expect(200);
  assert.ok(cancelledOrders.body.orders.some((item) => item._id === cancellableOrder.id));
  const details = await adminAgent.get(`/api/admin/orders/${customerCancelled.id}`).expect(200);
  assert.equal(details.body.order.cancellationReason, 'Customer requested cancellation');
  assert.equal(details.body.order.cancelledFromStatus, 'confirmed');
});

test('admins can assign and reassign eligible orders only to active delivery partners', async () => {
  const activePartner = await User.create({
    name: 'Active Courier',
    email: 'active-courier@dashboard.test',
    passwordHash: await bcrypt.hash(password, 4),
    role: 'delivery',
    isActive: true
  });
  const assignmentOrder = await Order.create({
    customerId: customer._id,
    customerName: customer.name,
    phone: customer.phone,
    address: 'Assignment address',
    items: [],
    total: 0,
    status: 'confirmed'
  });
  const assigned = await adminAgent.patch(`/api/admin/orders/${assignmentOrder.id}`)
    .send({ deliveryPartnerId: activePartner.id })
    .expect(200);
  assert.equal(assigned.body.order.status, 'assigned');
  assert.equal(String(assigned.body.order.deliveryPartner), activePartner.id);
  assert.equal(assigned.body.order.statusHistory.at(-1).status, 'assigned');
  assert.equal(String(assigned.body.order.statusHistory.at(-1).actor), admin.id);

  await adminAgent.patch(`/api/admin/orders/${assignmentOrder.id}`)
    .send({ deliveryPartnerId: deliveryPartner.id })
    .expect(400);
  await Order.updateOne({ _id: assignmentOrder._id }, { $set: { status: 'out_for_delivery' } });
  await adminAgent.patch(`/api/admin/orders/${assignmentOrder.id}`)
    .send({ deliveryPartnerId: activePartner.id })
    .expect(409);
});
