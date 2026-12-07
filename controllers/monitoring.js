const M = require('../models');
const audit = require('../services/audit');
const { asyncHandler, str, num, isId, escapeRegex } = require('../utils/helpers');
const { parseDate, parseDateTime, toInputDate, toInputDateTime } = require('../utils/dates');
const { paginate } = require('../utils/paginate');
const { formAction } = require('../middleware/forms');
const v = require('../validators');

const chOpts = async () => (await M.Chamber.find({ active: true }).sort({ name: 1 }).lean());
exports.temps = asyncHandler(async (req, res) => {
  const f = {}; if (isId(req.query.chamber)) f.chamber = req.query.chamber; if (req.query.abnormal === '1') f.abnormal = true;
  const from = parseDate(req.query.from), to = parseDate(req.query.to, { end: true }); if (from || to) { f.recordedAt = {}; if (from) f.recordedAt.$gte = from; if (to) f.recordedAt.$lte = to; }
  const chambers = await M.Chamber.find().sort({ name: 1 }).lean();
  const latest = await Promise.all(chambers.filter((c) => c.active).map(async (c) => ({ chamber: c, log: await M.TemperatureLog.findOne({ chamber: c._id }).sort({ recordedAt: -1 }).lean() })));
  const page = await paginate(M.TemperatureLog.find(f).populate('chamber', 'name').populate('recordedBy', 'name').sort({ recordedAt: -1 }), f, M.TemperatureLog, { page: req.query.page });
  const chart = isId(req.query.chamber) ? (await M.TemperatureLog.find({ chamber: req.query.chamber }).sort({ recordedAt: -1 }).limit(40).lean()).reverse() : null;
  res.render('temperature/index', { title: req.t('nav.temperature'), latest, page, chambers, chart, range: { min: req.settings.tempMin, max: req.settings.tempMax } });
});
exports.tempForm = asyncHandler(async (req, res) => res.render('temperature/form', { title: req.t('temp.new'), chambers: await chOpts(), values: { recordedAt: toInputDateTime(new Date()), chamber: req.query.chamber || '' } }));
exports.tempSave = formAction({
  view: 'temperature/form', validators: v.temperature, load: async (req) => ({ title: req.t('temp.new'), chambers: await chOpts() }),
  run: async (req, res) => {
    const c = await M.Chamber.findById(req.body.chamber); const t = num(req.body.temperature);
    const min = c.minTemp !== undefined && c.minTemp !== null ? c.minTemp : req.settings.tempMin; const max = c.maxTemp !== undefined && c.maxTemp !== null ? c.maxTemp : req.settings.tempMax;
    const abnormal = t < min || t > max;
    const log = await M.TemperatureLog.create({ chamber: c._id, temperature: t, recordedAt: parseDateTime(req.body.recordedAt), notes: str(req.body.notes), abnormal, recordedBy: req.user._id });
    if (abnormal) await audit.log({ user: req.user, action: 'temperature.abnormal', entity: 'TemperatureLog', entityId: log._id, summary: `${c.name}: ${t}C (allowed ${min}-${max})` });
    req.flash(abnormal ? 'warning' : 'success', abnormal ? 'temp.abnormal_saved' : 'common.saved'); res.redirect('/temperature');
  }
});
exports.maintList = asyncHandler(async (req, res) => {
  const f = {}; if (req.query.status) f.status = String(req.query.status); if (isId(req.query.chamber)) f.chamber = req.query.chamber;
  const page = await paginate(M.Maintenance.find(f).populate('chamber', 'name').populate('assignedTo', 'name').sort({ date: -1 }), f, M.Maintenance, { page: req.query.page });
  const cost = await M.Maintenance.aggregate([{ $match: f }, { $group: { _id: null, c: { $sum: '$cost' } } }]);
  res.render('temperature/maintenance', { title: req.t('nav.maintenance'), page, cost: cost[0] ? cost[0].c : 0, chambers: await chOpts() });
});
const mForm = async (req) => ({ chambers: await chOpts(), staff: await M.User.find({ active: true }).sort({ name: 1 }).select('name').lean() });
exports.maintForm = asyncHandler(async (req, res, next) => {
  let m = null; if (req.params.id) { m = await M.Maintenance.findById(req.params.id).lean(); if (!m) return next(); }
  res.render('temperature/maint-form', { title: req.t('maint.new'), m, ...(await mForm(req)), values: m ? { ...m, chamber: m.chamber ? String(m.chamber) : '', assignedTo: m.assignedTo ? String(m.assignedTo) : '', date: toInputDate(m.date) } : { date: toInputDate(new Date()), status: 'pending' } });
});
exports.maintSave = formAction({
  view: 'temperature/maint-form', validators: v.maintenance, load: async (req) => ({ title: req.t('maint.new'), m: null, ...(await mForm(req)) }),
  run: async (req, res) => {
    const b = req.body; const d = { category: str(b.category), chamber: isId(b.chamber) ? b.chamber : undefined, equipment: str(b.equipment), description: str(b.description), date: parseDate(b.date), cost: num(b.cost) || 0, status: b.status, assignedTo: isId(b.assignedTo) ? b.assignedTo : undefined };
    if (req.params.id) { const m = await M.Maintenance.findById(req.params.id); const before = m.toObject(); m.set(d); await m.save(); await audit.log({ user: req.user, action: 'maintenance.update', entity: 'Maintenance', entityId: m._id, summary: d.category, before, after: m }); }
    else { const m = await M.Maintenance.create({ ...d, createdBy: req.user._id }); await audit.log({ user: req.user, action: 'maintenance.create', entity: 'Maintenance', entityId: m._id, summary: d.category, after: m }); }
    req.flash('success', 'common.saved'); res.redirect('/maintenance');
  }
});
