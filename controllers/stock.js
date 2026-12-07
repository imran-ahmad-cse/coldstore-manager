const M = require('../models');
const stock = require('../services/stock');
const audit = require('../services/audit');
const { asyncHandler, str, num, round2 } = require('../utils/helpers');
const { paginate } = require('../utils/paginate');
const { formAction } = require('../middleware/forms');
const { AppError } = require('../utils/errors');
const sh = require('./_shared');
const v = require('../validators');

exports.farmerTab = asyncHandler(async (req, res) => {
  const [chambers, stacks, occ, fac, so] = await Promise.all([M.Chamber.find().sort({ name: 1 }).lean(), M.Stack.find().sort({ name: 1 }).lean(), stock.occupancy(), stock.facilityTotals(), sh.seasonOptions()]);
  const rows = chambers.map((c) => ({ ...c, used: occ.chamber.get(String(c._id)) || 0, stacks: stacks.filter((s) => String(s.chamber) === String(c._id)).map((s) => ({ ...s, used: occ.stack.get(String(s._id)) || 0 })) }));
  let farmerRows = [];
  if ((req.query.tab || '') === 'farmer') {
    const m = {}; if (req.query.season) m.season = stock.oid(req.query.season);
    const agg = await M.StockTransaction.aggregate([{ $match: m }, { $group: { _id: '$farmer', bags: { $sum: '$bags' }, weight: { $sum: '$weight' } } }, { $match: { bags: { $gt: 0 } } }, { $sort: { bags: -1 } }]);
    const fs = await M.Farmer.find({ _id: { $in: agg.map((a) => a._id) } }).lean(); const fm = new Map(fs.map((f) => [String(f._id), f]));
    farmerRows = agg.map((a) => ({ farmer: fm.get(String(a._id)), bags: a.bags, weight: round2(a.weight) })).filter((r) => r.farmer);
  }
  res.render('stock/index', { title: req.t('nav.stock'), rows, fac, tab: 'farmer', farmerRows, ...so });
});
exports.stackDetail = asyncHandler(async (req, res, next) => {
  const stack = await M.Stack.findById(req.params.id).populate('chamber', 'name').lean(); if (!stack) return next();
  const agg = await M.StockTransaction.aggregate([{ $match: { stack: stack._id } }, { $group: { _id: { f: '$farmer', s: '$season' }, bags: { $sum: '$bags' } } }, { $match: { bags: { $gt: 0 } } }]);
  const [fs, ss] = await Promise.all([M.Farmer.find({ _id: { $in: agg.map((a) => a._id.f) } }).lean(), M.Season.find().lean()]);
  const fm = new Map(fs.map((f) => [String(f._id), f])); const sm = new Map(ss.map((s) => [String(s._id), s]));
  res.render('stock/stack', { title: `${stack.chamber.name} / ${stack.name}`, stack, rows: agg.map((a) => ({ farmer: fm.get(String(a._id.f)), season: sm.get(String(a._id.s)), bags: a.bags })).filter((r) => r.farmer) });
});
exports.movements = asyncHandler(async (req, res) => {
  const f = await sh.txFilter(req, { dateField: 'at', status: false });
  if (req.query.type) f.type = String(req.query.type);
  if (/^[a-f\d]{24}$/i.test(req.query.chamber || '')) f.chamber = req.query.chamber;
  const page = await paginate(M.StockTransaction.find(f).populate('farmer', 'name farmerId').populate('chamber stack', 'name').populate('season', 'name').sort({ at: -1, _id: -1 }), f, M.StockTransaction, { page: req.query.page, perPage: 30 });
  res.render('stock/movements', { title: req.t('stock.movements'), page, ...(await sh.seasonOptions()), ...(await sh.stackOptions({ onlyActive: false })) });
});

/* ---- chambers & stacks management ---- */
const chamberData = (b) => ({ name: str(b.name), capacityBags: num(b.capacityBags), minTemp: b.minTemp === '' ? undefined : num(b.minTemp), maxTemp: b.maxTemp === '' ? undefined : num(b.maxTemp), notes: str(b.notes) });
exports.chamberForm = asyncHandler(async (req, res, next) => {
  let c = null; if (req.params.id) { c = await M.Chamber.findById(req.params.id).lean(); if (!c) return next(); }
  res.render('stock/chamber-form', { title: req.t(c ? 'stock.edit_chamber' : 'stock.new_chamber'), chamber: c, values: c || {} });
});
exports.chamberSave = formAction({
  view: 'stock/chamber-form', validators: v.chamber, load: async (req) => ({ title: req.t('stock.new_chamber'), chamber: req.params.id ? await M.Chamber.findById(req.params.id).lean() : null }),
  run: async (req, res) => {
    const d = chamberData(req.body);
    try {
      if (req.params.id) {
        const c = await M.Chamber.findById(req.params.id); if (!c) throw new AppError('err.not_found', {}, 404);
        const used = (await stock.position({ chamber: c._id })).bags; if (d.capacityBags < used) throw new AppError('err.capacity_below_stock', { used });
        const before = c.toObject(); c.set(d); await c.save(); await audit.log({ user: req.user, action: 'chamber.update', entity: 'Chamber', entityId: c._id, summary: c.name, before, after: c });
      } else { const c = await M.Chamber.create(d); await audit.log({ user: req.user, action: 'chamber.create', entity: 'Chamber', entityId: c._id, summary: c.name, after: c }); }
    } catch (e) { if (e.code === 11000) throw new AppError('err.duplicate_name'); throw e; }
    req.flash('success', 'common.saved'); res.redirect('/stock');
  }
});
exports.stackForm = asyncHandler(async (req, res, next) => {
  let s = null; if (req.params.id) { s = await M.Stack.findById(req.params.id).lean(); if (!s) return next(); }
  const chambers = await M.Chamber.find({ active: true }).sort({ name: 1 }).lean();
  res.render('stock/stack-form', { title: req.t(s ? 'stock.edit_stack' : 'stock.new_stack'), stack: s, chamberOpts: chambers.map((c) => ({ value: c._id, label: c.name })), values: s ? { ...s, chamber: String(s.chamber) } : { chamber: req.query.chamber || '' } });
});
exports.stackSave = formAction({
  view: 'stock/stack-form', validators: v.stack,
  load: async (req) => ({ title: req.t('stock.new_stack'), stack: req.params.id ? await M.Stack.findById(req.params.id).lean() : null, chamberOpts: (await M.Chamber.find({ active: true }).sort({ name: 1 }).lean()).map((c) => ({ value: c._id, label: c.name })) }),
  run: async (req, res) => {
    const d = { chamber: req.body.chamber, name: str(req.body.name), capacityBags: num(req.body.capacityBags) };
    try {
      if (req.params.id) {
        const s = await M.Stack.findById(req.params.id); if (!s) throw new AppError('err.not_found', {}, 404);
        if (String(s.chamber) !== String(d.chamber) && (await stock.position({ stack: s._id })).bags > 0) throw new AppError('err.stack_has_stock');
        const used = (await stock.position({ stack: s._id })).bags; if (d.capacityBags < used) throw new AppError('err.capacity_below_stock', { used });
        const before = s.toObject(); s.set(d); await s.save(); await audit.log({ user: req.user, action: 'stack.update', entity: 'Stack', entityId: s._id, summary: s.name, before, after: s });
      } else { const s = await M.Stack.create(d); await audit.log({ user: req.user, action: 'stack.create', entity: 'Stack', entityId: s._id, summary: s.name, after: s }); }
    } catch (e) { if (e.code === 11000) throw new AppError('err.duplicate_name'); throw e; }
    req.flash('success', 'common.saved'); res.redirect('/stock');
  }
});
exports.toggle = asyncHandler(async (req, res, next) => {
  const Model = req.params.kind === 'chamber' ? M.Chamber : req.params.kind === 'stack' ? M.Stack : null; if (!Model) return next();
  const d = await Model.findById(req.params.id); if (!d) return next();
  if (d.active) {
    const used = (await stock.position(req.params.kind === 'chamber' ? { chamber: d._id } : { stack: d._id })).bags;
    if (used > 0) { req.flash('danger', 'err.has_stock', { n: used }); return res.redirect('/stock'); }
  }
  d.active = !d.active; await d.save();
  await audit.log({ user: req.user, action: `${req.params.kind}.${d.active ? 'activate' : 'deactivate'}`, entity: Model.modelName, entityId: d._id, summary: d.name });
  req.flash('success', 'common.saved'); res.redirect('/stock');
});

/* ---------------- chamber layout (2D / 3D) ---------------- */
const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
const rowOf = (s) => { if (s.row) return s.row; const m = /^\s*([A-Za-z]+)\s*[-_ ]?\s*\d+\s*$/.exec(s.name); return m ? m[1].toUpperCase() : '-'; };
const stateOf = (active, used, cap) => (!active ? 'blocked' : used <= 0 ? 'free' : used >= cap ? 'full' : used / cap >= 0.85 ? 'high' : 'used');

exports.index = asyncHandler(async (req, res, next) => {
  if (req.query.tab === 'farmer') return exports.farmerTab(req, res, next);
  const [chambers, stacks, perFarmer, fac, seasons] = await Promise.all([
    M.Chamber.find().sort({ name: 1 }).lean(), M.Stack.find().lean(),
    M.StockTransaction.aggregate([{ $group: { _id: { stack: '$stack', farmer: '$farmer', season: '$season' }, bags: { $sum: '$bags' } } }, { $match: { bags: { $gt: 0 } } }]),
    stock.facilityTotals(), M.Season.find().lean()
  ]);
  const farmers = await M.Farmer.find({ _id: { $in: [...new Set(perFarmer.map((x) => String(x._id.farmer)))] } }).select('name farmerId village').lean();
  const fm = new Map(farmers.map((f) => [String(f._id), f])); const sm = new Map(seasons.map((x) => [String(x._id), x.name]));
  const byStack = new Map();
  perFarmer.forEach((x) => { const f = fm.get(String(x._id.farmer)); if (!f) return; const k = String(x._id.stack); if (!byStack.has(k)) byStack.set(k, []); byStack.get(k).push({ id: String(f._id), code: f.farmerId, name: f.name, village: f.village, season: sm.get(String(x._id.season)) || '', bags: x.bags }); });
  const temps = await Promise.all(chambers.map((c) => M.TemperatureLog.findOne({ chamber: c._id }).sort({ recordedAt: -1 }).lean()));
  const data = {};
  const view = chambers.map((c, ci) => {
    const mine = stacks.filter((s) => String(s.chamber) === String(c._id)).sort((a, b) => natural(rowOf(a) + '_' + a.name, rowOf(b) + '_' + b.name));
    const rowsMap = new Map(); let used = 0; const people = new Set();
    mine.forEach((s) => {
      const list = (byStack.get(String(s._id)) || []).sort((a, b) => b.bags - a.bags); const u = list.reduce((a, x) => a + x.bags, 0); used += u; list.forEach((x) => people.add(x.id));
      const st = { id: String(s._id), name: s.name, capacity: s.capacityBags, used: u, free: Math.max(s.capacityBags - u, 0), pct: s.capacityBags ? Math.min(u / s.capacityBags, 1) : 0, state: stateOf(c.active && s.active, u, s.capacityBags), active: c.active && s.active, farmers: list };
      data[st.id] = { name: s.name, chamberId: String(c._id), chamberName: c.name, capacity: st.capacity, used: u, free: st.free, state: st.state, active: st.active, farmers: list };
      const r = rowOf(s); if (!rowsMap.has(r)) rowsMap.set(r, []); rowsMap.get(r).push(st);
    });
    const rows = [...rowsMap.entries()].sort((a, b) => natural(a[0], b[0])).map(([label, list]) => ({ label, stacks: list.sort((a, b) => natural(a.name, b.name)) }));
    const t = temps[ci]; const lo = c.minTemp != null ? c.minTemp : req.settings.tempMin; const hi = c.maxTemp != null ? c.maxTemp : req.settings.tempMax;
    return { ...c, _id: String(c._id), rows, stackCount: mine.length, used, farmerCount: people.size, cols: Math.max(1, ...rows.map((r) => r.stacks.length)), temp: t ? { value: t.temperature, abnormal: t.abnormal, at: t.recordedAt, lo, hi } : null };
  });
  res.render('stock/map', { title: req.t('map.title'), chambers: view, fac, mapData: data, tab: 'map' });
});

const nextRowLetter = async (chamberId) => {
  const st = await M.Stack.find({ chamber: chamberId }).lean(); const letters = st.map((s) => rowOf(s)).filter((l) => /^[A-Z]$/.test(l)).sort();
  return letters.length ? String.fromCharCode(Math.min(letters[letters.length - 1].charCodeAt(0) + 1, 90)) : 'A';
};
exports.stacksBulkForm = asyncHandler(async (req, res, next) => {
  const chamber = await M.Chamber.findById(req.params.id).lean(); if (!chamber) return next();
  res.render('stock/stacks-add', { title: req.t('map.add_stacks_title'), chamber, values: { rows: 3, perRow: 8, capacityBags: 100, startRow: await nextRowLetter(chamber._id) } });
});
exports.stacksBulk = formAction({
  view: 'stock/stacks-add', validators: v.stacksBulk,
  load: async (req) => ({ title: req.t('map.add_stacks_title'), chamber: await M.Chamber.findById(req.params.id).lean() }),
  run: async (req, res) => {
    const chamber = await M.Chamber.findById(req.params.id); if (!chamber) throw new AppError('err.not_found', {}, 404);
    const rows = num(req.body.rows); const perRow = num(req.body.perRow); const cap = num(req.body.capacityBags);
    if (rows * perRow > 400) throw new AppError('err.too_many_stacks');
    const start = (str(req.body.startRow) || 'A').toUpperCase().charCodeAt(0); if (start + rows - 1 > 90) throw new AppError('err.too_many_stacks');
    const existing = new Set((await M.Stack.find({ chamber: chamber._id }).select('name').lean()).map((s) => s.name.toUpperCase()));
    const docs = [];
    for (let r = 0; r < rows; r++) for (let c = 1; c <= perRow; c++) { const letter = String.fromCharCode(start + r); const name = letter + c; if (!existing.has(name)) docs.push({ chamber: chamber._id, name, row: letter, capacityBags: cap }); }
    if (docs.length) await M.Stack.insertMany(docs);
    await audit.log({ user: req.user, action: 'stack.bulk_create', entity: 'Chamber', entityId: chamber._id, summary: `${chamber.name}: ${docs.length} stacks` });
    req.flash('success', 'map.created', { n: docs.length }); res.redirect('/stock');
  }
});
