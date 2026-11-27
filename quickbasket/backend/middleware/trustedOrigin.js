const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function trustedOrigin(req, res, next) {
  if (!MUTATION_METHODS.has(req.method)) return next();

  const origin = req.get('origin');
  if (!origin) return next();

  const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:3000')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  if (!allowedOrigins.includes(origin)) {
    return res.status(403).json({ message: 'Request origin is not allowed.' });
  }
  return next();
}
