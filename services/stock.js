const mongoose = require('mongoose');
const { StockTransaction, Chamber, Stack, Counter } = require('../models');
const oid = (v) => new mongoose.Types.ObjectId(String(v));

async function position({ farmer, season, stack, chamber }, session) {
  const match = {};
  if (farmer) match.farmer = oid(farmer); if (season) match.season = oid(season);
  if (stack) match.stack = oid(stack); if (chamber) match.chamber = oid(chamber);
  const r = await StockTransaction.aggregate([{ $match: match }, { $group: { _id: null, bags: { $sum: '$bags' }, weight: { $sum: '$weight' } } }]).session(session || null);
  return r[0] ? { bags: r[0].bags, weight: Math.round(r[0].weight * 100) / 100 } : { bags: 0, weight: 0 };
}
// Where a farmer's stock currently sits (stack-wise), only positive balances.
async function farmerStacks(farmer, season, session) {
  const rows = await StockTransaction.aggregate([
    { $match: { farmer: oid(farmer), season: oid(season) } },
    { $group: { _id: { chamber: '$chamber', stack: '$stack' }, bags: { $sum: '$bags' }, weight: { $sum: '$weight' } } },
    { $match: { bags: { $gt: 0 } } }
  ]).session(session || null);
  const chambers = await Chamber.find({ _id: { $in: rows.map((r) => r._id.chamber) } }).lean();
  const stacks = await Stack.find({ _id: { $in: rows.map((r) => r._id.stack) } }).lean();
  const cm = new Map(chambers.map((c) => [String(c._id), c])); const sm = new Map(stacks.map((s) => [String(s._id), s]));
  return rows.map((r) => ({ chamber: cm.get(String(r._id.chamber)), stack: sm.get(String(r._id.stack)), bags: r.bags, weight: Math.round(r.weight * 100) / 100 }))
    .sort((a, b) => (a.chamber.name + a.stack.name).localeCompare(b.chamber.name + b.stack.name));
}
// Physical occupancy per chamber and per stack (all seasons: potatoes physically in store).
async function occupancy() {
  const [byStack, byChamber] = await Promise.all([
    StockTransaction.aggregate([{ $group: { _id: '$stack', bags: { $sum: '$bags' } } }]),
    StockTransaction.aggregate([{ $group: { _id: '$chamber', bags: { $sum: '$bags' } } }])
  ]);
  return { stack: new Map(byStack.map((r) => [String(r._id), r.bags])), chamber: new Map(byChamber.map((r) => [String(r._id), r.bags])) };
}
// Forces concurrent transactions touching the same farmer+season to conflict, so stock checks cannot race.
async function lock(farmer, season, session) {
  await Counter.findOneAndUpdate({ key: `stocklock:${farmer}:${season}` }, { $inc: { seq: 1 } }, { upsert: true, session });
}
async function record(t, session) {
  await StockTransaction.create([t], { session });
}
async function facilityTotals() {
  const { Setting } = require('../models');
  const [chambers, s, occ] = await Promise.all([Chamber.find({ active: true }).lean(), Setting.get(), occupancy()]);
  const sum = chambers.reduce((a, c) => a + c.capacityBags, 0);
  const capacity = s.totalCapacityBags > 0 ? s.totalCapacityBags : sum;
  const stored = [...occ.chamber.values()].reduce((a, b) => a + b, 0);
  return { capacity, stored, remaining: capacity - stored };
}
module.exports = { position, farmerStacks, occupancy, lock, record, facilityTotals, oid };
