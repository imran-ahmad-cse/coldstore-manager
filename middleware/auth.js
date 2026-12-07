const { User } = require('../models');
const { effectivePermissions } = require('../config/permissions');

async function loadUser(req, res, next) {
  try {
    res.locals.user = null; res.locals.can = () => false; req.can = () => false;
    if (req.session && req.session.userId) {
      const u = await User.findById(req.session.userId).select('-passwordHash').lean();
      if (!u || !u.active) { return req.session.regenerate(() => next()); }
      const perms = effectivePermissions(u);
      req.user = u; req.perms = perms;
      req.can = (p) => perms.has(p);
      res.locals.user = u; res.locals.can = req.can;
    }
    next();
  } catch (e) { next(e); }
}
function requireLogin(req, res, next) {
  if (req.user) {
    if (req.user.mustChangePassword && !/^\/(account\/password|logout|lang\/|theme\/)/.test(req.path)) return res.redirect('/account/password');
    return next();
  }
  if (req.method === 'GET' && !req.xhr && /text\/html/.test(req.get('accept') || '') && !/\.[a-z0-9]{2,5}$/i.test(req.path)) req.session.returnTo = req.originalUrl;
  if (req.xhr || /json/.test(req.get('accept') || '') && !/html/.test(req.get('accept') || '')) return res.status(401).json({ error: 'auth' });
  return res.redirect('/login');
}
// can('a','b') => user needs ANY of the listed permissions
const can = (...perms) => (req, res, next) => {
  if (req.user && perms.some((p) => req.perms.has(p))) return next();
  if (req.xhr || /json/.test(req.get('accept') || '') && !/html/.test(req.get('accept') || '')) return res.status(403).json({ error: 'forbidden' });
  return res.status(403).render('errors/403', { title: 'Forbidden' });
};
module.exports = { loadUser, requireLogin, can };
