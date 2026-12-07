const M = require('../models');
const ops = require('../services/operations');
const stock = require('../services/stock');
const { asyncHandler, str, num, isId } = require('../utils/helpers');
const { parseDateTime, toInputDateTime, startOfToday } = require('../utils/dates');
const { paginate } = require('../utils/paginate');
const { formAction } = require('../middleware/forms');
const sh = require('./_shared');
const v = require('../validators');

const payload = (b) => ({ farmer: b.farmer, season: b.season, chamber: b.chamber, stack: b.stack, bags: num(b.bags), withdrawnAt: parseDateTime(b.withdrawnAt), vehicleNo: str(b.vehicleNo),
  receiverName: str(b.receiverName), receiverMobile: str(b.receiverMobile), notes: str(b.notes), override: b.override === '1', overrideReason: str(b.overrideReason), confirmDue: b.confirmDue === '1', submitKey: str(b.submitKey) || undefined });
async function stackLines(farmer, season) { return isId(farmer) && isId(season) ? stock.farmerStacks(farmer, season) : []; }
const load = async (req) => ({ title: req.t('withdrawals.new'), ...(await sh.seasonOptions()), farmerSel: await sh.farmerLabel(req.body.farmer), lines: await stackLines(req.body.farmer, req.body.season) });

exports.list = asyncHandler(async (req, res) => {
  const f = await sh.txFilter(req, { dateField: 'withdrawnAt', textFields: ['receiptNo', 'gatePassNo', 'vehicleNo'] });
  const page = await paginate(M.Withdrawal.find(f).populate('farmer', 'name farmerId').populate('chamber stack', 'name').populate('season', 'name').sort({ withdrawnAt: -1 }), f, M.Withdrawal, { page: req.query.page });
  const agg = await M.Withdrawal.aggregate([{ $match: { ...f, status: 'active' } }, { $group: { _id: null, bags: { $sum: '$bags' } } }]);
  res.render('withdrawals/index', { title: req.t('nav.withdrawals'), page, totals: agg[0] || { bags: 0 }, ...(await sh.seasonOptions()) });
});
exports.newForm = asyncHandler(async (req, res) => {
  const so = await sh.seasonOptions();
  const values = { withdrawnAt: toInputDateTime(new Date()), season: so.activeSeason ? String(so.activeSeason._id) : '', farmer: isId(req.query.farmer) ? req.query.farmer : '', submitKey: res.locals.newKey() };
  if (isId(req.query.season)) values.season = req.query.season;
  res.render('withdrawals/form', { title: req.t('withdrawals.new'), ...so, farmerSel: await sh.farmerLabel(values.farmer), lines: await stackLines(values.farmer, values.season), values });
});
exports.create = formAction({
  view: 'withdrawals/form', validators: v.withdrawal, load,
  run: async (req, res) => {
    const { doc, duplicate } = await ops.createWithdrawal(payload(req.body), req.user, { canOverride: req.can('withdrawals.override') });
    req.flash(duplicate ? 'warning' : 'success', duplicate ? 'err.duplicate_submit' : 'withdrawals.created'); res.redirect('/withdrawals/' + doc._id);
  }
});
const populate = (q) => q.populate('farmer').populate('season', 'name').populate('chamber stack', 'name').populate('dueOverride.by gateVerifiedBy', 'name');
exports.show = asyncHandler(async (req, res, next) => {
  const withdrawal = await populate(M.Withdrawal.findById(req.params.id)).lean(); if (!withdrawal) return next();
  res.render('withdrawals/show', { title: withdrawal.receiptNo, withdrawal });
});
exports.void = formAction({
  view: 'withdrawals/show', validators: v.reason, load: async (req) => { const withdrawal = await populate(M.Withdrawal.findById(req.params.id)).lean(); return { title: withdrawal.receiptNo, withdrawal }; },
  run: async (req, res) => { await ops.voidWithdrawal(req.params.id, str(req.body.reason), req.user); req.flash('success', 'common.saved'); res.redirect('/withdrawals/' + req.params.id); }
});
// Gate: today's (and still-unreleased) gate passes
exports.gate = asyncHandler(async (req, res) => {
  const q = str(req.query.q); const f = { status: 'active' };
  if (q) { const r = new RegExp(require('../utils/helpers').escapeRegex(q), 'i'); const ids = (await M.Farmer.find({ $or: [{ name: r }, { mobile: r }] }).limit(50).select('_id').lean()).map((x) => x._id); f.$or = [{ gatePassNo: r }, { receiptNo: r }, { vehicleNo: r }, { farmer: { $in: ids } }]; }
  else f.$or = [{ gateVerified: false }, { withdrawnAt: { $gte: startOfToday() } }];
  const rows = await M.Withdrawal.find(f).populate('farmer', 'name farmerId village mobile').populate('chamber stack', 'name').sort({ gateVerified: 1, withdrawnAt: -1 }).limit(60).lean();
  res.render('withdrawals/gate', { title: req.t('nav.gate'), rows });
});
exports.verify = asyncHandler(async (req, res) => {
  try { await ops.gateVerify(req.params.id, req.user); req.flash('success', 'withdrawals.gate_done'); }
  catch (e) { if (!e.isAppError) throw e; req.flash('danger', e.key, e.params); }
  res.redirect(req.body.back === 'gate' ? '/gate' : '/withdrawals/' + req.params.id);
});
