const mongoose = require('mongoose');
const { Charge, Payment, Farmer } = require('../models');
const { round2 } = require('../utils/helpers');
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const matchFor = ({ farmer, season }) => { const m = {}; if (farmer) m.farmer = oid(farmer); if (season) m.season = oid(season); return m; };

// balance = charges (incl. adjustments & reversals) - payments received + refunds paid out
async function balance(filter, session) {
  const m = matchFor(filter);
  const [c, p] = await Promise.all([
    Charge.aggregate([{ $match: m }, { $group: { _id: null, t: { $sum: '$amount' } } }]).session(session || null),
    Payment.aggregate([{ $match: { ...m, status: 'active' } }, { $group: { _id: '$kind', t: { $sum: '$amount' } } }]).session(session || null)
  ]);
  const charges = round2(c[0] ? c[0].t : 0);
  const paid = round2((p.find((x) => x._id === 'payment') || { t: 0 }).t);
  const refunds = round2((p.find((x) => x._id === 'refund') || { t: 0 }).t);
  return { charges, paid, refunds, balance: round2(charges - paid + refunds) };
}
// per-farmer totals for a season (or all) -> [{farmer, charges, paid, refunds, balance}]
async function byFarmer(season) {
  const m = matchFor({ season });
  const [c, p] = await Promise.all([
    Charge.aggregate([{ $match: m }, { $group: { _id: '$farmer', t: { $sum: '$amount' } } }]),
    Payment.aggregate([{ $match: { ...m, status: 'active' } }, { $group: { _id: { f: '$farmer', k: '$kind' }, t: { $sum: '$amount' } } }])
  ]);
  const map = new Map();
  const get = (id) => { const k = String(id); if (!map.has(k)) map.set(k, { farmer: id, charges: 0, paid: 0, refunds: 0, balance: 0 }); return map.get(k); };
  c.forEach((r) => { get(r._id).charges = round2(r.t); });
  p.forEach((r) => { const o = get(r._id.f); if (r._id.k === 'payment') o.paid = round2(r.t); else o.refunds = round2(r.t); });
  const rows = [...map.values()]; rows.forEach((o) => { o.balance = round2(o.charges - o.paid + o.refunds); });
  const farmers = await Farmer.find({ _id: { $in: rows.map((r) => r.farmer) } }).lean();
  const fm = new Map(farmers.map((f) => [String(f._id), f]));
  rows.forEach((r) => { r.farmerDoc = fm.get(String(r.farmer)); });
  return rows.filter((r) => r.farmerDoc);
}
// Chronological ledger with running balance
async function ledger({ farmer, season }) {
  const m = matchFor({ farmer, season });
  const [charges, payments] = await Promise.all([Charge.find(m).populate('season', 'name').lean(), Payment.find({ ...m }).populate('season', 'name').lean()]);
  const entries = [];
  charges.forEach((c) => entries.push({ at: c.at, type: c.kind, label: c.name, note: c.note, season: c.season && c.season.name, debit: c.amount > 0 ? c.amount : 0, credit: c.amount < 0 ? -c.amount : 0, ref: c.refModel }));
  payments.forEach((p) => {
    const v = p.status === 'void';
    entries.push({ at: p.paidAt, type: p.kind, label: (p.kind === 'refund' ? 'Refund' : 'Payment') + ' - ' + p.method + (v ? ' (VOID)' : ''), note: p.reference, season: p.season && p.season.name,
      debit: !v && p.kind === 'refund' ? p.amount : 0, credit: !v && p.kind === 'payment' ? p.amount : 0, receiptNo: p.receiptNo, void: v, paymentId: p._id });
  });
  entries.sort((a, b) => new Date(a.at) - new Date(b.at));
  let run = 0; entries.forEach((e) => { run = round2(run + e.debit - e.credit); e.balance = run; });
  return entries;
}
module.exports = { balance, byFarmer, ledger };
