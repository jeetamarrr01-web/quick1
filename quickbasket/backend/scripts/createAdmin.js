import bcrypt from 'bcrypt';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from '../models/User.js';

dotenv.config();

async function createAdmin() {
  const { MONGODB_URI, ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!MONGODB_URI) throw new Error('Set MONGODB_URI before creating an admin account.');
  if (!ADMIN_NAME || ADMIN_NAME.trim().length < 2) throw new Error('Set a valid ADMIN_NAME.');
  if (!ADMIN_EMAIL || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ADMIN_EMAIL)) throw new Error('Set a valid ADMIN_EMAIL.');
  if (!ADMIN_PASSWORD || Buffer.byteLength(ADMIN_PASSWORD) < 10 || Buffer.byteLength(ADMIN_PASSWORD) > 72
    || !/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(ADMIN_PASSWORD)) {
    throw new Error('ADMIN_PASSWORD must be 10-72 characters and include upper-case, lower-case, and numeric characters.');
  }

  await mongoose.connect(MONGODB_URI);
  const email = ADMIN_EMAIL.trim().toLowerCase();
  if (await User.exists({ email })) throw new Error('An account with ADMIN_EMAIL already exists; no account was changed.');
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);
  const user = await User.create({
    name: ADMIN_NAME.trim(),
    email,
    passwordHash,
    role: 'admin',
    isActive: true,
    isEmailVerified: true
  });
  console.log(`Created admin account ${user.email} (${user._id}).`);
}

createAdmin()
  .catch((error) => {
    console.error(`Admin creation failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });
