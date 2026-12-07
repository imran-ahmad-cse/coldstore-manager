const path = require('path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const session = require('express-session');
const mongoSanitize = require('express-mongo-sanitize');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const { loadUser, requireLogin } = require('./middleware/auth');
const csrf = require('./middleware/csrf');
const locals = require('./middleware/locals');
const auth = require('./controllers/auth');
const docs = require('./controllers/documents');
const v = require('./validators');

function createApp({ sessionStore } = {}) {
  const app = express();
  app.set('view engine', 'ejs'); app.set('views', path.join(__dirname, 'views'));
  app.disable('x-powered-by'); app.set('trust proxy', config.cookieSecure ? 1 : false);
  app.use(helmet({ contentSecurityPolicy: { directives: {
    defaultSrc: ["'self'"], scriptSrc: ["'self'", 'https://cdn.jsdelivr.net'], styleSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net', 'https://fonts.googleapis.com'],
    fontSrc: ["'self'", 'https://cdn.jsdelivr.net', 'https://fonts.gstatic.com', 'data:'], imgSrc: ["'self'", 'data:', 'blob:'], connectSrc: ["'self'"], objectSrc: ["'none'"], frameSrc: ["'self'"], baseUri: ["'self'"], formAction: ["'self'"], frameAncestors: ["'self'"], upgradeInsecureRequests: config.cookieSecure ? [] : null } },
    crossOriginEmbedderPolicy: false }));
  app.use(compression());
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(mongoSanitize({ replaceWith: '_' }));

  const sess = session({
    name: 'coldstore.sid', secret: config.sessionSecret, resave: false, saveUninitialized: false, rolling: true, store: sessionStore,
    cookie: { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, maxAge: config.sessionIdleMinutes * 60 * 1000 } // idle timeout: renewed on every request
  });
  // private uploads (farmer photos, receipts): login required
  app.use('/uploads', sess, loadUser, requireLogin, express.static(config.uploadDir, { index: false, dotfiles: 'deny', setHeaders: (res) => res.set('Cache-Control', 'private, max-age=3600') }));
  app.use(express.static(path.join(__dirname, 'public'), { index: false, maxAge: config.env === 'production' ? '7d' : 0 }));
  app.get('/healthz', (req, res) => res.json({ ok: true }));

  app.use(sess, loadUser, csrf, locals);
  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false, skipSuccessfulRequests: true,
    handler: (req, res) => res.status(429).render('auth/login', { bare: true, title: 'Login', flash: { type: 'danger', message: req.t('auth.too_many') } }) });
  app.get('/login', auth.loginForm); app.post('/login', loginLimiter, auth.login);
  app.post('/logout', auth.logout);
  app.get('/lang/:code', auth.setLang);
  app.get('/theme/:mode', auth.setTheme);
  app.get('/verify/:token', docs.verify); // public QR verification

  app.use(requireLogin, require('./routes'));

  app.use((req, res) => res.status(404).render('errors/404', { title: 'Not found' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || (err.name === 'CastError' ? 404 : 500);
    if (status >= 500) console.error(err);
    if (req.xhr || (/json/.test(req.get('accept') || '') && !/html/.test(req.get('accept') || ''))) return res.status(status).json({ error: err.message });
    const t = req.t || ((k) => k);
    res.status(status).render(status === 403 ? 'errors/403' : status === 404 ? 'errors/404' : 'errors/500',
      { title: 'Error', message: err.csrf ? t('err.csrf') : (status < 500 ? err.message : t('err.server')), bare: !req.user }, (e, html) => (e ? res.send('Error') : res.send(html)));
  });
  return app;
}
module.exports = { createApp };
