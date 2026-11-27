import jwt from 'jsonwebtoken';

export const AUTH_COOKIE_NAME = 'quickbasket_session';
export const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error('JWT_SECRET must be set to at least 32 characters.');
  }
  return secret;
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_MS
  };
}

export function createSessionToken(user) {
  return jwt.sign({
    sub: user._id.toString(),
    sv: user.sessionVersion || 0
  }, getJwtSecret(), {
    expiresIn: '7d',
    issuer: 'quickbasket-api',
    audience: 'quickbasket-web'
  });
}

export function verifySessionToken(token) {
  return jwt.verify(token, getJwtSecret(), {
    issuer: 'quickbasket-api',
    audience: 'quickbasket-web'
  });
}

export function publicUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone,
    avatar: user.avatar,
    isActive: user.isActive,
    isEmailVerified: user.isEmailVerified
  };
}
