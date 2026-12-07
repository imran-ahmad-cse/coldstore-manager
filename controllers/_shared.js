const M = require('../models');
const { escapeRegex, str, isId } = require('../utils/helpers');
const { parseDate } = require('../utils/dates');

async function farmerLabel(id) {
  if (!isId(id)) return null;
  const f = await M.Farmer.findById(id).lean(); return f ? { id: String(f._id), label: `${f.name} (${f.farmerId}) - ${f.village}` } : null;
}
async function seasonOptions() {
  const seasons = await M.Season.find().sort({ startDate: -1 }).lean();
  return { seasons, seasonOpts: seasons.map((s) => ({ value: s._id, label: s.name + (s.status === 'active' ? ' *' : '') })), activeSeason: seasons.find((s) => s.status === 'active') };
}
async function stackOptions({ onlyActive = true } = {}) {
  const [chambers, stacks] = await Promise.all([M.Chamber.find(onlyActive ? { active: true } : {}).sort({ name: 1 }).lean(), M.Stack.find(onlyActive ? { active: true } : {}).sort({ name: 1 }).lean()]);
  const ok = new Set(chambers.map((c) => String(c._id)));
  return { chambers, stacks, chamberOpts: chambers.map((c) => ({ value: c._id, label: c.name })),
    stackOpts: stacks.filter((s) => ok.has(String(s.chamber))).map((s) => { const c = chambers.find((x) => String(x._id) === String(s.chamber)); return { value: s._id, label: `${c.name} / ${s.name}`, attrs: { 'data-chamber': String(s.chamber) } }; }) };
}
// Common list filter for transaction lists: free text (receipt / vehicle / farmer), date range, season, status
async function txFilter(req, { dateField, textFields = ['receiptNo'], status = true } = {}) {
  const f = {}; const q = str(req.query.q);
  if (q) {
    const r = new RegExp(escapeRegex(q), 'i');
    const ids = (await M.Farmer.find({ $or: [{ name: r }, { mobile: r }, { farmerId: r }] }).limit(100).select('_id').lean()).map((x) => x._id);
    f.$or = [...textFields.map((k) => ({ [k]: r })), { farmer: { $in: ids } }];
  }
  if (isId(req.query.farmer)) f.farmer = req.query.farmer;
  if (isId(req.query.season)) f.season = req.query.season;
  const from = parseDate(req.query.from); const to = parseDate(req.query.to, { end: true });
  if (from || to) { f[dateField] = {}; if (from) f[dateField].$gte = from; if (to) f[dateField].$lte = to; }
  if (status && req.query.status) f.status = req.query.status;
  return f;
}
const val = (b, k) => str(b[k]);
module.exports = { farmerLabel, seasonOptions, stackOptions, txFilter, val };

// ---- export helpers (CSV / PDF for any tabular report) ----
const { toCsv } = require('../utils/helpers');
const { makeT } = require('../utils/i18n');
const pdfSvc = require('../services/pdf');
function exportCtx(req) { const lang = req.lang === 'hi' && !pdfSvc.hasHindiFont() ? 'en' : req.lang; return { lang, t: makeT(lang) }; }
async function exportTable(req, res, { title, subtitle, columns, rows, totals, filename, lang }) {
  const fmt = req.query.format;
  if (fmt === 'csv') {
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}.csv"` });
    return res.send(toCsv(columns, totals ? [...rows, totals] : rows));
  }
  const buffer = await require('../services/documents').reportPdf({ title, subtitle, columns, rows, totals, lang });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `${req.query.download ? 'attachment' : 'inline'}; filename="${filename}.pdf"` });
  return res.send(buffer);
}
module.exports.exportCtx = exportCtx; module.exports.exportTable = exportTable;
