const M = require('../models');
const ops = require('../services/operations');
const { asyncHandler, str, num, isId, round2 } = require('../utils/helpers');
const { parseDateTime, toInputDateTime } = require('../utils/dates');
const { paginate } = require('../utils/paginate');
const { formAction } = require('../middleware/forms');
const sh = require('./_shared');
const v = require('../validators');

const payload = (b) => ({ farmer: b.farmer, season: b.season, arrival: isId(b.arrival) ? b.arrival : undefined, chamber: b.chamber, stack: b.stack, bags: num(b.bags),
  weight: b.weight === '' || b.weight === undefined ? undefined : num(b.weight), depositedAt: parseDateTime(b.depositedAt), notes: str(b.notes), submitKey: str(b.submitKey) || undefined,
  rentPerBag: b.rentPerBag === '' || b.rentPerBag === undefined ? undefined : num(b.rentPerBag), optional: [].concat(b.optional || []).map(Number).filter(Number.isInteger),
  customCharges: [].concat(b.ccName || []).map((n, i) => ({ name: str(n), amount: num([].concat(b.ccAmount || [])[i]) })).filter((c) => c.name && c.amount > 0) });
const rateMap = (seasons) => Object.fromEntries(seasons.map((s) => [String(s._id), { storage: s.rates.storagePerBag, handling: s.rates.handlingPerBag, loading: s.rates.loadingPerBag, extras: (s.extraCharges || []).map((x) => ({ name: x.name, rate: x.perBag, type: x.type || 'per_bag', auto: x.auto !== false })) }]));
const load = async (req) => { const so = await sh.seasonOptions(); return { title: req.t('deposits.new'), ...so, rates: rateMap(so.seasons), ...(await sh.stackOptions()), farmerSel: await sh.farmerLabel(req.body.farmer), arrivals: [] }; };

exports.list = asyncHandler(async (req, res) => {
  const f = await sh.txFilter(req, { dateField: 'depositedAt' });
  if (isId(req.query.chamber)) f.chamber = req.query.chamber;
  const page = await paginate(M.Deposit.find(f).populate('farmer', 'name farmerId').populate('chamber stack', 'name').populate('season', 'name').sort({ depositedAt: -1 }), f, M.Deposit, { page: req.query.page });
  const agg = await M.Deposit.aggregate([{ $match: { ...f, status: 'active' } }, { $group: { _id: null, bags: { $sum: '$bags' }, w: { $sum: '$weight' } } }]);
  res.render('deposits/index', { title: req.t('nav.deposits'), page, totals: agg[0] || { bags: 0, w: 0 }, ...(await sh.seasonOptions()), ...(await sh.stackOptions({ onlyActive: false })) });
});
exports.newForm = asyncHandler(async (req, res) => {
  const so = await sh.seasonOptions(); const values = { depositedAt: toInputDateTime(new Date()), season: so.activeSeason ? String(so.activeSeason._id) : '', submitKey: res.locals.newKey() };
  let arrivals = [];
  if (isId(req.query.stack)) { const st = await M.Stack.findById(req.query.stack).lean(); if (st && st.active) Object.assign(values, { stack: String(st._id), chamber: String(st.chamber) }); }
  if (isId(req.query.arrival)) {
    const a = await M.Arrival.findById(req.query.arrival).lean();
    if (a && a.status !== 'void') { const left = a.bags - a.depositedBags; Object.assign(values, { arrival: String(a._id), farmer: String(a.farmer), season: String(a.season), bags: left, weight: round2(a.netWeight / a.bags * left) }); }
  } else if (isId(req.query.farmer)) values.farmer = req.query.farmer;
  if (values.farmer && values.season) arrivals = await M.Arrival.find({ farmer: values.farmer, season: values.season, status: { $in: ['received', 'partial'] } }).lean();
  res.render('deposits/form', { title: req.t('deposits.new'), ...so, rates: rateMap(so.seasons), ...(await sh.stackOptions()), farmerSel: await sh.farmerLabel(values.farmer), arrivals, values });
});
exports.create = formAction({
  view: 'deposits/form', validators: v.deposit, load,
  run: async (req, res) => {
    const { doc, duplicate } = await ops.createDeposit(payload(req.body), req.user, { canCustom: req.can('charges.custom') });
    req.flash(duplicate ? 'warning' : 'success', duplicate ? 'err.duplicate_submit' : 'deposits.created'); res.redirect('/deposits/' + doc._id);
  }
});
exports.show = asyncHandler(async (req, res, next) => {
  const deposit = await M.Deposit.findById(req.params.id).populate('farmer').populate('season', 'name').populate('chamber stack', 'name').populate('arrival', 'receiptNo').lean(); if (!deposit) return next();
  const charges = await M.Charge.find({ refModel: 'Deposit', refId: deposit._id }).lean();
  res.render('deposits/show', { title: deposit.receiptNo, deposit, charges });
});
exports.void = formAction({
  view: 'deposits/show', validators: v.reason,
  load: async (req) => { const deposit = await M.Deposit.findById(req.params.id).populate('farmer').populate('season', 'name').populate('chamber stack', 'name').populate('arrival', 'receiptNo').lean(); return { title: deposit.receiptNo, deposit, charges: [] }; },
  run: async (req, res) => { await ops.voidDeposit(req.params.id, str(req.body.reason), req.user); req.flash('success', 'common.saved'); res.redirect('/deposits/' + req.params.id); }
});
