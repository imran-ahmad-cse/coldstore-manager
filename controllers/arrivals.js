const M = require('../models');
const ops = require('../services/operations');
const { asyncHandler, str, num } = require('../utils/helpers');
const { parseDateTime, toInputDateTime } = require('../utils/dates');
const { paginate } = require('../utils/paginate');
const { formAction } = require('../middleware/forms');
const sh = require('./_shared');
const v = require('../validators');

const payload = (b) => ({ farmer: b.farmer, season: b.season, arrivedAt: parseDateTime(b.arrivedAt), vehicleNo: str(b.vehicleNo), driverName: str(b.driverName), driverMobile: str(b.driverMobile),
  variety: str(b.variety), bags: num(b.bags), grossWeight: num(b.grossWeight), tareWeight: num(b.tareWeight) || 0, notes: str(b.notes), submitKey: str(b.submitKey) || undefined });
const load = (title) => async (req) => ({ title: req.t(title), ...(await sh.seasonOptions()), farmerSel: await sh.farmerLabel(req.body.farmer), varieties: req.settings.varieties });

exports.list = asyncHandler(async (req, res) => {
  const f = await sh.txFilter(req, { dateField: 'arrivedAt', textFields: ['receiptNo', 'vehicleNo'] });
  const page = await paginate(M.Arrival.find(f).populate('farmer', 'name farmerId village').populate('season', 'name').sort({ arrivedAt: -1 }), f, M.Arrival, { page: req.query.page });
  const agg = await M.Arrival.aggregate([{ $match: { ...f, status: { $ne: 'void' } } }, { $group: { _id: null, bags: { $sum: '$bags' }, net: { $sum: '$netWeight' } } }]);
  res.render('arrivals/index', { title: req.t('nav.arrivals'), page, totals: agg[0] || { bags: 0, net: 0 }, ...(await sh.seasonOptions()) });
});
exports.newForm = asyncHandler(async (req, res) => {
  const { activeSeason, ...rest } = await sh.seasonOptions();
  res.render('arrivals/form', { title: req.t('arrivals.new'), arrival: null, ...rest, activeSeason, farmerSel: await sh.farmerLabel(req.query.farmer), varieties: req.settings.varieties,
    values: { farmer: req.query.farmer || '', season: activeSeason ? String(activeSeason._id) : '', arrivedAt: toInputDateTime(new Date()), submitKey: res.locals.newKey() } });
});
exports.create = formAction({
  view: 'arrivals/form', validators: v.arrival, load: async (req) => ({ ...(await load('arrivals.new')(req)), arrival: null }),
  run: async (req, res) => {
    const { doc, duplicate } = await ops.createArrival(payload(req.body), req.user);
    req.flash(duplicate ? 'warning' : 'success', duplicate ? 'err.duplicate_submit' : 'arrivals.created'); res.redirect('/arrivals/' + doc._id);
  }
});
exports.show = asyncHandler(async (req, res, next) => {
  const arrival = await M.Arrival.findById(req.params.id).populate('farmer').populate('season', 'name').lean(); if (!arrival) return next();
  const [deposits, history] = await Promise.all([M.Deposit.find({ arrival: arrival._id }).populate('chamber stack', 'name').lean(), M.AuditLog.find({ entity: 'Arrival', entityId: arrival._id }).sort({ at: -1 }).lean()]);
  res.render('arrivals/show', { title: arrival.receiptNo, arrival, deposits, history });
});
exports.editForm = asyncHandler(async (req, res, next) => {
  const a = await M.Arrival.findById(req.params.id).lean(); if (!a) return next();
  res.render('arrivals/form', { title: req.t('arrivals.edit'), arrival: a, ...(await sh.seasonOptions()), farmerSel: await sh.farmerLabel(a.farmer), varieties: req.settings.varieties,
    values: { ...a, farmer: String(a.farmer), season: String(a.season), arrivedAt: toInputDateTime(a.arrivedAt), tareWeight: a.tareWeight || '' } });
});
exports.update = formAction({
  view: 'arrivals/form', validators: v.arrival, load: async (req) => ({ ...(await load('arrivals.edit')(req)), arrival: await M.Arrival.findById(req.params.id).lean() }),
  run: async (req, res) => { await ops.updateArrival(req.params.id, payload(req.body), req.user); req.flash('success', 'common.saved'); res.redirect('/arrivals/' + req.params.id); }
});
