const { User, LoginLog } = require('../models');
const { asyncHandler } = require('../utils/helpers');
const { formAction } = require('../middleware/forms');
const { AppError } = require('../utils/errors');
const audit = require('../services/audit');
const v = require('../validators');
let dummyHash;

exports.loginForm = (req, res) => { if (req.user) return res.redirect('/'); res.render('auth/login', { title: req.t('auth.login'), bare: true }); };
exports.login = formAction({
  view: 'auth/login', load: async () => ({ bare: true, title: 'Login' }), validators: v.login,
  run: async (req, res) => {
    const username = String(req.body.username).trim().toLowerCase();
    const user = await User.findOne({ username });
    dummyHash = dummyHash || await User.hash('dummy-password-for-timing');
    const ok = await require('bcrypt').compare(String(req.body.password), user ? user.passwordHash : dummyHash);
    const meta = { username, ip: req.ip, userAgent: (req.get('user-agent') || '').slice(0, 250) };
    if (!user || !ok || !user.active) {
      await LoginLog.create({ ...meta, user: user && user._id, success: false, event: !user || !ok ? 'login_failed' : 'login_inactive' });
      throw new AppError('auth.invalid');
    }
    const returnTo = req.session.returnTo; const lang = req.session.lang || user.language;
    await new Promise((resolve, reject) => req.session.regenerate((e) => (e ? reject(e) : resolve()))); // prevents session fixation
    req.session.userId = String(user._id); req.session.lang = lang;
    user.lastLoginAt = new Date(); await user.save();
    await LoginLog.create({ ...meta, user: user._id, success: true, event: 'login' });
   res.redirect(returnTo && /^\/[^/\\]/.test(returnTo) && !/\.[a-z0-9]{2,5}(\?|$)/i.test(returnTo) ? returnTo : '/');
  }
});
exports.logout = asyncHandler(async (req, res) => {
  if (req.user) await LoginLog.create({ user: req.user._id, username: req.user.username, success: true, event: 'logout', ip: req.ip });
  req.session.destroy(() => { res.clearCookie('coldstore.sid'); res.redirect('/login'); });
});
exports.passwordForm = (req, res) => res.render('auth/password', { title: req.t('auth.change_password') });
exports.passwordSave = formAction({
  view: 'auth/password', load: async (req) => ({ title: req.t('auth.change_password') }), validators: v.password,
  run: async (req, res) => {
    const u = await User.findById(req.user._id);
    if (!(await u.verifyPassword(req.body.current))) throw new AppError('auth.current_wrong');
    u.passwordHash = await User.hash(req.body.password); u.mustChangePassword = false; u.passwordChangedAt = new Date(); await u.save();
    await audit.log({ user: req.user, action: 'user.password_change', entity: 'User', entityId: u._id, summary: u.username, ip: req.ip });
    req.flash('success', 'auth.password_changed'); res.redirect('/');
  }
});
exports.setLang = asyncHandler(async (req, res) => {
  const code = req.params.code === 'hi' ? 'hi' : 'en';
  req.session.lang = code;
  if (req.user) await User.updateOne({ _id: req.user._id }, { language: code });
  let back = '/';
  try { const r = new URL(req.get('referer') || '', `${req.protocol}://${req.get('host')}`); if (r.host === req.get('host')) back = r.pathname + r.search; } catch (e) { /* ignore */ }
  res.redirect(back);
});

exports.setTheme = asyncHandler(async (req, res) => {
  const mode = req.params.mode === 'dark' ? 'dark' : 'light';
  req.session.theme = mode;
  if (req.user) await User.updateOne({ _id: req.user._id }, { theme: mode });
  let back = '/';
  try { const r = new URL(req.get('referer') || '', `${req.protocol}://${req.get('host')}`); if (r.host === req.get('host')) back = r.pathname + r.search; } catch (e) { /* ignore */ }
  res.redirect(back);
});
