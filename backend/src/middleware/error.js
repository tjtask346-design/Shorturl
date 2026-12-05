export function errorHandler(err, req, res, next) {
  console.error('[ERROR]', req.method, req.path, '::', err.message);
  if (err.code) console.error('[ERROR] Code:', err.code);
  if (err.name) console.error('[ERROR] Name:', err.name);
  if (process.env.NODE_ENV !== 'production' && err.stack) {
    console.error('[ERROR] Stack:', err.stack);
  }
  if (res.headersSent) return next(err);
  if (err.message === 'Not allowed by CORS') {
    return res.status(403).json({ error: 'Origin not allowed' });
  }
  res.status(500).json({ error: 'Internal server error', hint: 'Check Render logs for [ERROR] line' });
}
export function notFound(req, res) {
  res.status(404).json({ error: 'Not found' });
}
