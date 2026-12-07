const M = require('../models');
const ops = require('../services/operations');
const { asyncHandler, str, num, escapeRegex, round2 } = require('../utils/helpers');
const { parseDate, toInputDate, fmtDate } = require('../utils/dates');
const { paginate } = require('../utils/paginate');
const { formAction } = require('../middleware/forms');
const { AppError } = require('../utils/errors');
const upload = require('../middleware/upload');
const sh = require('./_shared');
const v = require('../validators');

const payload = (b) => ({ category: str(b.category), amount: num(b.amount), date: parseDate(b.date), method: str(b.method), description: str(b.description), vendor: str(b.vendor), submitKey: str(b.submitKey) || undefined });
const lists = (req) => ({ categories: req.settings.expenseCategories, methods: req.settings.paymentMethods });
function filter(req) {
  const f = { archived: req.query.archived === '1' };
  if (req.query.category) f.category = String(req.query.category);
  const from = parseDate(req.query.from); const to = parseDate(req.query.to, { end: true });
  if (from || to) { f.date = {}; if (from) f.date.$gte = from; if (to) f.date.$lte = to; }
  const q = str(req.query.q); if (q) { const r = new RegExp(escapeRegex(q), 'i'); f.$or = [{ description: r }, { vendor: r }, { expenseId: r }]; }
  return f;
}
exports.list = asyncHandler(async (req, res) => {
  const f = filter(req);
  if (req.query.format) {
    const { t, lang } = sh.exportCtx(req); const rows = await M.Expense.find(f).sort({ date: -1 }).lean();
    const total = round2(rows.reduce((a, r) => a + r.amount, 0));
    return sh.exportTable(req, res, { title: t('nav.expenses'), lang, filename: 'expenses', columns: [{ key: 'expenseId', label: t('f.expense_id'), w: 2 }, { key: 'date', label: t('f.date'), w: 2 }, { key: 'category', label: t('f.category'), w: 3 }, { key: 'description', label: t('f.description'), w: 5 }, { key: 'vendor', label: t('f.vendor'), w: 3 }, { key: 'method', label: t('f.method'), w: 2 }, { key: 'amount', label: t('f.amount'), w: 2, align: 'right' }],
      rows: rows.map((r) => ({ ...r, date: fmtDate(r.date) })), totals: { description: t('led.total'), amount: total } });
  }
  const [page, byCat, byMonth] = await Promise.all([
    paginate(M.Expense.find(f).populate('createdBy', 'name').sort({ date: -1 }), f, M.Expense, { page: req.query.page }),
    M.Expense.aggregate([{ $match: f }, { $group: { _id: '$category', amt: { $sum: '$amount' } } }, { $sort: { amt: -1 } }]),
    M.Expense.aggregate([{ $match: f }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$date', timezone: 'Asia/Kolkata' } }, amt: { $sum: '$amount' } } }, { $sort: { _id: -1 } }, { $limit: 12 }])
  ]);
  res.render('expenses/index', { title: req.t('nav.expenses'), page, byCat, byMonth, total: round2(byCat.reduce((a, c) => a + c.amt, 0)), ...lists(req) });
});
exports.newForm = (req, res) => res.render('expenses/form', { title: req.t('expenses.new'), expense: null, ...lists(req), values: { date: toInputDate(new Date()), method: req.settings.paymentMethods[0], submitKey: res.locals.newKey() } });
exports.create = formAction({
  view: 'expenses/form', validators: v.expense, load: async (req) => ({ title: req.t('expenses.new'), expense: null, ...lists(req) }),
  run: async (req) => {
    if (req.uploadError) throw new AppError('err.upload', { msg: req.uploadError.message });
    if (req.file && !upload.verifyMagic(req.file)) throw new AppError('err.upload_type');
    const d = payload(req.body); if (req.file) d.attachment = '/uploads/' + req.file.filename;
    try { const { duplicate } = await ops.createExpense(d, req.user); req.flash(duplicate ? 'warning' : 'success', duplicate ? 'err.duplicate_submit' : 'common.saved'); req.res.redirect('/expenses'); }
    catch (e) { if (req.file) upload.remove(req.file.filename); throw e; }
  }
});
exports.editForm = asyncHandler(async (req, res, next) => {
  const e = await M.Expense.findById(req.params.id).lean(); if (!e) return next();
  res.render('expenses/form', { title: req.t('expenses.edit'), expense: e, ...lists(req), values: { ...e, date: toInputDate(e.date) }, history: await M.AuditLog.find({ entity: 'Expense', entityId: e._id }).sort({ at: -1 }).lean() });
});
exports.update = formAction({
  view: 'expenses/form', validators: v.expense, load: async (req) => ({ title: req.t('expenses.edit'), expense: await M.Expense.findById(req.params.id).lean(), ...lists(req) }),
  run: async (req) => {
    if (req.uploadError) throw new AppError('err.upload', { msg: req.uploadError.message });
    if (req.file && !upload.verifyMagic(req.file)) throw new AppError('err.upload_type');
    const d = payload(req.body); delete d.submitKey; const old = await M.Expense.findById(req.params.id).lean(); if (req.file) d.attachment = '/uploads/' + req.file.filename;
    await ops.updateExpense(req.params.id, d, req.user); if (req.file && old.attachment) upload.remove(old.attachment);
    req.flash('success', 'common.saved'); req.res.redirect('/expenses');
  }
});
exports.archive = formAction({
  view: 'expenses/form', validators: v.reason, load: async (req) => ({ title: req.t('expenses.edit'), expense: await M.Expense.findById(req.params.id).lean(), ...lists(req), values: {} }),
  run: async (req) => { await ops.archiveExpense(req.params.id, str(req.body.reason), req.user); req.flash('success', 'common.saved'); req.res.redirect('/expenses'); }
});
