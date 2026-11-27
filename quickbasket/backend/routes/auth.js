import { Router } from 'express';
import { body } from 'express-validator';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import {
  changePassword,
  currentUser,
  login,
  logout,
  register,
  updateProfile
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validation.js';
import User from '../models/User.js';
import { verifySessionToken, AUTH_COOKIE_NAME } from '../utils/auth.js';

const router = Router();
const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.AUTH_RATE_LIMIT_MAX) || 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many authentication attempts. Try again later.' }
});

const nameValidation = body('name').isString().trim().isLength({ min: 2, max: 80 });
const emailValidation = body('email').isString().trim().isEmail().normalizeEmail().isLength({ max: 254 });
const passwordValidation = body('password')
  .isString()
  .isLength({ min: 10, max: 72 })
  .isByteLength({ min: 10, max: 72 })
  .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
  .withMessage('Password must be at least 10 characters and include upper-case, lower-case, and numeric characters.');
const phoneValidation = body('phone')
  .optional({ checkFalsy: true })
  .matches(/^\+?[0-9\s()-]{8,20}$/)
  .withMessage('Enter a valid phone number.');

async function optionalSession(req, _res, next) {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (!token) return next();
  try {
    const payload = verifySessionToken(token);
    if (typeof payload !== 'string' && typeof payload.sub === 'string') {
      const user = await User.findById(payload.sub).select('+sessionVersion');
      if (user && user.isActive && payload.sv === user.sessionVersion) req.authUser = user;
    }
    return next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) return next();
    return next(error);
  }
}

router.post(
  '/register',
  authRateLimit,
  nameValidation,
  emailValidation,
  passwordValidation,
  phoneValidation,
  validateRequest,
  register
);
router.post(
  '/login',
  authRateLimit,
  emailValidation,
  body('password').isString().isLength({ min: 1, max: 72 }),
  validateRequest,
  login
);
router.post('/logout', optionalSession, logout);
router.get('/me', requireAuth, currentUser);
router.patch(
  '/profile',
  requireAuth,
  body('name').optional().isString().trim().isLength({ min: 2, max: 80 }),
  body('phone').optional({ checkFalsy: true }).matches(/^\+?[0-9\s()-]{8,20}$/),
  body('avatar')
    .optional({ checkFalsy: true })
    .isURL({ protocols: ['https'], require_protocol: true, require_valid_protocol: true })
    .isLength({ max: 2048 }),
  validateRequest,
  updateProfile
);
router.patch(
  '/password',
  authRateLimit,
  requireAuth,
  body('currentPassword').isString().isLength({ min: 1, max: 72 }),
  body('newPassword')
    .isString()
    .isLength({ min: 10, max: 72 })
    .isByteLength({ min: 10, max: 72 })
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
    .withMessage('New password must be at least 10 characters and include upper-case, lower-case, and numeric characters.'),
  validateRequest,
  changePassword
);

export default router;
