const M = require('../models');
const ops = require('../services/operations');
const stock = require('../services/stock');
const accounting = require('../services/accounting');
const { asyncHandler, escapeRegex, str, isId } = require('../utils/helpers');
const { paginate } = require('../utils/paginate');
const { formAction } = require('../middleware/forms');
const { AppError } = require('../utils/errors');
const upload = require('../middleware/upload');
const { pickSeason } = require('./dashboard');
const v = require('../validators');

const FIELDS = ['name', 'fatherName', 'mobile', 'altMobile', 'village', 'postOffice', 'tehsil', 'district', 'address', 'notes'];
const data = (b) => { const o = {}; FIELDS.forEach((k) => { o[k] = str(b[k]); }); return o; };
const geo = async () => ({ villages: await M.Farmer.distinct('village') });
function checkUpload(req) {
  if (req.uploadError) throw new AppError('err.upload', { msg: req.uploadError.code === 'LIMIT_FILE_SIZE' ? '5 MB max' : req.uploadError.message });
  if (req.file && !upload.verifyMagic(req.file)) throw new AppError('err.upload_type');
}

exports.list = asyncHandler(async (req, res) => {
  const q = str(req.query.q); const f = {};
  if (q) { const r = new RegExp(escapeRegex(q), 'i'); f.$or = [{ name: r }, { mobile: r }, { farmerId: r }, { fatherName: r }]; }
  if (req.query.village) f.village = str(req.query.village);
  if (req.query.status === 'active') f.active = true; if (req.query.status === 'inactive') f.active = false;
  const page = await paginate(M.Farmer.find(f).sort({ name: 1 }).lean(), f, M.Farmer, { page: req.query.page });
  res.render('farmers/index', { title: req.t('nav.farmers'), page, villages: (await geo()).villages.sort() });
});
exports.newForm = asyncHandler(async (req, res) => res.render('farmers/form', { title: req.t('farmers.new'), farmer: null, ...(await geo()), values: { village: req.query.village || '' } }));
exports.create = formAction({
  view: 'farmers/form', validators: v.farmer, load: async (req) => ({ title: req.t('farmers.new'), farmer: null, ...(await geo()) }),
  run: async (req, res) => {
    checkUpload(req);
    const d = data(req.body); if (req.file) d.photo = '/uploads/' + req.file.filename;
    try { const f = await ops.createFarmer(d, req.user, { force: req.body.force === '1' }); req.flash('success', 'farmers.created'); res.redirect('/farmers/' + f._id); }
    catch (e) { if (req.file) upload.remove(req.file.filename); throw e; }
  }
});
exports.show = asyncHandler(async (req, res, next) => {
  if (!isId(req.params.id)) return next();
  const farmer = await M.Farmer.findById(req.params.id).lean(); if (!farmer) return next();
  const { seasons, season } = await pickSeason(req.query.season);
  const sid = season && season._id; const fm = { farmer: farmer._id };
  const summaries = await Promise.all(seasons.map(async (s) => {
    const pos = await stock.position({ farmer: farmer._id, season: s._id });
    const dep = await M.Deposit.aggregate([{ $match: { farmer: farmer._id, season: s._id, status: 'active' } }, { $group: { _id: null, b: { $sum: '$bags' } } }]);
    const bal = await accounting.balance({ farmer: farmer._id, season: s._id });
    return { season: s, deposited: dep[0] ? dep[0].b : 0, available: pos.bags, withdrawn: (dep[0] ? dep[0].b : 0) - pos.bags, ...bal };
  }));
  const sm = sid ? { ...fm, season: sid } : fm;
  const [stacks, arrivals, deposits, withdrawals, payments] = await Promise.all([
    sid ? stock.farmerStacks(farmer._id, sid) : [],
    M.Arrival.find(sm).sort({ arrivedAt: -1 }).limit(30).lean(), M.Deposit.find(sm).populate('chamber stack', 'name').sort({ depositedAt: -1 }).limit(30).lean(),
    M.Withdrawal.find(sm).populate('chamber stack', 'name').sort({ withdrawnAt: -1 }).limit(30).lean(), M.Payment.find(sm).sort({ paidAt: -1 }).limit(30).lean()
  ]);
  res.render('farmers/show', { title: farmer.name, farmer, seasons, season, summaries: summaries.filter((s) => s.deposited || s.charges || s.paid), stacks, arrivals, deposits, withdrawals, payments,
    selected: summaries.find((s) => season && String(s.season._id) === String(season._id)) });
});
exports.editForm = asyncHandler(async (req, res, next) => {
  const farmer = await M.Farmer.findById(req.params.id).lean(); if (!farmer) return next();
  res.render('farmers/form', { title: req.t('farmers.edit'), farmer, values: farmer, ...(await geo()) });
});
exports.update = formAction({
  view: 'farmers/form', validators: v.farmer,
  load: async (req) => ({ title: req.t('farmers.edit'), farmer: await M.Farmer.findById(req.params.id).lean(), ...(await geo()) }),
  run: async (req, res) => {
    checkUpload(req);
    const d = data(req.body); const old = await M.Farmer.findById(req.params.id).lean();
    if (!old) throw new AppError('err.not_found', {}, 404);
    if (req.file) d.photo = '/uploads/' + req.file.filename;
    try { await ops.updateFarmer(req.params.id, d, req.user, { force: req.body.force === '1' }); if (req.file) upload.remove(old.photo); req.flash('success', 'common.saved'); res.redirect('/farmers/' + req.params.id); }
    catch (e) { if (req.file) upload.remove(req.file.filename); throw e; }
  }
});
exports.toggle = asyncHandler(async (req, res, next) => {
  const f = await M.Farmer.findById(req.params.id); if (!f) return next();
  const before = f.toObject(); f.active = !f.active; await f.save();
  await require('../services/audit').log({ user: req.user, action: f.active ? 'farmer.activate' : 'farmer.deactivate', entity: 'Farmer', entityId: f._id, summary: f.farmerId, before, after: f });
  req.flash('success', 'common.saved'); res.redirect('/farmers/' + f._id);
});

/* JSON helpers used by the entry forms (type-ahead + live stock/dues info) */
exports.apiSearch = asyncHandler(async (req, res) => {
  const q = str(req.query.q); if (q.length < 1) return res.json([]);
  const r = new RegExp(escapeRegex(q), 'i');
  const rows = await M.Farmer.find({ active: true, $or: [{ name: r }, { mobile: r }, { farmerId: r }, { fatherName: r }] }).sort({ name: 1 }).limit(12).lean();
  res.json(rows.map((f) => ({ id: f._id, farmerId: f.farmerId, name: f.name, fatherName: f.fatherName || '', village: f.village, mobile: f.mobile })));
});
exports.apiPosition = asyncHandler(async (req, res) => {
  if (!isId(req.params.id) || !isId(req.query.season)) return res.status(400).json({ error: 'bad request' });
  const [stacks, bal, arrivals, settings] = await Promise.all([stock.farmerStacks(req.params.id, req.query.season), accounting.balance({ farmer: req.params.id, season: req.query.season }),
    M.Arrival.find({ farmer: req.params.id, season: req.query.season, status: { $in: ['received', 'partial'] } }).sort({ arrivedAt: -1 }).lean(), M.Setting.get()]);
  res.json({
    stacks: stacks.map((s) => ({ chamber: s.chamber._id, chamberName: s.chamber.name, stack: s.stack._id, stackName: s.stack.name, bags: s.bags })),
    available: stacks.reduce((a, s) => a + s.bags, 0), balance: bal.balance, rule: settings.dueRule, canOverride: req.can('withdrawals.override'),
    arrivals: arrivals.map((a) => ({ id: a._id, receiptNo: a.receiptNo, remaining: a.bags - a.depositedBags, bags: a.bags, weight: a.netWeight }))
  });
});
