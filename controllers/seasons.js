const M = require('../models');
const stock = require('../services/stock');
const accounting = require('../services/accounting');
const audit = require('../services/audit');
const { asyncHandler, str, round2 } = require('../utils/helpers');
const { parseDate, toInputDate } = require('../utils/dates');
const { formAction } = require('../middleware/forms');
const { AppError } = require('../utils/errors');
const mongoose = require('mongoose');
const v = require('../validators');

function data(b) {
  const extra = [].concat(b['extraName'] || []).map((n, i) => { const mode = String([].concat(b['extraMode'] || [])[i] || 'auto_bag'); return { name: str(n), perBag: Number([].concat(b['extraRate'] || [])[i]), type: /fixed$/.test(mode) ? 'fixed' : 'per_bag', auto: !/^opt/.test(mode) }; }).filter((x) => x.name && x.perBag > 0);
  return { name: str(b.name), startDate: parseDate(b.startDate), endDate: parseDate(b.endDate, { end: true }), notes: str(b.notes),
    rates: { storagePerBag: Number(b.storagePerBag) || 0, handlingPerBag: Number(b.handlingPerBag) || 0, loadingPerBag: Number(b.loadingPerBag) || 0 }, extraCharges: extra };
}
const toValues = (s) => ({ name: s.name, startDate: toInputDate(s.startDate), endDate: toInputDate(s.endDate), notes: s.notes, storagePerBag: s.rates.storagePerBag, handlingPerBag: s.rates.handlingPerBag, loadingPerBag: s.rates.loadingPerBag });

exports.list = asyncHandler(async (req, res) => {
  const seasons = await M.Season.find().sort({ startDate: -1 }).lean();
  res.render('seasons/index', { title: req.t('nav.seasons'), seasons });
});
exports.newForm = (req, res) => res.render('seasons/form', { title: req.t('seasons.new'), season: null, extras: [], values: {} });
exports.create = formAction({
  view: 'seasons/form', validators: v.season, load: async (req) => ({ title: req.t('seasons.new'), season: null, extras: [] }),
  run: async (req, res) => {
    try { const s = await M.Season.create(data(req.body)); await audit.log({ user: req.user, action: 'season.create', entity: 'Season', entityId: s._id, summary: s.name, after: s }); req.flash('success', 'common.saved'); res.redirect('/seasons'); }
    catch (e) { if (e.code === 11000) throw new AppError('err.duplicate_season'); throw e; }
  }
});
exports.editForm = asyncHandler(async (req, res, next) => {
  const s = await M.Season.findById(req.params.id).lean(); if (!s) return next();
  res.render('seasons/form', { title: req.t('seasons.edit'), season: s, extras: s.extraCharges, values: toValues(s) });
});
exports.update = formAction({
  view: 'seasons/form', validators: v.season, load: async (req) => { const s = await M.Season.findById(req.params.id).lean(); return { title: req.t('seasons.edit'), season: s, extras: s ? s.extraCharges : [] }; },
  run: async (req, res) => {
    const s = await M.Season.findById(req.params.id); if (!s) throw new AppError('err.not_found', {}, 404);
    const before = s.toObject(); s.set(data(req.body));
    try { await s.save(); } catch (e) { if (e.code === 11000) throw new AppError('err.duplicate_season'); throw e; }
    await audit.log({ user: req.user, action: 'season.update', entity: 'Season', entityId: s._id, summary: s.name + ' (rates apply to future deposits only)', before, after: s });
    req.flash('success', 'common.saved'); res.redirect('/seasons');
  }
});
exports.setStatus = asyncHandler(async (req, res, next) => {
  const s = await M.Season.findById(req.params.id); if (!s) return next();
  const to = req.params.status; if (!['active', 'closed'].includes(to)) return next();
  if (to === 'active') {
    const other = await M.Season.findOne({ status: 'active', _id: { $ne: s._id } });
    if (other) { req.flash('danger', 'err.another_active_season', { name: other.name }); return res.redirect('/seasons'); }
  }
  const before = s.toObject(); s.status = to; await s.save();
  await audit.log({ user: req.user, action: 'season.' + to, entity: 'Season', entityId: s._id, summary: s.name, before, after: s });
  req.flash('success', 'common.saved'); res.redirect('/seasons');
});
exports.show = asyncHandler(async (req, res, next) => {
  const season = await M.Season.findById(req.params.id).lean(); if (!season) return next();
  const [stockRows, fin] = await Promise.all([
    M.StockTransaction.aggregate([{ $match: { season: season._id } }, { $group: { _id: { f: '$farmer', t: '$type' }, bags: { $sum: '$bags' } } }]),
    accounting.byFarmer(season._id)
  ]);
  const map = new Map();
  const row = (id) => { const k = String(id); if (!map.has(k)) map.set(k, { id, deposited: 0, withdrawn: 0 }); return map.get(k); };
  stockRows.forEach((r) => { const o = row(r._id.f); if (r._id.t === 'IN' || r._id.t === 'REVERSE_IN') o.deposited += r.bags; else o.withdrawn -= r.bags; });
  const farmers = await M.Farmer.find({ _id: { $in: [...map.keys(), ...fin.map((f) => f.farmer)] } }).lean(); const fm = new Map(farmers.map((f) => [String(f._id), f]));
  fin.forEach((f) => { Object.assign(row(f.farmer), { charges: f.charges, paid: f.paid, refunds: f.refunds, balance: f.balance }); });
  const rows = [...map.values()].map((r) => ({ ...r, farmer: fm.get(String(r.id)), available: r.deposited - r.withdrawn, charges: r.charges || 0, paid: r.paid || 0, balance: r.balance || 0 })).filter((r) => r.farmer).sort((a, b) => a.farmer.name.localeCompare(b.farmer.name));
  const tot = rows.reduce((a, r) => ({ deposited: a.deposited + r.deposited, withdrawn: a.withdrawn + r.withdrawn, available: a.available + r.available, charges: round2(a.charges + r.charges), paid: round2(a.paid + r.paid), balance: round2(a.balance + r.balance) }), { deposited: 0, withdrawn: 0, available: 0, charges: 0, paid: 0, balance: 0 });
  res.render('seasons/show', { title: season.name, season, rows, tot });
});
