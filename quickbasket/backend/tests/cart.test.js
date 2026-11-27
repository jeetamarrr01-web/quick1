import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { after, before, test } from 'node:test';

process.env.JWT_SECRET = 'cart-tests-secret-with-more-than-thirty-two-characters';
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.AUTH_RATE_LIMIT_MAX = '50';

const [
  { default: app },
  { default: User },
  { default: Product },
  { default: Cart },
  { default: Order }
] = await Promise.all([
  import('../app.js'),
  import('../models/User.js'),
  import('../models/Product.js'),
  import('../models/Cart.js'),
  import('../models/Order.js')
]);

const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/quickbasket';
const testDatabase = `quickbasket_cart_test_${process.pid}`;
const password = 'CartTestPassword123';
let customer;
let otherCustomer;
let deliveryPartner;
let admin;
let product;
let customerAgent;
let otherAgent;
let customerAddress;
let otherAddress;

async function login(email) {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password }).expect(200);
  return agent;
}

async function addAddress(agent, fullName) {
  const result = await agent.post('/api/account/addresses').send({
    fullName,
    phone: '9876543210',
    houseFlat: 'Flat 5',
    street: 'Market Road',
    city: 'Gurugram',
    state: 'Haryana',
    pincode: '122001',
    type: 'home',
    isDefault: true
  }).expect(201);
  return result.body.address;
}

before(async () => {
  await mongoose.connect(mongoUri, { dbName: testDatabase, serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
  const passwordHash = await bcrypt.hash(password, 4);
  [customer, otherCustomer, deliveryPartner, admin] = await Promise.all([
    User.create({ name: 'Cart Customer', email: 'cart-customer@example.test', passwordHash, role: 'customer' }),
    User.create({ name: 'Second Customer', email: 'cart-other@example.test', passwordHash, role: 'customer' }),
    User.create({ name: 'Cart Courier', email: 'cart-delivery@example.test', passwordHash, role: 'delivery' }),
    User.create({ name: 'Cart Admin', email: 'cart-admin@example.test', passwordHash, role: 'admin' })
  ]);
  product = await Product.create({
    name: 'Fresh Cart Apples',
    category: 'Fruit',
    price: 100,
    discountPrice: 80,
    unit: 'kg',
    image: 'https://example.test/apples.jpg',
    stockQuantity: 3,
    inStock: true
  });
  [customerAgent, otherAgent] = await Promise.all([login(customer.email), login(otherCustomer.email)]);
  [customerAddress, otherAddress] = await Promise.all([
    addAddress(customerAgent, customer.name),
    addAddress(otherAgent, otherCustomer.name)
  ]);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('cart APIs require customer authentication and isolate each customer', async () => {
  await request(app).get('/api/cart').expect(401);
  const deliveryAgent = await login(deliveryPartner.email);
  await deliveryAgent.get('/api/cart').expect(403);
  const adminAgent = await login(admin.email);
  await adminAgent.get('/api/cart').expect(403);

  await customerAgent.post('/api/cart/items').send({ productId: product.id, quantity: 1 }).expect(200);
  const otherCart = await otherAgent.get('/api/cart').expect(200);
  assert.equal(otherCart.body.cart.items.length, 0);
  await otherAgent.delete(`/api/cart/items/${product.id}`).expect(404);
});

test('cart supports validated add, quantity update, remove, clear, and current database pricing', async () => {
  await customerAgent.delete('/api/cart').expect(200);
  const added = await customerAgent.post('/api/cart/items')
    .send({ productId: product.id, quantity: 2 })
    .expect(200);
  assert.equal(added.body.cart.items[0].price, 80);
  assert.equal(added.body.cart.items[0].originalPrice, 100);
  assert.equal(added.body.cart.items[0].lineTotal, 160);
  assert.equal(added.body.cart.subtotal, 200);
  assert.equal(added.body.cart.discount, 40);
  assert.equal(added.body.cart.total, 160);

  await customerAgent.patch(`/api/cart/items/${product.id}`).send({ quantity: 3 }).expect(200);
  await customerAgent.patch(`/api/cart/items/${product.id}`).send({ quantity: 4 }).expect(409);
  await customerAgent.patch('/api/cart/items/not-an-id').send({ quantity: 1 }).expect(400);
  const persisted = await customerAgent.get('/api/cart').expect(200);
  assert.equal(persisted.body.cart.items[0].quantity, 3);

  await customerAgent.delete(`/api/cart/items/${product.id}`).expect(200);
  assert.equal((await customerAgent.get('/api/cart').expect(200)).body.cart.items.length, 0);
  await customerAgent.post('/api/cart/items').send({ productId: product.id }).expect(200);
  const cleared = await customerAgent.delete('/api/cart').expect(200);
  assert.equal(cleared.body.cart.itemCount, 0);
  await customerAgent.post('/api/cart/items').send({ productId: 'invalid', quantity: -1 }).expect(400);

  const simultaneousProduct = await Product.create({
    name: 'Concurrent Basket Oranges',
    category: 'Fruit',
    price: 30,
    stockQuantity: 10,
    inStock: true
  });
  const simultaneousAdds = await Promise.all([
    customerAgent.post('/api/cart/items').send({ productId: simultaneousProduct.id }),
    customerAgent.post('/api/cart/items').send({ productId: simultaneousProduct.id })
  ]);
  assert.deepEqual(simultaneousAdds.map((result) => result.status), [200, 200]);
  const simultaneousCart = await customerAgent.get('/api/cart').expect(200);
  const matchingItems = simultaneousCart.body.cart.items.filter((item) => item.productId === simultaneousProduct.id);
  assert.equal(matchingItems.length, 1);
  assert.equal(matchingItems[0].quantity, 2);
  await customerAgent.delete('/api/cart').expect(200);

  const removedFromCatalog = await Product.create({
    name: 'Deleted Catalog Product',
    category: 'Fruit',
    price: 18,
    inStock: true
  });
  await customerAgent.post('/api/cart/items').send({ productId: removedFromCatalog.id }).expect(200);
  await Product.deleteOne({ _id: removedFromCatalog._id });
  const staleCart = await customerAgent.get('/api/cart').expect(200);
  assert.equal(staleCart.body.cart.items[0].available, false);
  assert.equal(staleCart.body.cart.items[0].name, 'Deleted Catalog Product');
  await customerAgent.delete(`/api/cart/items/${removedFromCatalog.id}`).expect(200);
});

test('guest cart merge deduplicates items and clamps them to current stock', async () => {
  await customerAgent.delete('/api/cart').expect(200);
  const merged = await customerAgent.post('/api/cart/merge').send({
    items: [
      { productId: product.id, quantity: 2 },
      { productId: product.id, quantity: 2 }
    ]
  }).expect(200);
  assert.equal(merged.body.cart.items.length, 1);
  assert.equal(merged.body.cart.items[0].quantity, 3);
  assert.equal(merged.body.issues.length, 1);
  await customerAgent.post('/api/cart/merge').send({
    items: [{ productId: 'not-valid', quantity: 1 }]
  }).expect(400);
});

test('checkout uses current database prices, owned saved addresses, and idempotent cart clearing', async () => {
  await customerAgent.delete('/api/cart').expect(200);
  await Product.updateOne({ _id: product._id }, { $set: { price: 120, discountPrice: 90, stockQuantity: 3 } });
  await customerAgent.post('/api/cart/items').send({ productId: product.id, quantity: 2 }).expect(200);

  await customerAgent.post('/api/orders').send({
    addressId: otherAddress._id,
    checkoutKey: 'cart-checkout-foreign-001'
  }).expect(400);
  assert.equal((await customerAgent.get('/api/cart').expect(200)).body.cart.itemCount, 2);

  const orderResponse = await customerAgent.post('/api/orders').send({
    addressId: customerAddress._id,
    checkoutKey: 'cart-checkout-customer-001'
  }).expect(201);
  const order = orderResponse.body.order;
  assert.equal(order.items[0].price, 90);
  assert.equal(order.items[0].lineTotal, 180);
  assert.equal(order.items[0].image, product.image);
  assert.equal(order.items[0].unit, 'kg');
  assert.equal(order.subtotal, 240);
  assert.equal(order.discount, 60);
  assert.equal(order.total, 180);
  assert.equal(order.paymentStatus, 'pending');
  assert.equal(order.deliveryAddress.city, 'Gurugram');
  assert.equal((await Product.findById(product._id)).stockQuantity, 1);
  await Product.updateOne({ _id: product._id }, { $set: { name: 'Renamed Apples', price: 140, image: 'changed-image.jpg' } });
  await User.updateOne(
    { _id: customer._id, 'addresses._id': customerAddress._id },
    { $set: { 'addresses.$.city': 'Renamed City' } }
  );
  const historical = await customerAgent.get(`/api/orders/${order._id}`).expect(200);
  assert.equal(historical.body.order.items[0].name, 'Fresh Cart Apples');
  assert.equal(historical.body.order.items[0].price, 90);
  assert.equal(historical.body.order.items[0].image, product.image);
  assert.equal(historical.body.order.deliveryAddress.city, 'Gurugram');
  assert.equal((await customerAgent.get('/api/cart').expect(200)).body.cart.itemCount, 0);

  const retry = await customerAgent.post('/api/orders').send({
    addressId: customerAddress._id,
    checkoutKey: 'cart-checkout-customer-001'
  }).expect(200);
  assert.equal(retry.body.order._id, order._id);
  assert.equal((await Product.findById(product._id)).stockQuantity, 1);
  await otherAgent.get(`/api/orders/${order._id}`).expect(404);
  await customerAgent.get(`/api/orders/${order._id}`).expect(200);
});

test('simultaneous checkout retries with the same key create one order and roll back extra stock reservation', async () => {
  const duplicateProduct = await Product.create({
    name: 'Retry Protected Grapes',
    category: 'Fruit',
    price: 42,
    stockQuantity: 4,
    inStock: true
  });
  await customerAgent.post('/api/cart/items').send({ productId: duplicateProduct.id }).expect(200);
  const payload = {
    addressId: customerAddress._id,
    checkoutKey: 'cart-idempotent-race-0001'
  };
  const results = await Promise.all([
    customerAgent.post('/api/orders').send(payload),
    customerAgent.post('/api/orders').send(payload)
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 201]);
  assert.equal(results[0].body.order._id, results[1].body.order._id);
  assert.equal(await Order.countDocuments({ customerId: customer._id, checkoutKey: payload.checkoutKey }), 1);
  assert.equal((await Product.findById(duplicateProduct._id)).stockQuantity, 3);
  assert.equal((await customerAgent.get('/api/cart').expect(200)).body.cart.itemCount, 0);
});

test('customers get paginated newest-first orders and can cancel only eligible owned orders once', async () => {
  const cancellableProduct = await Product.create({
    name: 'Cancellation Test Avocados',
    category: 'Fruit',
    price: 64,
    stockQuantity: 4,
    inStock: true
  });
  await customerAgent.post('/api/cart/items').send({ productId: cancellableProduct.id, quantity: 2 }).expect(200);
  const placed = await customerAgent.post('/api/orders').send({
    addressId: customerAddress._id,
    checkoutKey: 'cart-cancellation-order-001'
  }).expect(201);
  const orderId = placed.body.order._id;
  assert.equal((await Product.findById(cancellableProduct._id)).stockQuantity, 2);

  const firstPage = await customerAgent.get('/api/orders/my-orders?page=1&limit=1').expect(200);
  assert.equal(firstPage.body.orders.length, 1);
  assert.equal(firstPage.body.orders[0]._id, orderId);
  assert.ok(firstPage.body.pagination.total >= 1);
  assert.equal(firstPage.body.pagination.limit, 1);
  await customerAgent.get('/api/orders/my-orders?page=1.5').expect(400);
  await customerAgent.get('/api/orders/my-orders?limit=101').expect(400);

  await otherAgent.patch(`/api/orders/${orderId}/cancel`).send({ reason: 'not my order' }).expect(404);
  await customerAgent.patch(`/api/orders/${orderId}`).send({ status: 'delivered' }).expect(404);
  await customerAgent.patch(`/api/orders/${orderId}/cancel`).send({ status: 'delivered' }).expect(400);

  const cancelled = await customerAgent.patch(`/api/orders/${orderId}/cancel`)
    .send({ reason: 'Changed my mind' })
    .expect(200);
  assert.equal(cancelled.body.order.status, 'cancelled');
  assert.equal(cancelled.body.order.cancellationReason, 'Changed my mind');
  assert.equal(cancelled.body.order.cancelledFromStatus, 'confirmed');
  assert.ok(cancelled.body.order.cancelledAt);
  assert.equal(cancelled.body.order.statusHistory.at(-1).status, 'cancelled');
  assert.equal((await Product.findById(cancellableProduct._id)).stockQuantity, 4);

  const duplicate = await customerAgent.patch(`/api/orders/${orderId}/cancel`).send({}).expect(200);
  assert.equal(duplicate.body.order._id, orderId);
  assert.equal((await Product.findById(cancellableProduct._id)).stockQuantity, 4);

  const concurrentProduct = await Product.create({
    name: 'Concurrent Cancellation Mangoes',
    category: 'Fruit',
    price: 35,
    stockQuantity: 2,
    inStock: true
  });
  await customerAgent.post('/api/cart/items').send({ productId: concurrentProduct.id }).expect(200);
  const concurrentOrder = await customerAgent.post('/api/orders').send({
    addressId: customerAddress._id,
    checkoutKey: 'cart-concurrent-cancel-0001'
  }).expect(201);
  const cancellationRequests = await Promise.all([
    customerAgent.patch(`/api/orders/${concurrentOrder.body.order._id}/cancel`).send({}),
    customerAgent.patch(`/api/orders/${concurrentOrder.body.order._id}/cancel`).send({})
  ]);
  const cancellationStatuses = cancellationRequests.map((result) => result.status).sort();
  assert.ok(
    cancellationStatuses.join(',') === '200,200'
      || cancellationStatuses.join(',') === '200,409'
  );
  assert.equal((await Product.findById(concurrentProduct._id)).stockQuantity, 2);
});

test('delivered and dispatched orders cannot be cancelled', async () => {
  for (const status of ['picked_up', 'out_for_delivery', 'in_transit', 'delivered']) {
    const order = await Order.create({
      customerId: customer._id,
      customerName: customer.name,
      phone: '9876543210',
      address: 'Snapshot delivery address',
      items: [],
      total: 0,
      status
    });
    const cancelled = await customerAgent.patch(`/api/orders/${order.id}/cancel`).send({}).expect(409);
    assert.match(cancelled.body.message, /no longer be cancelled/);
    assert.equal((await Order.findById(order._id)).status, status);
  }
});

test('failed checkout preserves the cart and concurrent orders cannot oversell tracked stock', async () => {
  const limitedProduct = await Product.create({
    name: 'Limited Stock Pears',
    category: 'Fruit',
    price: 50,
    stockQuantity: 1,
    inStock: true
  });
  await customerAgent.post('/api/cart/items').send({ productId: limitedProduct.id }).expect(200);
  await otherAgent.post('/api/cart/items').send({ productId: limitedProduct.id }).expect(200);

  const [first, second] = await Promise.all([
    customerAgent.post('/api/orders').send({
      addressId: customerAddress._id,
      checkoutKey: 'cart-concurrent-customer-001'
    }),
    otherAgent.post('/api/orders').send({
      addressId: otherAddress._id,
      checkoutKey: 'cart-concurrent-customer-002'
    })
  ]);
  assert.deepEqual([first.status, second.status].sort(), [201, 409]);
  assert.equal((await Product.findById(limitedProduct._id)).stockQuantity, 0);
  const losingAgent = first.status === 409 ? customerAgent : otherAgent;
  assert.equal((await losingAgent.get('/api/cart').expect(200)).body.cart.itemCount, 1);

  const depletedProduct = await Product.create({
    name: 'Depleting Stock Citrus',
    category: 'Fruit',
    price: 20,
    stockQuantity: 2,
    inStock: true
  });
  await customerAgent.delete('/api/cart').expect(200);
  await customerAgent.post('/api/cart/items').send({ productId: depletedProduct.id }).expect(200);
  await Product.updateOne({ _id: depletedProduct._id }, { $set: { stockQuantity: 0 } });
  const rejected = await customerAgent.post('/api/orders').send({
    addressId: customerAddress._id,
    checkoutKey: 'cart-depleted-stock-0001'
  }).expect(409);
  assert.match(rejected.body.message, /no longer available/);
  assert.equal((await customerAgent.get('/api/cart').expect(200)).body.cart.itemCount, 1);
});
