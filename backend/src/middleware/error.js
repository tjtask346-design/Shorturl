export function errorHandler(err, req, res, next) {
  console.error('[ERROR]', req.method, req.path, '::', err.message);
  if (res.headersSent) return next(err);
  if (err.message === 'Not allowed by CORS') {
    return res.status(403).json({ error: 'Origin not allowed' });
  }
  res.status(500).json({ error: 'Internal server error' });
}
export function notFound(req, res) {
  res.status(404).json({ error: 'Not found' });
}
