export function csrfProtect(req, res, next) {
  if (['POST','PATCH','DELETE','PUT'].includes(req.method)) {
    if (req.headers['x-requested-with'] !== 'XMLHttpRequest') {
      return res.status(403).json({ error: 'CSRF check failed' });
    }
  }
  next();
}
