const crypto = require('crypto');
module.exports = function csrf(req, res, next) {
  if (!req.session) return next(new Error('Session not available'));
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
  res.locals.csrfToken = req.session.csrf;
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const sent = String((req.body && req.body._csrf) || req.query._csrf || req.get('x-csrf-token') || '');
  const a = Buffer.from(sent); const b = Buffer.from(req.session.csrf);
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) return next();
  const err = new Error('Invalid or missing CSRF token'); err.status = 403; err.csrf = true; return next(err);
};
