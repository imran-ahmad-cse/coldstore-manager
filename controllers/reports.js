const mongoose = require('mongoose');
const M = require('../models');
const accounting = require('../services/accounting');
const { asyncHandler, round2, str, isId } = require('../utils/helpers');
const { parseDate, fmtDate, fmtDateTime, TZ } = require('../utils/dates');
const sh = require('./_shared');
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const fmtKey = { day: '%Y-%m-%d', month: '%Y-%m' };
const col = (key, label, extra = {}) => ({ key, label, ...extra });
const R = (label, label2) => ({ key: label, align: 'right' });

// Each report: { perm, filters[], run(q,t) -> { columns, rows, totals? } }.  q = parsed filters.
const reports = {
  farmers: { group: 'farmer', perm: 'reports.read', filters: ['village', 'from', 'to'],
    async run(q, t) {
      const f = {}; if (q.village) f.village = q.village; if (q.from || q.to) { f.registeredAt = {}; if (q.from) f.registeredAt.$gte = q.from; if (q.to) f.registeredAt.$lte = q.to; }
      const rows = (await M.Farmer.find(f).sort({ name: 1 }).lean()).map((x) => ({ ...x, status: x.active ? t('common.active') : t('common.inactive'), registeredAt: fmtDate(x.registeredAt) }));
      return { columns: [col('farmerId', t('f.farmer_id'), { w: 2 }), col('name', t('f.name'), { w: 4 }), col('fatherName', t('f.father'), { w: 4 }), col('mobile', t('f.mobile'), { w: 3 }), col('village', t('f.village'), { w: 3 }), col('tehsil', t('f.tehsil'), { w: 3 }), col('district', t('f.district'), { w: 3 }), col('status', t('f.status'), { w: 2 }), col('registeredAt', t('f.reg_date'), { w: 2 })], rows };
    } },
  'village-wise': { group: 'farmer', perm: 'reports.read', filters: ['season'],
    async run(q, t) {
      const [farmers, st] = await Promise.all([M.Farmer.find().lean(), M.StockTransaction.aggregate([{ $match: q.season ? { season: oid(q.season) } : {} }, { $group: { _id: '$farmer', bags: { $sum: '$bags' } } }])]);
      const sm = new Map(st.map((s) => [String(s._id), s.bags])); const g = new Map();
      farmers.forEach((x) => { const o = g.get(x.village) || { village: x.village, farmers: 0, active: 0, bags: 0 }; o.farmers++; if (x.active) o.active++; o.bags += sm.get(String(x._id)) || 0; g.set(x.village, o); });
      const rows = [...g.values()].sort((a, b) => a.village.localeCompare(b.village));
      return { columns: [col('village', t('f.village'), { w: 4 }), col('farmers', t('rep.farmers_count'), { align: 'right' }), col('active', t('common.active'), { align: 'right' }), col('bags', t('rep.bags_available'), { align: 'right' })], rows,
        totals: { village: t('led.total'), farmers: rows.reduce((a, r) => a + r.farmers, 0), active: rows.reduce((a, r) => a + r.active, 0), bags: rows.reduce((a, r) => a + r.bags, 0) } };
    } },
  'farmer-stock': { group: 'stock', perm: 'stock.read', filters: ['season', 'farmer', 'chamber'],
    async run(q, t) {
      const m = {}; if (q.season) m.season = oid(q.season); if (q.farmer) m.farmer = oid(q.farmer); if (q.chamber) m.chamber = oid(q.chamber);
      const agg = await M.StockTransaction.aggregate([{ $match: m }, { $group: { _id: { f: '$farmer', t: '$type' }, bags: { $sum: '$bags' }, w: { $sum: '$weight' } } }]);
      const g = new Map();
      agg.forEach((a) => { const o = g.get(String(a._id.f)) || { id: a._id.f, dep: 0, wd: 0, wt: 0 }; if (a._id.t === 'IN' || a._id.t === 'REVERSE_IN') { o.dep += a.bags; o.wt += a.w; } else { o.wd -= a.bags; o.wt += a.w; } g.set(String(a._id.f), o); });
      const fs = await M.Farmer.find({ _id: { $in: [...g.values()].map((x) => x.id) } }).lean(); const fm = new Map(fs.map((f) => [String(f._id), f]));
      const rows = [...g.values()].map((o) => ({ farmerId: fm.get(String(o.id)).farmerId, name: fm.get(String(o.id)).name, village: fm.get(String(o.id)).village, deposited: o.dep, withdrawn: o.wd, available: o.dep - o.wd, weight: round2(o.wt) })).sort((a, b) => a.name.localeCompare(b.name));
      return { columns: [col('farmerId', t('f.farmer_id'), { w: 2 }), col('name', t('f.name'), { w: 4 }), col('village', t('f.village'), { w: 3 }), col('deposited', t('rep.deposited'), { align: 'right' }), col('withdrawn', t('rep.withdrawn'), { align: 'right' }), col('available', t('rep.available'), { align: 'right' })], rows,
        totals: { name: t('led.total'), deposited: rows.reduce((a, r) => a + r.deposited, 0), withdrawn: rows.reduce((a, r) => a + r.withdrawn, 0), available: rows.reduce((a, r) => a + r.available, 0) } };
    } },
  'farmer-ledger': { group: 'farmer', perm: 'accounts.read', filters: ['farmer', 'season'], needFarmer: true,
    async run(q, t) {
      if (!q.farmer) return { columns: [], rows: [], need: 'farmer' };
      const entries = await accounting.ledger({ farmer: q.farmer, season: q.season }); const bal = await accounting.balance({ farmer: q.farmer, season: q.season });
      return { columns: [col('date', t('f.date'), { w: 2 }), col('label', t('led.particulars'), { w: 5 }), col('season', t('f.season'), { w: 2 }), col('debit', t('led.debit'), { align: 'right' }), col('credit', t('led.credit'), { align: 'right' }), col('balance', t('led.balance'), { align: 'right' })],
        rows: entries.map((e) => ({ date: fmtDateTime(e.at), label: e.label, season: e.season, debit: e.debit || '', credit: e.credit || '', balance: e.balance })), totals: { label: t('led.total'), debit: round2(bal.charges + bal.refunds), credit: bal.paid, balance: bal.balance } };
    } },
  outstanding: { group: 'farmer', perm: 'accounts.read', filters: ['season'],
    async run(q, t) {
      const rows = (await accounting.byFarmer(q.season)).filter((r) => r.balance > 0).sort((a, b) => b.balance - a.balance).map((r) => ({ farmerId: r.farmerDoc.farmerId, name: r.farmerDoc.name, village: r.farmerDoc.village, mobile: r.farmerDoc.mobile, charges: r.charges, paid: r.paid, balance: r.balance }));
      return { columns: [col('farmerId', t('f.farmer_id'), { w: 2 }), col('name', t('f.name'), { w: 4 }), col('village', t('f.village'), { w: 3 }), col('mobile', t('f.mobile'), { w: 3 }), col('charges', t('led.charges'), { align: 'right' }), col('paid', t('led.paid'), { align: 'right' }), col('balance', t('led.balance'), { align: 'right' })], rows,
        totals: { name: t('led.total'), charges: round2(rows.reduce((a, r) => a + r.charges, 0)), paid: round2(rows.reduce((a, r) => a + r.paid, 0)), balance: round2(rows.reduce((a, r) => a + r.balance, 0)) } };
    } },
  'stock-season': { group: 'stock', perm: 'stock.read', filters: [],
    async run(q, t) {
      const [seasons, agg] = await Promise.all([M.Season.find().sort({ startDate: -1 }).lean(), M.StockTransaction.aggregate([{ $group: { _id: { s: '$season', t: '$type' }, bags: { $sum: '$bags' } } }])]);
      const rows = seasons.map((s) => { let dep = 0; let wd = 0; agg.filter((a) => String(a._id.s) === String(s._id)).forEach((a) => { if (a._id.t === 'IN' || a._id.t === 'REVERSE_IN') dep += a.bags; else wd -= a.bags; }); return { season: s.name, deposited: dep, withdrawn: wd, available: dep - wd }; });
      return { columns: [col('season', t('f.season'), { w: 3 }), col('deposited', t('rep.deposited'), { align: 'right' }), col('withdrawn', t('rep.withdrawn'), { align: 'right' }), col('available', t('rep.available'), { align: 'right' })], rows,
        totals: { season: t('led.total'), deposited: rows.reduce((a, r) => a + r.deposited, 0), withdrawn: rows.reduce((a, r) => a + r.withdrawn, 0), available: rows.reduce((a, r) => a + r.available, 0) } };
    } },
  'stock-chamber': { group: 'stock', perm: 'stock.read', filters: ['season'],
    async run(q, t) {
      const [chambers, agg] = await Promise.all([M.Chamber.find().sort({ name: 1 }).lean(), M.StockTransaction.aggregate([{ $match: q.season ? { season: oid(q.season) } : {} }, { $group: { _id: '$chamber', bags: { $sum: '$bags' } } }])]);
      const sm = new Map(agg.map((a) => [String(a._id), a.bags]));
      const rows = chambers.map((c) => { const used = sm.get(String(c._id)) || 0; return { chamber: c.name, capacity: c.capacityBags, stored: used, free: c.capacityBags - used, util: c.capacityBags ? Math.round((used / c.capacityBags) * 100) + '%' : '' }; });
      return { columns: [col('chamber', t('f.chamber'), { w: 3 }), col('capacity', t('stock.capacity'), { align: 'right' }), col('stored', t('rep.available'), { align: 'right' }), col('free', t('stock.free'), { align: 'right' }), col('util', t('stock.utilization'), { align: 'right' })], rows,
        totals: { chamber: t('led.total'), capacity: rows.reduce((a, r) => a + r.capacity, 0), stored: rows.reduce((a, r) => a + r.stored, 0), free: rows.reduce((a, r) => a + r.free, 0) } };
    } },
  'stock-stack': { group: 'stock', perm: 'stock.read', filters: ['season', 'chamber'],
    async run(q, t) {
      const [stacks, chambers, agg] = await Promise.all([M.Stack.find(q.chamber ? { chamber: q.chamber } : {}).lean(), M.Chamber.find().lean(), M.StockTransaction.aggregate([{ $match: { ...(q.season ? { season: oid(q.season) } : {}), ...(q.chamber ? { chamber: oid(q.chamber) } : {}) } }, { $group: { _id: '$stack', bags: { $sum: '$bags' } } }])]);
      const cm = new Map(chambers.map((c) => [String(c._id), c.name])); const sm = new Map(agg.map((a) => [String(a._id), a.bags]));
      const rows = stacks.map((s) => { const used = sm.get(String(s._id)) || 0; return { chamber: cm.get(String(s.chamber)), stack: s.name, capacity: s.capacityBags, stored: used, free: s.capacityBags - used }; }).sort((a, b) => (a.chamber + a.stack).localeCompare(b.chamber + b.stack));
      return { columns: [col('chamber', t('f.chamber'), { w: 3 }), col('stack', t('f.stack'), { w: 3 }), col('capacity', t('stock.capacity'), { align: 'right' }), col('stored', t('rep.available'), { align: 'right' }), col('free', t('stock.free'), { align: 'right' })], rows,
        totals: { chamber: t('led.total'), capacity: rows.reduce((a, r) => a + r.capacity, 0), stored: rows.reduce((a, r) => a + r.stored, 0), free: rows.reduce((a, r) => a + r.free, 0) } };
    } }
};
// arrivals / withdrawals, daily / monthly
[['arrivals', M.Arrival, 'arrivedAt', 'bags', null], ['withdrawals', M.Withdrawal, 'withdrawnAt', 'bags', null]].forEach(([name, Model, field]) => {
  ['day', 'month'].forEach((g) => {
    reports[`${name}-${g === 'day' ? 'daily' : 'monthly'}`] = { group: 'tx', perm: 'reports.read', filters: ['from', 'to', 'season', 'farmer'],
      async run(q, t) {
        const m = { status: { $nin: ['void'] } }; if (q.season) m.season = oid(q.season); if (q.farmer) m.farmer = oid(q.farmer);
        if (q.from || q.to) { m[field] = {}; if (q.from) m[field].$gte = q.from; if (q.to) m[field].$lte = q.to; }
        const extra = name === 'arrivals' ? { net: { $sum: '$netWeight' } } : {};
        const agg = await Model.aggregate([{ $match: m }, { $group: { _id: { $dateToString: { format: fmtKey[g], date: `$${field}`, timezone: TZ } }, n: { $sum: 1 }, bags: { $sum: '$bags' }, ...extra } }, { $sort: { _id: 1 } }]);
        const rows = agg.map((a) => ({ period: a._id, count: a.n, bags: a.bags, net: a.net !== undefined ? round2(a.net) : undefined }));
        const columns = [col('period', t(g === 'day' ? 'f.date' : 'rep.month'), { w: 3 }), col('count', t('rep.entries'), { align: 'right' }), col('bags', t('f.bags'), { align: 'right' })]; if (name === 'arrivals') columns.push(col('net', t('f.net') + ' (kg)', { align: 'right' }));
        const totals = { period: t('led.total'), count: rows.reduce((a, r) => a + r.count, 0), bags: rows.reduce((a, r) => a + r.bags, 0) }; if (name === 'arrivals') totals.net = round2(rows.reduce((a, r) => a + (r.net || 0), 0));
        return { columns, rows, totals };
      } };
  });
});
reports['farmer-transactions'] = { group: 'tx', perm: 'reports.read', filters: ['from', 'to', 'farmer', 'season', 'chamber', 'type'],
  async run(q, t) {
    const base = (field) => { const m = {}; if (q.farmer) m.farmer = oid(q.farmer); if (q.season) m.season = oid(q.season); if (q.chamber) m.chamber = oid(q.chamber); if (q.from || q.to) { m[field] = {}; if (q.from) m[field].$gte = q.from; if (q.to) m[field].$lte = q.to; } return m; };
    const want = (k) => !q.type || q.type === k; const out = [];
    const pop = (qr) => qr.populate('farmer', 'name farmerId').populate('season', 'name').lean();
    if (want('arrival') && !q.chamber) (await pop(M.Arrival.find({ ...base('arrivedAt'), status: { $ne: 'void' } }).limit(2000))).forEach((x) => out.push({ at: x.arrivedAt, type: t('tx.arrival'), no: x.receiptNo, farmer: x.farmer, season: x.season, bags: x.bags, amount: '', detail: x.vehicleNo }));
    if (want('deposit')) (await pop(M.Deposit.find({ ...base('depositedAt'), status: 'active' }).limit(2000).populate('chamber stack', 'name'))).forEach((x) => out.push({ at: x.depositedAt, type: t('tx.deposit'), no: x.receiptNo, farmer: x.farmer, season: x.season, bags: x.bags, amount: '', detail: `${x.chamber.name}/${x.stack.name}` }));
    if (want('withdrawal')) (await pop(M.Withdrawal.find({ ...base('withdrawnAt'), status: 'active' }).limit(2000).populate('chamber stack', 'name'))).forEach((x) => out.push({ at: x.withdrawnAt, type: t('tx.withdrawal'), no: x.receiptNo, farmer: x.farmer, season: x.season, bags: -x.bags, amount: '', detail: `${x.chamber.name}/${x.stack.name}` }));
    if (want('payment') && !q.chamber) { const b = base('paidAt'); (await pop(M.Payment.find({ ...b, status: 'active' }).limit(2000))).forEach((x) => out.push({ at: x.paidAt, type: t(x.kind === 'refund' ? 'tx.refund' : 'tx.payment'), no: x.receiptNo, farmer: x.farmer, season: x.season, bags: '', amount: x.kind === 'refund' ? -x.amount : x.amount, detail: x.method })); }
    out.sort((a, b) => new Date(b.at) - new Date(a.at));
    const rows = out.map((x) => ({ date: fmtDateTime(x.at), type: x.type, no: x.no, farmer: `${x.farmer.name} (${x.farmer.farmerId})`, season: x.season.name, bags: x.bags, amount: x.amount, detail: x.detail }));
    return { columns: [col('date', t('f.date'), { w: 3 }), col('type', t('f.type'), { w: 2 }), col('no', t('doc.no'), { w: 3 }), col('farmer', t('f.farmer'), { w: 4 }), col('season', t('f.season'), { w: 2 }), col('bags', t('f.bags'), { align: 'right', w: 1 }), col('amount', t('f.amount'), { align: 'right', w: 2 }), col('detail', t('f.details'), { w: 3 })], rows };
  } };
// ---- financial ----
const dateMatch = (field, q) => { const m = {}; if (q.from || q.to) { m[field] = {}; if (q.from) m[field].$gte = q.from; if (q.to) m[field].$lte = q.to; } return m; };
reports['fin-summary'] = { group: 'fin', perm: 'finance.read', filters: ['season', 'from', 'to'],
  async run(q, t) {
    const sm = q.season ? { season: oid(q.season) } : {};
    const [ch, pay, exp, out] = await Promise.all([
      M.Charge.aggregate([{ $match: { ...sm, ...dateMatch('at', q) } }, { $group: { _id: { c: '$category', k: '$kind' }, amt: { $sum: '$amount' } } }]),
      M.Payment.aggregate([{ $match: { ...sm, status: 'active', ...dateMatch('paidAt', q) } }, { $group: { _id: '$kind', amt: { $sum: '$amount' } } }]),
      M.Expense.aggregate([{ $match: { archived: false, ...dateMatch('date', q) } }, { $group: { _id: null, amt: { $sum: '$amount' } } }]),
      accounting.byFarmer(q.season)
    ]);
    const cat = (c, kinds) => round2(ch.filter((x) => x._id.c === c && kinds.includes(x._id.k)).reduce((a, x) => a + x.amt, 0));
    const adj = round2(ch.filter((x) => ['adjustment', 'reversal'].includes(x._id.k)).reduce((a, x) => a + x.amt, 0));
    const charges = round2(ch.reduce((a, x) => a + x.amt, 0)); const paid = round2((pay.find((x) => x._id === 'payment') || { amt: 0 }).amt); const refunds = round2((pay.find((x) => x._id === 'refund') || { amt: 0 }).amt);
    const expenses = round2(exp[0] ? exp[0].amt : 0); const outstanding = round2(out.filter((r) => r.balance > 0).reduce((a, r) => a + r.balance, 0));
    const rows = [
      [t('chg.storage'), cat('storage', ['charge'])], [t('chg.handling'), cat('handling', ['charge'])], [t('chg.loading'), cat('loading', ['charge'])], [t('chg.other'), cat('other', ['charge'])], [t('rep.adjustments'), adj],
      [t('rep.total_revenue'), charges], [t('rep.collections'), paid], [t('rep.refunds'), -refunds], [t('rep.outstanding_now'), outstanding], [t('nav.expenses'), expenses], [t('rep.net_cash'), round2(paid - refunds - expenses)]
    ].map(([item, amount]) => ({ item, amount }));
    return { columns: [col('item', t('f.details'), { w: 6 }), col('amount', t('f.amount'), { align: 'right', w: 3 })], rows, note: t('rep.fin_note') };
  } };
reports['fin-monthly'] = { group: 'fin', perm: 'finance.read', filters: ['season', 'from', 'to'],
  async run(q, t) {
    const mon = (f) => ({ $dateToString: { format: '%Y-%m', date: f, timezone: TZ } }); const sm = q.season ? { season: oid(q.season) } : {};
    const [p, e] = await Promise.all([M.Payment.aggregate([{ $match: { ...sm, status: 'active', ...dateMatch('paidAt', q) } }, { $group: { _id: { m: mon('$paidAt'), k: '$kind' }, amt: { $sum: '$amount' } } }]), M.Expense.aggregate([{ $match: { archived: false, ...dateMatch('date', q) } }, { $group: { _id: mon('$date'), amt: { $sum: '$amount' } } }])]);
    const months = [...new Set([...p.map((x) => x._id.m), ...e.map((x) => x._id)])].sort();
    const rows = months.map((m) => { const inc = round2(p.filter((x) => x._id.m === m && x._id.k === 'payment').reduce((a, x) => a + x.amt, 0) - p.filter((x) => x._id.m === m && x._id.k === 'refund').reduce((a, x) => a + x.amt, 0)); const ex = round2((e.find((x) => x._id === m) || { amt: 0 }).amt); return { month: m, income: inc, expenses: ex, net: round2(inc - ex) }; });
    return { columns: [col('month', t('rep.month'), { w: 3 }), col('income', t('rep.income'), { align: 'right' }), col('expenses', t('nav.expenses'), { align: 'right' }), col('net', t('rep.net'), { align: 'right' })], rows, totals: { month: t('led.total'), income: round2(rows.reduce((a, r) => a + r.income, 0)), expenses: round2(rows.reduce((a, r) => a + r.expenses, 0)), net: round2(rows.reduce((a, r) => a + r.net, 0)) } };
  } };
reports['fin-methods'] = { group: 'fin', perm: 'finance.read', filters: ['season', 'from', 'to'],
  async run(q, t) {
    const agg = await M.Payment.aggregate([{ $match: { ...(q.season ? { season: oid(q.season) } : {}), status: 'active', ...dateMatch('paidAt', q) } }, { $group: { _id: { m: '$method', k: '$kind' }, amt: { $sum: '$amount' }, n: { $sum: 1 } } }]);
    const g = new Map(); agg.forEach((a) => { const o = g.get(a._id.m) || { method: a._id.m, n: 0, amount: 0 }; o.n += a.n; o.amount = round2(o.amount + (a._id.k === 'refund' ? -a.amt : a.amt)); g.set(a._id.m, o); });
    const rows = [...g.values()].sort((a, b) => b.amount - a.amount);
    return { columns: [col('method', t('f.method'), { w: 4 }), col('n', t('rep.entries'), { align: 'right' }), col('amount', t('f.amount'), { align: 'right' })], rows, totals: { method: t('led.total'), n: rows.reduce((a, r) => a + r.n, 0), amount: round2(rows.reduce((a, r) => a + r.amount, 0)) } };
  } };
reports['fin-collections'] = { group: 'fin', perm: 'finance.read', filters: ['season', 'from', 'to', 'farmer'],
  async run(q, t) {
    const m = { status: 'active', ...(q.season ? { season: oid(q.season) } : {}), ...(q.farmer ? { farmer: oid(q.farmer) } : {}), ...dateMatch('paidAt', q) };
    const list = await M.Payment.find(m).populate('farmer', 'name farmerId').populate('season', 'name').sort({ paidAt: -1 }).limit(5000).lean();
    const rows = list.map((p) => ({ date: fmtDateTime(p.paidAt), no: p.receiptNo, farmer: `${p.farmer.name} (${p.farmer.farmerId})`, season: p.season.name, method: p.method, reference: p.reference, amount: p.kind === 'refund' ? -p.amount : p.amount }));
    return { columns: [col('date', t('f.date'), { w: 3 }), col('no', t('doc.no'), { w: 3 }), col('farmer', t('f.farmer'), { w: 4 }), col('season', t('f.season'), { w: 2 }), col('method', t('f.method'), { w: 2 }), col('reference', t('f.reference'), { w: 3 }), col('amount', t('f.amount'), { align: 'right', w: 2 })], rows, totals: { farmer: t('led.total'), amount: round2(rows.reduce((a, r) => a + r.amount, 0)) } };
  } };
reports['fin-expenses'] = { group: 'fin', perm: 'finance.read', filters: ['from', 'to'],
  async run(q, t) {
    const agg = await M.Expense.aggregate([{ $match: { archived: false, ...dateMatch('date', q) } }, { $group: { _id: '$category', n: { $sum: 1 }, amt: { $sum: '$amount' } } }, { $sort: { amt: -1 } }]);
    const rows = agg.map((a) => ({ category: a._id, n: a.n, amount: round2(a.amt) }));
    return { columns: [col('category', t('f.category'), { w: 4 }), col('n', t('rep.entries'), { align: 'right' }), col('amount', t('f.amount'), { align: 'right' })], rows, totals: { category: t('led.total'), n: rows.reduce((a, r) => a + r.n, 0), amount: round2(rows.reduce((a, r) => a + r.amount, 0)) } };
  } };

const GROUPS = ['farmer', 'stock', 'tx', 'fin'];
function parseQ(req) {
  return { from: parseDate(req.query.from), to: parseDate(req.query.to, { end: true }), farmer: isId(req.query.farmer) ? req.query.farmer : null, season: isId(req.query.season) ? req.query.season : null,
    chamber: isId(req.query.chamber) ? req.query.chamber : null, type: ['arrival', 'deposit', 'withdrawal', 'payment'].includes(req.query.type) ? req.query.type : '', village: str(req.query.village) };
}
exports.index = (req, res) => {
  const items = Object.entries(reports).filter(([, r]) => req.can(r.perm)).map(([key, r]) => ({ key, group: r.group }));
  res.render('reports/index', { title: req.t('nav.reports'), items, groups: GROUPS });
};
exports.view = asyncHandler(async (req, res, next) => {
  const rep = reports[req.params.key]; if (!rep) return next();
  if (!req.can(rep.perm)) return res.status(403).render('errors/403', { title: 'Forbidden' });
  const q = parseQ(req); const { t, lang } = sh.exportCtx(req);
  const farmer = q.farmer ? await sh.farmerLabel(q.farmer) : null;
  if (req.query.format) {
    const out = await rep.run(q, t);
    const subtitle = [q.from && `${t('f.from')}: ${fmtDate(q.from)}`, q.to && `${t('f.to')}: ${fmtDate(q.to)}`].filter(Boolean).join('   ');
    return sh.exportTable(req, res, { title: t('rep.' + req.params.key), subtitle, columns: out.columns, rows: out.rows, totals: out.totals, filename: req.params.key, lang });
  }
  const out = await rep.run(q, req.t);
  res.render('reports/view', { title: req.t('rep.' + req.params.key), key: req.params.key, rep, out, farmerSel: farmer, ...(await sh.seasonOptions()), ...(await sh.stackOptions({ onlyActive: false })), villages: (await M.Farmer.distinct('village')).sort() });
});
exports.registry = reports;
