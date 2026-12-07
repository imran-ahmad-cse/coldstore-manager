// All stock- and money-changing business operations. Controllers never touch these ledgers directly.
const M = require('../models');
const { AppError } = require('../utils/errors');
const { round2, escapeRegex } = require('../utils/helpers');
const { runInTransaction } = require('./tx');
const numbering = require('./numbering');
const stock = require('./stock');
const accounting = require('./accounting');
const audit = require('./audit');
const receipts = require('./receipts');

const byKey = async (Model, key) => (key ? Model.findOne({ submitKey: key }) : null);
const opName = (u) => (u && (u.name || u.username)) || '';

/* ---------------- Farmers ---------------- */
async function findDuplicates(d, excludeId) {
  const or = [{ mobile: d.mobile }];
  if (d.name && d.village) or.push({ name: new RegExp('^' + escapeRegex(d.name) + '$', 'i'), village: new RegExp('^' + escapeRegex(d.village) + '$', 'i'), fatherName: new RegExp('^' + escapeRegex(d.fatherName || '') + '$', 'i') });
  const q = { $or: or }; if (excludeId) q._id = { $ne: excludeId };
  return M.Farmer.find(q).limit(5).lean();
}
async function createFarmer(d, user, { force = false } = {}) {
  if (!force) {
    const dup = await findDuplicates(d);
    if (dup.length) { const e = new AppError('err.duplicate_farmer', { name: dup[0].name, id: dup[0].farmerId }); e.duplicates = dup; throw e; }
  }
  return runInTransaction(async (session) => {
    const farmerId = await numbering.farmerId(session);
    const regNo = await numbering.docNumber('farmerReg', session);
    const [f] = await M.Farmer.create([{ ...d, farmerId, registrationReceipt: regNo, createdBy: user._id }], { session });
    await receipts.issue({ type: 'farmer', refModel: 'Farmer', refId: f._id, number: regNo, farmer: f._id, user }, session);
    await audit.log({ user, action: 'farmer.create', entity: 'Farmer', entityId: f._id, summary: `${f.farmerId} ${f.name}`, after: f }, session);
    return f;
  });
}
async function updateFarmer(id, d, user, { force = false } = {}) {
  const f = await M.Farmer.findById(id); if (!f) throw new AppError('err.not_found', {}, 404);
  if (!force && d.mobile !== f.mobile) {
    const dup = await findDuplicates(d, f._id);
    if (dup.some((x) => x.mobile === d.mobile)) { const e = new AppError('err.duplicate_farmer', { name: dup[0].name, id: dup[0].farmerId }); e.duplicates = dup; throw e; }
  }
  const before = f.toObject();
  f.set(d); await f.save();
  await audit.log({ user, action: 'farmer.update', entity: 'Farmer', entityId: f._id, summary: `${f.farmerId} ${f.name}`, before, after: f });
  return f;
}

/* ---------------- Shared checks ---------------- */
async function loadFarmerSeason(farmerId, seasonId, { needActive = false, date } = {}) {
  const [farmer, season] = await Promise.all([M.Farmer.findById(farmerId), M.Season.findById(seasonId)]);
  if (!farmer) throw new AppError('err.farmer_not_found');
  if (!farmer.active) throw new AppError('err.farmer_inactive');
  if (!season) throw new AppError('err.season_not_found');
  if (needActive && season.status !== 'active') throw new AppError('err.season_inactive');
  if (date && (date < season.startDate || date > season.endDate)) throw new AppError('err.date_outside_season', { name: season.name });
  return { farmer, season };
}

/* ---------------- Arrivals ---------------- */
function weights(d) {
  const gross = Number(d.grossWeight), tare = Number(d.tareWeight || 0);
  if (!(gross > 0) || tare < 0 || tare >= gross) throw new AppError('err.invalid_weight');
  return { grossWeight: gross, tareWeight: tare, netWeight: round2(gross - tare) };
}
async function createArrival(d, user) {
  const dup = await byKey(M.Arrival, d.submitKey); if (dup) return { doc: dup, duplicate: true };
  const w = weights(d);
  await loadFarmerSeason(d.farmer, d.season, { needActive: true, date: d.arrivedAt });
  const doc = await runInTransaction(async (session) => {
    const receiptNo = await numbering.docNumber('arrival', session);
    const [a] = await M.Arrival.create([{ ...d, ...w, receiptNo, operator: user._id, operatorName: opName(user) }], { session });
    await receipts.issue({ type: 'arrival', refModel: 'Arrival', refId: a._id, number: receiptNo, farmer: a.farmer, user }, session);
    await audit.log({ user, action: 'arrival.create', entity: 'Arrival', entityId: a._id, summary: `${receiptNo} ${a.bags} bags`, after: a }, session);
    return a;
  });
  return { doc };
}
async function updateArrival(id, d, user) {
  const a = await M.Arrival.findById(id); if (!a) throw new AppError('err.not_found', {}, 404);
  if (a.status === 'void') throw new AppError('err.record_void');
  const w = weights(d);
  if (a.depositedBags > 0) {
    if (String(a.farmer) !== String(d.farmer) || String(a.season) !== String(d.season)) throw new AppError('err.arrival_locked');
    if (d.bags < a.depositedBags) throw new AppError('err.bags_below_deposited', { n: a.depositedBags });
  } else await loadFarmerSeason(d.farmer, d.season, { date: d.arrivedAt });
  const before = a.toObject();
  a.set({ farmer: d.farmer, season: d.season, arrivedAt: d.arrivedAt, vehicleNo: d.vehicleNo, driverName: d.driverName, driverMobile: d.driverMobile,
    variety: d.variety, bags: d.bags, notes: d.notes, ...w });
  a.status = a.depositedBags === 0 ? 'received' : (a.depositedBags >= a.bags ? 'deposited' : 'partial');
  await a.save();
  await audit.log({ user, action: 'arrival.update', entity: 'Arrival', entityId: a._id, summary: a.receiptNo, before, after: a });
  return a;
}

/* ---------------- Deposits ---------------- */
async function createDeposit(d, user, opts = {}) {
  const dup = await byKey(M.Deposit, d.submitKey); if (dup) return { doc: dup, duplicate: true };
  const bags = Number(d.bags); if (!Number.isInteger(bags) || bags < 1) throw new AppError('err.invalid_bags');
  const { farmer, season } = await loadFarmerSeason(d.farmer, d.season, { needActive: true, date: d.depositedAt });
  const [chamber, stackDoc] = await Promise.all([M.Chamber.findById(d.chamber), M.Stack.findById(d.stack)]);
  if (!chamber || !stackDoc || String(stackDoc.chamber) !== String(chamber._id)) throw new AppError('err.stack_chamber_mismatch');
  if (!chamber.active || !stackDoc.active) throw new AppError('err.stack_inactive');
  const doc = await runInTransaction(async (session) => {
    await stock.lock(farmer._id, season._id, session);
    const [sp, cp, fac] = await Promise.all([stock.position({ stack: stackDoc._id }, session), stock.position({ chamber: chamber._id }, session), stock.facilityTotals()]);
    if (sp.bags + bags > stackDoc.capacityBags) throw new AppError('err.stack_capacity', { free: Math.max(stackDoc.capacityBags - sp.bags, 0) });
    if (cp.bags + bags > chamber.capacityBags) throw new AppError('err.chamber_capacity', { free: Math.max(chamber.capacityBags - cp.bags, 0) });
    if (fac.capacity > 0 && fac.stored + bags > fac.capacity) throw new AppError('err.facility_capacity', { free: Math.max(fac.remaining, 0) });
    let arrival = null;
    if (d.arrival) {
      arrival = await M.Arrival.findById(d.arrival).session(session || null);
      if (!arrival || arrival.status === 'void' || String(arrival.farmer) !== String(farmer._id) || String(arrival.season) !== String(season._id)) throw new AppError('err.arrival_mismatch');
      if (arrival.depositedBags + bags > arrival.bags) throw new AppError('err.arrival_exceeded', { left: arrival.bags - arrival.depositedBags });
    }
    const weight = d.weight !== undefined && d.weight !== '' && !isNaN(d.weight) ? Number(d.weight) : (arrival ? round2(arrival.netWeight / arrival.bags * bags) : 0);
    const receiptNo = await numbering.docNumber('deposit', session);
    const [dep] = await M.Deposit.create([{ receiptNo, farmer: farmer._id, season: season._id, arrival: arrival && arrival._id, chamber: chamber._id, stack: stackDoc._id,
      bags, weight, depositedAt: d.depositedAt, notes: d.notes, submitKey: d.submitKey, operator: user._id, operatorName: opName(user) }], { session });
    await stock.record({ farmer: farmer._id, season: season._id, chamber: chamber._id, stack: stackDoc._id, type: 'IN', bags, weight, refModel: 'Deposit', refId: dep._id, receiptNo, at: d.depositedAt, createdBy: user._id }, session);
    // ---- charges: season rates + optional season charges + (Owner/Manager only) rent override and custom charges ----
    const lines = [];
    const r = season.rates || {};
    const hasOverride = d.rentPerBag !== undefined && d.rentPerBag !== null && !Number.isNaN(Number(d.rentPerBag));
    const custom = (d.customCharges || []).filter((c) => c && String(c.name || '').trim() && Number(c.amount) > 0).slice(0, 10);
    if ((hasOverride || custom.length) && !opts.canCustom) throw new AppError('err.no_custom_charge');
    const rent = hasOverride ? Math.max(Number(d.rentPerBag), 0) : r.storagePerBag;
    if (rent > 0) lines.push(['storage', hasOverride && rent !== r.storagePerBag ? 'Storage rent (custom rate)' : 'Storage charges', rent, bags * rent]);
    if (r.handlingPerBag > 0) lines.push(['handling', 'Handling charges', r.handlingPerBag, bags * r.handlingPerBag]);
    if (r.loadingPerBag > 0) lines.push(['loading', 'Loading/unloading charges', r.loadingPerBag, bags * r.loadingPerBag]);
    const picked = new Set((d.optional || []).map(Number));
    (season.extraCharges || []).forEach((x, i) => {
      if (!(x.perBag > 0) || !(x.auto !== false || picked.has(i))) return;
      lines.push(['other', x.name, x.type === 'fixed' ? undefined : x.perBag, x.type === 'fixed' ? x.perBag : bags * x.perBag]);
    });
    custom.forEach((c) => lines.push(['other', String(c.name).trim().slice(0, 60), undefined, Number(c.amount), true]));
    for (const [category, name, rate, amount, isCustom] of lines) {
      await M.Charge.create([{ farmer: farmer._id, season: season._id, category, name, kind: 'charge', amount: round2(amount), bags: rate !== undefined ? bags : undefined, rate, refModel: 'Deposit', refId: dep._id, at: d.depositedAt, createdBy: user._id, note: receiptNo + (isCustom ? ` (custom charge by ${opName(user)})` : '') }], { session });
    }
    if (arrival) {
      arrival.depositedBags += bags; arrival.status = arrival.depositedBags >= arrival.bags ? 'deposited' : 'partial'; await arrival.save({ session });
    }
    await receipts.issue({ type: 'deposit', refModel: 'Deposit', refId: dep._id, number: receiptNo, farmer: farmer._id, user }, session);
    await audit.log({ user, action: 'deposit.create', entity: 'Deposit', entityId: dep._id, summary: `${receiptNo} ${bags} bags${hasOverride ? ' (rent override ' + rent + '/bag)' : ''}${custom.length ? ' (+' + custom.length + ' custom charge)' : ''}`, after: dep }, session);
    return dep;
  });
  return { doc };
}
async function voidDeposit(id, reason, user) {
  if (!reason) throw new AppError('err.reason_required');
  return runInTransaction(async (session) => {
    const dep = await M.Deposit.findById(id).session(session || null);
    if (!dep) throw new AppError('err.not_found', {}, 404);
    if (dep.status === 'void') throw new AppError('err.record_void');
    await stock.lock(dep.farmer, dep.season, session);
    const pos = await stock.position({ farmer: dep.farmer, season: dep.season, stack: dep.stack }, session);
    if (pos.bags - dep.bags < 0) throw new AppError('err.void_stock_negative');
    const before = dep.toObject();
    await stock.record({ farmer: dep.farmer, season: dep.season, chamber: dep.chamber, stack: dep.stack, type: 'REVERSE_IN', bags: -dep.bags, weight: -dep.weight, refModel: 'Deposit', refId: dep._id, receiptNo: dep.receiptNo, note: reason, createdBy: user._id }, session);
    const charges = await M.Charge.find({ refModel: 'Deposit', refId: dep._id, kind: 'charge' }).session(session || null);
    for (const c of charges) {
      await M.Charge.create([{ farmer: c.farmer, season: c.season, category: c.category, name: 'Reversal: ' + c.name, kind: 'reversal', amount: -c.amount, bags: c.bags, rate: c.rate, refModel: 'Deposit', refId: dep._id, note: reason, createdBy: user._id }], { session });
    }
    if (dep.arrival) {
      const a = await M.Arrival.findById(dep.arrival).session(session || null);
      if (a) { a.depositedBags = Math.max(a.depositedBags - dep.bags, 0); a.status = a.depositedBags === 0 ? 'received' : 'partial'; await a.save({ session }); }
    }
    Object.assign(dep, { status: 'void', voidReason: reason, voidedAt: new Date(), voidedBy: user._id }); await dep.save({ session });
    await audit.log({ user, action: 'deposit.void', entity: 'Deposit', entityId: dep._id, summary: `${dep.receiptNo}: ${reason}`, before, after: dep }, session);
    return dep;
  });
}

/* ---------------- Withdrawals ---------------- */
async function createWithdrawal(d, user, { canOverride = false } = {}) {
  const dup = await byKey(M.Withdrawal, d.submitKey); if (dup) return { doc: dup, duplicate: true };
  const bags = Number(d.bags); if (!Number.isInteger(bags) || bags < 1) throw new AppError('err.invalid_bags');
  const { farmer, season } = await loadFarmerSeason(d.farmer, d.season);
  const stackDoc = await M.Stack.findById(d.stack);
  if (!stackDoc || String(stackDoc.chamber) !== String(d.chamber)) throw new AppError('err.stack_chamber_mismatch');
  const settings = await M.Setting.get();
  const doc = await runInTransaction(async (session) => {
    await stock.lock(farmer._id, season._id, session);
    const pos = await stock.position({ farmer: farmer._id, season: season._id, stack: stackDoc._id }, session);
    if (bags > pos.bags) throw new AppError('err.insufficient_stock', { available: pos.bags });
    const bal = await accounting.balance({ farmer: farmer._id, season: season._id }, session);
    const rule = settings.dueRule || { mode: 'off', threshold: 0 };
    let override = { applied: false };
    if (rule.mode !== 'off' && bal.balance > rule.threshold) {
      if (rule.mode === 'approval') {
        if (!(canOverride && d.override)) throw new AppError('err.dues_approval_required', { amount: bal.balance });
        if (!d.overrideReason) throw new AppError('err.override_reason_required');
        override = { applied: true, reason: d.overrideReason, by: user._id };
      } else if (!d.confirmDue) throw new AppError('err.dues_confirm_required', { amount: bal.balance });
    }
    const weight = pos.bags ? round2(pos.weight / pos.bags * bags) : 0;
    const receiptNo = await numbering.docNumber('withdrawal', session);
    const gatePassNo = await numbering.docNumber('gatepass', session);
    const [w] = await M.Withdrawal.create([{ receiptNo, gatePassNo, farmer: farmer._id, season: season._id, chamber: d.chamber, stack: stackDoc._id, bags, weight,
      withdrawnAt: d.withdrawnAt, vehicleNo: d.vehicleNo, receiverName: d.receiverName, receiverMobile: d.receiverMobile, notes: d.notes, outstandingAtTime: bal.balance,
      dueOverride: override, submitKey: d.submitKey, operator: user._id, operatorName: opName(user) }], { session });
    await stock.record({ farmer: farmer._id, season: season._id, chamber: d.chamber, stack: stackDoc._id, type: 'OUT', bags: -bags, weight: -weight, refModel: 'Withdrawal', refId: w._id, receiptNo, at: d.withdrawnAt, createdBy: user._id }, session);
    await receipts.issue({ type: 'withdrawal', refModel: 'Withdrawal', refId: w._id, number: receiptNo, farmer: farmer._id, user }, session);
    await receipts.issue({ type: 'gatepass', refModel: 'Withdrawal', refId: w._id, number: gatePassNo, farmer: farmer._id, user }, session);
    await audit.log({ user, action: override.applied ? 'withdrawal.create.override' : 'withdrawal.create', entity: 'Withdrawal', entityId: w._id, summary: `${receiptNo} ${bags} bags${override.applied ? ' (dues override: ' + override.reason + ')' : ''}`, after: w }, session);
    return w;
  });
  return { doc };
}
async function voidWithdrawal(id, reason, user) {
  if (!reason) throw new AppError('err.reason_required');
  return runInTransaction(async (session) => {
    const w = await M.Withdrawal.findById(id).session(session || null);
    if (!w) throw new AppError('err.not_found', {}, 404);
    if (w.status === 'void') throw new AppError('err.record_void');
    if (w.gateVerified) throw new AppError('err.withdrawal_released');
    await stock.lock(w.farmer, w.season, session);
    const before = w.toObject();
    await stock.record({ farmer: w.farmer, season: w.season, chamber: w.chamber, stack: w.stack, type: 'REVERSE_OUT', bags: w.bags, weight: w.weight, refModel: 'Withdrawal', refId: w._id, receiptNo: w.receiptNo, note: reason, createdBy: user._id }, session);
    Object.assign(w, { status: 'void', voidReason: reason, voidedAt: new Date(), voidedBy: user._id }); await w.save({ session });
    await audit.log({ user, action: 'withdrawal.void', entity: 'Withdrawal', entityId: w._id, summary: `${w.receiptNo}: ${reason}`, before, after: w }, session);
    return w;
  });
}
async function gateVerify(id, user) {
  const w = await M.Withdrawal.findById(id);
  if (!w || w.status === 'void') throw new AppError('err.not_found', {}, 404);
  if (w.gateVerified) throw new AppError('err.already_verified');
  w.gateVerified = true; w.gateVerifiedAt = new Date(); w.gateVerifiedBy = user._id; await w.save();
  await audit.log({ user, action: 'withdrawal.gate_verify', entity: 'Withdrawal', entityId: w._id, summary: w.gatePassNo });
  return w;
}

/* ---------------- Payments & adjustments ---------------- */
async function createPayment(d, user) {
  const dup = await byKey(M.Payment, d.submitKey); if (dup) return { doc: dup, duplicate: true };
  const amount = round2(d.amount); if (!(amount > 0)) throw new AppError('err.invalid_amount');
  await loadFarmerSeason(d.farmer, d.season);
  const settings = await M.Setting.get();
  if (!settings.paymentMethods.includes(d.method)) throw new AppError('err.invalid_method');
  const doc = await runInTransaction(async (session) => {
    const receiptNo = await numbering.docNumber('payment', session);
    const [p] = await M.Payment.create([{ receiptNo, farmer: d.farmer, season: d.season, kind: d.kind === 'refund' ? 'refund' : 'payment', amount, method: d.method, reference: d.reference,
      paidAt: d.paidAt, notes: d.notes, submitKey: d.submitKey, createdBy: user._id, operatorName: opName(user) }], { session });
    await receipts.issue({ type: 'payment', refModel: 'Payment', refId: p._id, number: receiptNo, farmer: p.farmer, user }, session);
    await audit.log({ user, action: 'payment.create', entity: 'Payment', entityId: p._id, summary: `${receiptNo} ${p.kind} ${amount}`, after: p }, session);
    return p;
  });
  return { doc };
}
async function voidPayment(id, reason, user) {
  if (!reason) throw new AppError('err.reason_required');
  const p = await M.Payment.findById(id); if (!p) throw new AppError('err.not_found', {}, 404);
  if (p.status === 'void') throw new AppError('err.record_void');
  const before = p.toObject();
  Object.assign(p, { status: 'void', voidReason: reason, voidedAt: new Date(), voidedBy: user._id }); await p.save();
  await audit.log({ user, action: 'payment.void', entity: 'Payment', entityId: p._id, summary: `${p.receiptNo}: ${reason}`, before, after: p });
  return p;
}
async function createAdjustment(d, user) {
  const amount = round2(d.amount); if (!(amount > 0)) throw new AppError('err.invalid_amount');
  if (!d.note) throw new AppError('err.reason_required');
  await loadFarmerSeason(d.farmer, d.season);
  const sign = d.direction === 'discount' ? -1 : 1;
  const c = await M.Charge.create({ farmer: d.farmer, season: d.season, category: d.category || 'other', name: (sign < 0 ? 'Discount/waiver' : 'Additional charge') + (d.label ? ': ' + d.label : ''),
    kind: 'adjustment', amount: sign * amount, note: d.note, at: d.at || new Date(), createdBy: user._id });
  await audit.log({ user, action: 'ledger.adjustment', entity: 'Charge', entityId: c._id, summary: `${c.name} ${c.amount}: ${d.note}`, after: c });
  return c;
}

/* ---------------- Expenses ---------------- */
async function createExpense(d, user) {
  const dup = await byKey(M.Expense, d.submitKey); if (dup) return { doc: dup, duplicate: true };
  const doc = await runInTransaction(async (session) => {
    const expenseId = await numbering.docNumber('expense', session);
    const [e] = await M.Expense.create([{ ...d, expenseId, createdBy: user._id }], { session });
    await audit.log({ user, action: 'expense.create', entity: 'Expense', entityId: e._id, summary: `${expenseId} ${e.category} ${e.amount}`, after: e }, session);
    return e;
  });
  return { doc };
}
async function updateExpense(id, d, user) {
  const e = await M.Expense.findById(id); if (!e) throw new AppError('err.not_found', {}, 404);
  const before = e.toObject(); e.set(d); await e.save();
  await audit.log({ user, action: 'expense.update', entity: 'Expense', entityId: e._id, summary: e.expenseId, before, after: e });
  return e;
}
async function archiveExpense(id, reason, user) {
  if (!reason) throw new AppError('err.reason_required');
  const e = await M.Expense.findById(id); if (!e) throw new AppError('err.not_found', {}, 404);
  const before = e.toObject(); e.archived = true; e.archiveReason = reason; await e.save();
  await audit.log({ user, action: 'expense.archive', entity: 'Expense', entityId: e._id, summary: `${e.expenseId}: ${reason}`, before, after: e });
}

module.exports = { createFarmer, updateFarmer, findDuplicates, createArrival, updateArrival, createDeposit, voidDeposit, createWithdrawal, voidWithdrawal, gateVerify,
  createPayment, voidPayment, createAdjustment, createExpense, updateExpense, archiveExpense };
