export function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.authUser) return res.status(401).json({ message: 'Authentication required.' });
    if (!allowedRoles.includes(req.authUser.role)) {
      return res.status(403).json({ message: 'You do not have permission to access this resource.' });
    }
    return next();
  };
}
