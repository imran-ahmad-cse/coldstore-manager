const crypto = require('crypto');
const M = require('../models');
const audit = require('../services/audit');
const { PERMISSIONS, ROLES, ROLE_DEFAULTS, effectivePermissions } = require('../config/permissions');
const { asyncHandler, str } = require('../utils/helpers');
const { paginate } = require('../utils/paginate');
const { formAction } = require('../middleware/forms');
const { AppError } = require('../utils/errors');
const v = require('../validators');

const roleOpts = (t) => ROLES.map((r) => ({ value: r, label: t('role.' + r) }));
const permGroups = () => PERMISSIONS.reduce((g, p) => { const k = p.split('.')[0]; (g[k] = g[k] || []).push(p); return g; }, {});
async function activeOwners(excludeId) { return M.User.countDocuments({ role: 'owner', active: true, ...(excludeId ? { _id: { $ne: excludeId } } : {}) }); }

exports.list = asyncHandler(async (req, res) => res.render('staff/index', { title: req.t('nav.staff'), users: await M.User.find().sort({ role: 1, name: 1 }).lean() }));
exports.newForm = (req, res) => res.render('staff/form', { title: req.t('staff.new'), target: null, roleOpts: roleOpts(req.t), permGroups: permGroups(), eff: new Set(ROLE_DEFAULTS.operator), values: { role: 'operator' } });
exports.create = formAction({
  view: 'staff/form', validators: v.staffNew, load: async (req) => ({ title: req.t('staff.new'), target: null, roleOpts: roleOpts(req.t), permGroups: permGroups(), eff: new Set(ROLE_DEFAULTS[req.body.role] || []) }),
  run: async (req, res) => {
    const b = req.body; const username = String(b.username).trim().toLowerCase();
    if (await M.User.exists({ username })) throw new AppError('err.username_taken');
    const u = await M.User.create({ name: str(b.name), username, mobile: str(b.mobile), role: b.role, passwordHash: await M.User.hash(b.password), mustChangePassword: true });
    await audit.log({ user: req.user, action: 'staff.create', entity: 'User', entityId: u._id, summary: `${u.username} (${u.role})`, ip: req.ip });
    req.flash('success', 'common.saved'); res.redirect('/staff/' + u._id);
  }
});
exports.editForm = asyncHandler(async (req, res, next) => {
  const u = await M.User.findById(req.params.id).lean(); if (!u) return next();
  res.render('staff/form', { title: u.name, target: u, roleOpts: roleOpts(req.t), permGroups: permGroups(), eff: effectivePermissions(u), values: u });
});
exports.update = formAction({
  view: 'staff/form', validators: v.staffEdit, load: async (req) => { const u = await M.User.findById(req.params.id).lean(); return { title: u.name, target: u, roleOpts: roleOpts(req.t), permGroups: permGroups(), eff: effectivePermissions(u) }; },
  run: async (req, res) => {
    const u = await M.User.findById(req.params.id); if (!u) throw new AppError('err.not_found', {}, 404);
    const b = req.body; const selected = new Set([].concat(b.perms || []).filter((p) => PERMISSIONS.includes(p)));
    const role = b.role; const defaults = new Set(ROLE_DEFAULTS[role] || []);
    if (String(u._id) === String(req.user._id) && role !== 'owner') throw new AppError('err.cannot_demote_self');
    if (u.role === 'owner' && role !== 'owner' && (await activeOwners(u._id)) === 0) throw new AppError('err.last_owner');
    const before = u.toObject();
    u.name = str(b.name); u.mobile = str(b.mobile); u.role = role;
    u.extraPermissions = [...selected].filter((p) => !defaults.has(p)); u.revokedPermissions = [...defaults].filter((p) => !selected.has(p));
    await u.save();
    await audit.log({ user: req.user, action: 'staff.update', entity: 'User', entityId: u._id, summary: `${u.username} (${u.role})`, before, after: u, ip: req.ip });
    req.flash('success', 'common.saved'); res.redirect('/staff');
  }
});
exports.toggle = asyncHandler(async (req, res, next) => {
  const u = await M.User.findById(req.params.id); if (!u) return next();
  if (String(u._id) === String(req.user._id)) { req.flash('danger', 'err.cannot_deactivate_self'); return res.redirect('/staff'); }
  if (u.active && u.role === 'owner' && (await activeOwners(u._id)) === 0) { req.flash('danger', 'err.last_owner'); return res.redirect('/staff'); }
  u.active = !u.active; await u.save();
  await audit.log({ user: req.user, action: u.active ? 'staff.activate' : 'staff.deactivate', entity: 'User', entityId: u._id, summary: u.username, ip: req.ip });
  req.flash('success', 'common.saved'); res.redirect('/staff');
});
// Owner resets a password: a random temporary password is shown ONCE and the user must change it at next login.
exports.resetPassword = asyncHandler(async (req, res, next) => {
  const u = await M.User.findById(req.params.id); if (!u) return next();
  const temp = crypto.randomBytes(6).toString('base64url') + '7a';
  u.passwordHash = await M.User.hash(temp); u.mustChangePassword = true; await u.save();
  await audit.log({ user: req.user, action: 'staff.password_reset', entity: 'User', entityId: u._id, summary: u.username, ip: req.ip });
  req.flash('success', 'staff.reset_done', { username: u.username, password: temp }); res.redirect('/staff');
});
exports.activity = asyncHandler(async (req, res) => {
  const f = {}; if (/^[a-f\d]{24}$/i.test(req.query.user || '')) f.user = req.query.user;
  const page = await paginate(M.LoginLog.find(f).populate('user', 'name').sort({ at: -1 }), f, M.LoginLog, { page: req.query.page, perPage: 30 });
  res.render('staff/activity', { title: req.t('staff.activity'), page, users: await M.User.find().select('name').lean() });
});
exports.audit = asyncHandler(async (req, res) => {
  const f = {}; if (req.query.entity) f.entity = String(req.query.entity); if (req.query.action) f.action = new RegExp('^' + require('../utils/helpers').escapeRegex(String(req.query.action)));
  const page = await paginate(M.AuditLog.find(f).sort({ at: -1 }), f, M.AuditLog, { page: req.query.page, perPage: 30 });
  res.render('audit/index', { title: req.t('nav.audit'), page, entities: await M.AuditLog.distinct('entity') });
});
