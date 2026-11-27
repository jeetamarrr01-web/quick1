import bcrypt from 'bcrypt';
import User from '../models/User.js';
import {
  AUTH_COOKIE_NAME,
  createSessionToken,
  publicUser,
  sessionCookieOptions
} from '../utils/auth.js';

const PASSWORD_ROUNDS = 12;

function setSessionCookie(res, user) {
  res.cookie(AUTH_COOKIE_NAME, createSessionToken(user), sessionCookieOptions());
}

export async function register(req, res, next) {
  try {
    const passwordHash = await bcrypt.hash(req.body.password, PASSWORD_ROUNDS);
    const user = await User.create({
      name: req.body.name,
      email: req.body.email,
      passwordHash,
      phone: req.body.phone || '',
      role: 'customer'
    });

    setSessionCookie(res, user);
    return res.status(201).json({ user: publicUser(user) });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }
    return next(error);
  }
}

export async function login(req, res, next) {
  try {
    const user = await User.findOne({ email: req.body.email }).select('+passwordHash +sessionVersion');
    const passwordMatches = user
      ? await bcrypt.compare(req.body.password, user.passwordHash)
      : false;

    if (!user || !passwordMatches || !user.isActive) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    setSessionCookie(res, user);
    return res.json({ user: publicUser(user) });
  } catch (error) {
    return next(error);
  }
}

export async function logout(req, res, next) {
  try {
    if (req.authUser) {
      req.authUser.sessionVersion += 1;
      await req.authUser.save();
    }
  } catch (error) {
    return next(error);
  }
  const { maxAge: _maxAge, ...clearOptions } = sessionCookieOptions();
  res.clearCookie(AUTH_COOKIE_NAME, clearOptions);
  return res.json({ message: 'Signed out successfully.' });
}

export function currentUser(req, res) {
  return res.json({ user: publicUser(req.authUser) });
}

export async function updateProfile(req, res, next) {
  try {
    const allowedFields = ['name', 'phone', 'avatar'];
    const updates = Object.fromEntries(
      allowedFields
        .filter((field) => Object.hasOwn(req.body, field))
        .map((field) => [field, req.body[field]])
    );
    if (!Object.keys(updates).length) {
      return res.status(400).json({ message: 'Provide at least one profile field to update.' });
    }

    Object.assign(req.authUser, updates);
    await req.authUser.save();
    return res.json({ user: publicUser(req.authUser) });
  } catch (error) {
    return next(error);
  }
}

export async function changePassword(req, res, next) {
  try {
    const user = await User.findById(req.authUser._id).select('+passwordHash +sessionVersion');
    const currentMatches = user && await bcrypt.compare(req.body.currentPassword, user.passwordHash);
    if (!currentMatches) {
      return res.status(400).json({ message: 'Current password is incorrect.' });
    }
    if (req.body.currentPassword === req.body.newPassword) {
      return res.status(400).json({ message: 'Choose a password different from your current password.' });
    }

    user.passwordHash = await bcrypt.hash(req.body.newPassword, PASSWORD_ROUNDS);
    user.sessionVersion += 1;
    await user.save();
    const { maxAge: _maxAge, ...clearOptions } = sessionCookieOptions();
    res.clearCookie(AUTH_COOKIE_NAME, clearOptions);
    return res.json({ message: 'Password updated. Please sign in again.' });
  } catch (error) {
    return next(error);
  }
}
