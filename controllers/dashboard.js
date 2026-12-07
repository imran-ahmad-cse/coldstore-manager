const mongoose = require('mongoose');
const M = require('../models');
const stock = require('../services/stock');
const accounting = require('../services/accounting');
const { asyncHandler, round2 } = require('../utils/helpers');
const { startOfToday, endOfToday, TZ } = require('../utils/dates');
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const month = (f) => ({ $dateToString: { format: '%Y-%m', date: f, timezone: TZ } });

exports.pickSeason = async function pickSeason(id) {
  const seasons = await M.Season.find().sort({ startDate: -1 }).lean();
  const season = (id && seasons.find((s) => String(s._id) === String(id))) || seasons.find((s) => s.status === 'active') || seasons[0] || null;
  return { seasons, season };
};
exports.index = asyncHandler(async (req, res) => {
  const { seasons, season } = await exports.pickSeason(req.query.season);
  const sid = season && season._id;
  const sMatch = sid ? { season: sid } : { season: null };
  const today = { $gte: startOfToday(), $lte: endOfToday() };
  const [farmersTotal, farmersActive, byType, fac, tArr, tWd, tPay, collected, farmerBal, chambers, occ, arrM, wdM, chM, payM] = await Promise.all([
    M.Farmer.countDocuments(), M.Farmer.countDocuments({ active: true }),
    M.StockTransaction.aggregate([{ $match: sMatch }, { $group: { _id: '$type', bags: { $sum: '$bags' } } }]),
    stock.facilityTotals(),
    M.Arrival.aggregate([{ $match: { ...sMatch, status: { $ne: 'void' }, arrivedAt: today } }, { $group: { _id: null, n: { $sum: 1 }, bags: { $sum: '$bags' } } }]),
    M.Withdrawal.aggregate([{ $match: { ...sMatch, status: 'active', withdrawnAt: today } }, { $group: { _id: null, n: { $sum: 1 }, bags: { $sum: '$bags' } } }]),
    M.Payment.aggregate([{ $match: { ...sMatch, status: 'active', kind: 'payment', paidAt: today } }, { $group: { _id: null, n: { $sum: 1 }, amt: { $sum: '$amount' } } }]),
    M.Payment.aggregate([{ $match: { ...sMatch, status: 'active', kind: 'payment' } }, { $group: { _id: null, amt: { $sum: '$amount' } } }]),
    sid ? accounting.byFarmer(sid) : [],
    M.Chamber.find({ active: true }).sort({ name: 1 }).lean(), stock.occupancy(),
    M.Arrival.aggregate([{ $match: { ...sMatch, status: { $ne: 'void' } } }, { $group: { _id: month('$arrivedAt'), bags: { $sum: '$bags' } } }]),
    M.Withdrawal.aggregate([{ $match: { ...sMatch, status: 'active' } }, { $group: { _id: month('$withdrawnAt'), bags: { $sum: '$bags' } } }]),
    M.Charge.aggregate([{ $match: sMatch }, { $group: { _id: month('$at'), amt: { $sum: '$amount' } } }]),
    M.Payment.aggregate([{ $match: { ...sMatch, status: 'active', kind: 'payment' } }, { $group: { _id: month('$paidAt'), amt: { $sum: '$amount' } } }])
  ]);
  const sum = (t) => (byType.find((x) => x._id === t) || { bags: 0 }).bags;
  const deposited = sum('IN') + sum('REVERSE_IN'); const withdrawn = -(sum('OUT') + sum('REVERSE_OUT'));
  const outstanding = round2(farmerBal.filter((f) => f.balance > 0).reduce((a, f) => a + f.balance, 0));
  const months = [...new Set([...arrM, ...wdM, ...chM, ...payM].map((x) => x._id))].sort();
  const pick = (arr, k) => months.map((m) => { const r = arr.find((x) => x._id === m); return r ? round2(r[k]) : 0; });
  const charts = {
    months, arrivals: pick(arrM, 'bags'), withdrawals: pick(wdM, 'bags'), revenue: pick(chM, 'amt'), collections: pick(payM, 'amt'),
    chambers: chambers.map((c) => ({ name: c.name, used: occ.chamber.get(String(c._id)) || 0, capacity: c.capacityBags })),
    outstanding: farmerBal.filter((f) => f.balance > 0).sort((a, b) => b.balance - a.balance).slice(0, 10).map((f) => ({ name: f.farmerDoc.name, amount: f.balance }))
  };
  res.render('dashboard/index', { title: req.t('nav.dashboard'), seasons, season, charts,
    stats: { farmersTotal, farmersActive, deposited, withdrawn, available: fac.stored, seasonAvailable: deposited - withdrawn, capacity: fac.capacity, remaining: fac.remaining, outstanding,
      collected: collected[0] ? round2(collected[0].amt) : 0, todayArrivals: tArr[0] || { n: 0, bags: 0 }, todayWithdrawals: tWd[0] || { n: 0, bags: 0 }, todayPayments: tPay[0] || { n: 0, amt: 0 } } });
});
