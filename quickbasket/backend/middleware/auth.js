import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { AUTH_COOKIE_NAME, verifySessionToken } from '../utils/auth.js';

const { JsonWebTokenError } = jwt;

export async function requireAuth(req, res, next) {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (!token) return res.status(401).json({ message: 'Authentication required.' });

  try {
    const payload = verifySessionToken(token);
    if (typeof payload === 'string' || typeof payload.sub !== 'string') {
      return res.status(401).json({ message: 'Authentication required.' });
    }
    const user = await User.findById(payload.sub).select('+sessionVersion');
    if (!user || !user.isActive || payload.sv !== user.sessionVersion) {
      return res.status(401).json({ message: 'Authentication required.' });
    }
    req.authUser = user;
    return next();
  } catch (error) {
    if (error instanceof JsonWebTokenError) {
      return res.status(401).json({ message: 'Authentication required.' });
    }
    return next(error);
  }
}
