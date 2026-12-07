const M = require('../models');
const ops = require('../services/operations');
const accounting = require('../services/accounting');
const { asyncHandler, str, num, isId, round2 } = require('../utils/helpers');
const { parseDateTime, toInputDateTime, fmtDateTime } = require('../utils/dates');
const { paginate } = require('../utils/paginate');
const { formAction } = require('../middleware/forms');
const { pickSeason } = require('./dashboard');
const sh = require('./_shared');
const v = require('../validators');

const payload = (b) => ({ farmer: b.farmer, season: b.season, kind: b.kind === 'refund' ? 'refund' : 'payment', amount: num(b.amount), method: str(b.method), reference: str(b.reference),
  paidAt: parseDateTime(b.paidAt), notes: str(b.notes), submitKey: str(b.submitKey) || undefined });
const load = (title) => async (req) => ({ title: req.t(title), ...(await sh.seasonOptions()), farmerSel: await sh.farmerLabel(req.body.farmer), methods: req.settings.paymentMethods });

exports.list = asyncHandler(async (req, res) => {
  const f = await sh.txFilter(req, { dateField: 'paidAt', textFields: ['receiptNo', 'reference'] });
  if (req.query.method) f.method = String(req.query.method);
  const page = await paginate(M.Payment.find(f).populate('farmer', 'name farmerId').populate('season', 'name').sort({ paidAt: -1 }), f, M.Payment, { page: req.query.page });
  const agg = await M.Payment.aggregate([{ $match: { ...f, status: 'active' } }, { $group: { _id: '$kind', amt: { $sum: '$amount' } } }]);
  const total = round2((agg.find((x) => x._id === 'payment') || { amt: 0 }).amt - (agg.find((x) => x._id === 'refund') || { amt: 0 }).amt);
  res.render('payments/index', { title: req.t('nav.payments'), page, total, methods: req.settings.paymentMethods, ...(await sh.seasonOptions()) });
});
exports.newForm = asyncHandler(async (req, res) => {
  const so = await sh.seasonOptions();
  const values = { paidAt: toInputDateTime(new Date()), season: so.activeSeason ? String(so.activeSeason._id) : '', farmer: isId(req.query.farmer) ? req.query.farmer : '', method: req.settings.paymentMethods[0], kind: 'payment', submitKey: res.locals.newKey() };
  if (isId(req.query.season)) values.season = req.query.season;
  res.render('payments/form', { title: req.t('payments.new'), ...so, farmerSel: await sh.farmerLabel(values.farmer), methods: req.settings.paymentMethods, values });
});
exports.create = formAction({
  view: 'payments/form', validators: v.payment, load: load('payments.new'),
  run: async (req, res) => {
    const { doc, duplicate } = await ops.createPayment(payload(req.body), req.user);
    req.flash(duplicate ? 'warning' : 'success', duplicate ? 'err.duplicate_submit' : 'payments.created'); res.redirect('/payments/' + doc._id);
  }
});
exports.show = asyncHandler(async (req, res, next) => {
  const payment = await M.Payment.findById(req.params.id).populate('farmer').populate('season', 'name').populate('voidedBy', 'name').lean(); if (!payment) return next();
  const bal = await accounting.balance({ farmer: payment.farmer._id, season: payment.season._id });
  res.render('payments/show', { title: payment.receiptNo, payment, bal });
});
exports.void = formAction({
  view: 'payments/show', validators: v.reason,
  load: async (req) => { const payment = await M.Payment.findById(req.params.id).populate('farmer').populate('season', 'name').lean(); return { title: payment.receiptNo, payment, bal: await accounting.balance({ farmer: payment.farmer._id, season: payment.season._id }) }; },
  run: async (req, res) => { await ops.voidPayment(req.params.id, str(req.body.reason), req.user); req.flash('success', 'common.saved'); res.redirect('/payments/' + req.params.id); }
});

/* ---- accounts: outstanding list, ledger, adjustments ---- */
exports.accounts = asyncHandler(async (req, res) => {
  const { seasons, season } = await pickSeason(req.query.season === 'all' ? null : req.query.season);
  const all = req.query.season === 'all';
  let rows = await accounting.byFarmer(all ? null : season && season._id);
  const q = str(req.query.q).toLowerCase();
  if (q) rows = rows.filter((r) => [r.farmerDoc.name, r.farmerDoc.mobile, r.farmerDoc.farmerId, r.farmerDoc.village].some((x) => String(x || '').toLowerCase().includes(q)));
  if (req.query.due !== '0') rows = rows.filter((r) => r.balance > 0);
  rows.sort((a, b) => b.balance - a.balance);
  const tot = rows.reduce((a, r) => ({ charges: round2(a.charges + r.charges), paid: round2(a.paid + r.paid), balance: round2(a.balance + r.balance) }), { charges: 0, paid: 0, balance: 0 });
  const perPage = 25; const pages = Math.max(Math.ceil(rows.length / perPage), 1); const pg = Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), pages);
  res.render('accounts/index', { title: req.t('nav.accounts'), seasons, season, all, rows: rows.slice((pg - 1) * perPage, pg * perPage), tot, page: { page: pg, pages, total: rows.length } });
});
exports.ledger = asyncHandler(async (req, res, next) => {
  const farmer = await M.Farmer.findById(req.params.farmerId).lean(); if (!farmer) return next();
  const { seasons, season } = await pickSeason(req.query.season === 'all' ? null : req.query.season);
  const all = req.query.season === 'all' || !season; const sid = all ? null : season._id;
  const [entries, bal, charges] = await Promise.all([accounting.ledger({ farmer: farmer._id, season: sid }), accounting.balance({ farmer: farmer._id, season: sid }),
    M.Charge.aggregate([{ $match: { farmer: farmer._id, ...(sid ? { season: sid } : {}) } }, { $group: { _id: '$category', amt: { $sum: '$amount' } } }])]);
  if (req.query.format) {
    const { t, lang } = sh.exportCtx(req);
    const cols = [{ key: 'date', label: t('f.date'), w: 2 }, { key: 'label', label: t('led.particulars'), w: 5 }, { key: 'season', label: t('f.season'), w: 2 }, { key: 'debit', label: t('led.debit'), w: 2, align: 'right' }, { key: 'credit', label: t('led.credit'), w: 2, align: 'right' }, { key: 'balance', label: t('led.balance'), w: 2, align: 'right' }];
    return sh.exportTable(req, res, { title: `${t('doc.title.ledger')}: ${farmer.name} (${farmer.farmerId})`, columns: cols, lang, filename: `ledger-${farmer.farmerId}`,
      rows: entries.map((e) => ({ date: fmtDateTime(e.at), label: e.label, season: e.season, debit: e.debit || '', credit: e.credit || '', balance: e.balance })), totals: { label: t('led.total'), debit: round2(bal.charges + bal.refunds), credit: bal.paid, balance: bal.balance } });
  }
  res.render('accounts/ledger', { title: req.t('led.title') + ': ' + farmer.name, farmer, seasons, season, all, entries, bal, charges });
});
const adjLoad = async (req) => ({ title: req.t('accounts.adjust'), ...(await sh.seasonOptions()), farmerSel: await sh.farmerLabel(req.body.farmer) });
exports.adjustForm = asyncHandler(async (req, res) => {
  const so = await sh.seasonOptions();
  res.render('accounts/adjust', { title: req.t('accounts.adjust'), ...so, farmerSel: await sh.farmerLabel(req.query.farmer), values: { farmer: req.query.farmer || '', season: so.activeSeason ? String(so.activeSeason._id) : '', direction: 'discount', category: 'other' } });
});
exports.adjust = formAction({
  view: 'accounts/adjust', validators: v.adjustment, load: adjLoad,
  run: async (req, res) => {
    const b = req.body; await ops.createAdjustment({ farmer: b.farmer, season: b.season, amount: num(b.amount), direction: b.direction, category: b.category, label: str(b.label), note: str(b.note) }, req.user);
    req.flash('success', 'common.saved'); res.redirect(`/accounts/ledger/${b.farmer}?season=${b.season}`);
  }
});
