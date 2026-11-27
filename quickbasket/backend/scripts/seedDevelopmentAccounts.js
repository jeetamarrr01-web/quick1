import 'dotenv/config';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import User from '../models/User.js';

// Seeds fixed .test identities only in localhost/quickbasket; passwords belong in ignored backend/.env.
const PASSWORD_ROUNDS = 12;
const DEVELOPMENT_DATABASE = 'quickbasket';
const accounts = [
  {
    name: 'QuickBasket Development Admin',
    email: 'quickbasket.admin.dev@example.test',
    passwordKey: 'DEV_SEED_ADMIN_PASSWORD',
    role: 'admin'
  },
  {
    name: 'QuickBasket Development Delivery',
    email: 'quickbasket.delivery.dev@example.test',
    passwordKey: 'DEV_SEED_DELIVERY_PASSWORD',
    role: 'delivery'
  }
];

function getLocalDevelopmentMongoUri() {
  if (process.env.NODE_ENV !== 'development') {
    throw new Error('Set NODE_ENV=development to run the development account seed.');
  }

  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/quickbasket';
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error('MONGODB_URI must point to the local QuickBasket development database.');
  }

  const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, '').split('/')[0] || '');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
    || database !== DEVELOPMENT_DATABASE) {
    throw new Error('Seeding is restricted to the local quickbasket development database.');
  }
  return uri;
}

function getSeedPassword(key) {
  const password = process.env[key];
  if (!password || Buffer.byteLength(password, 'utf8') < 10
    || Buffer.byteLength(password, 'utf8') > 72
    || !/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(password)) {
    throw new Error(`${key} must be 10-72 bytes and contain upper-case, lower-case, and numeric characters.`);
  }
  return password;
}

async function ensureAccount({ name, email, passwordKey, role }) {
  const existing = await User.findOne({ email }).select('role isActive').lean();
  if (existing) {
    if (existing.role !== role || !existing.isActive) {
      throw new Error(`The reserved development email ${email} already belongs to an incompatible account.`);
    }
    console.log(`Already present: ${email} (${role}, active).`);
    return;
  }

  const passwordHash = await bcrypt.hash(getSeedPassword(passwordKey), PASSWORD_ROUNDS);
  try {
    await User.create({
      name,
      email,
      passwordHash,
      role,
      isActive: true,
      isEmailVerified: true
    });
    console.log(`Created: ${email} (${role}, active).`);
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const racedAccount = await User.findOne({ email }).select('role isActive').lean();
    if (racedAccount?.role === role && racedAccount.isActive) {
      console.log(`Already present: ${email} (${role}, active).`);
      return;
    }
    throw new Error(`The reserved development email ${email} was claimed by an incompatible account.`);
  }
}

async function seedDevelopmentAccounts() {
  const uri = getLocalDevelopmentMongoUri();
  for (const account of accounts) getSeedPassword(account.passwordKey);

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  if (mongoose.connection.name !== DEVELOPMENT_DATABASE) {
    throw new Error('Connected database does not match the QuickBasket development database.');
  }

  for (const account of accounts) await ensureAccount(account);
}

seedDevelopmentAccounts()
  .catch((error) => {
    console.error(`Development account seeding failed (${error.name || 'Error'}). ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });
