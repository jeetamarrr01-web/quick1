import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import authRouter from './routes/auth.js';
import accountRouter from './routes/account.js';
import adminRouter from './routes/admin.js';
import categoriesRouter from './routes/categories.js';
import deliveryRouter from './routes/delivery.js';
import ordersRouter from './routes/orders.js';
import productsRouter from './routes/products.js';
import { trustedOrigin } from './middleware/trustedOrigin.js';
import cartRouter from './routes/cart.js';
import chatRouter from './routes/chat.js';

const app = express();
const isAllowedOrigin = (origin) => !origin
  || (process.env.CLIENT_URL || 'http://localhost:3000')
    .split(',')
    .map((value) => value.trim())
    .includes(origin);

app.disable('x-powered-by');
app.use(cors({
  origin(origin, callback) {
    callback(null, isAllowedOrigin(origin));
  },
  credentials: true
}));
app.use(express.json({ limit: '32kb' }));
app.use((req, res, next) => {
  if (['POST', 'PUT', 'PATCH'].includes(req.method)
    && req.path !== '/api/auth/logout'
    && (!req.is('application/json') || !req.body || typeof req.body !== 'object' || Array.isArray(req.body))) {
    return res.status(415).json({ message: 'A JSON object request body is required.' });
  }
  return next();
});
app.use(cookieParser());
app.use(trustedOrigin);

app.get('/api/health', (_req, res) => {
  const databaseConnected = mongoose.connection.readyState === 1;
  return res.status(databaseConnected ? 200 : 503).json({
    status: databaseConnected ? 'ok' : 'unavailable',
    app: 'QuickBasket API',
    database: databaseConnected ? 'connected' : 'disconnected'
  });
});
app.use('/api/auth', authRouter);
app.use('/api/account', accountRouter);
app.use('/api/products', productsRouter);
app.use('/api/categories', categoriesRouter);
app.use('/api/orders', ordersRouter);
app.use('/api/cart', cartRouter);
app.use('/api/admin', adminRouter);
app.use('/api/delivery', deliveryRouter);
app.use('/api/chat', chatRouter);

app.use((_req, res) => res.status(404).json({ message: 'Route not found.' }));
app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);

  if (error?.name === 'ValidationError' || error?.name === 'CastError') {
    return res.status(400).json({ message: 'Invalid request data.' });
  }
  if (error instanceof SyntaxError && 'body' in error) {
    return res.status(400).json({ message: 'Malformed JSON request body.' });
  }
  if (error?.code === 11000) {
    return res.status(409).json({ message: 'A record with that value already exists.' });
  }

  console.error(error);
  return res.status(500).json({ message: 'Something went wrong on the server.' });
});

export default app;
