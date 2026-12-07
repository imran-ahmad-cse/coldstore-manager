const { Counter, Setting } = require('../models');
async function next(key, session) {
  const c = await Counter.findOneAndUpdate({ key }, { $inc: { seq: 1 } }, { new: true, upsert: true, session });
  return c.seq;
}
async function docNumber(kind, session) {
  const s = await Setting.get();
  const prefix = (s.prefixes && s.prefixes[kind]) || kind.toUpperCase();
  const seq = await next('doc:' + kind, session);
  return `${prefix}-${String(seq).padStart(6, '0')}`;
}
async function farmerId(session) {
  const s = await Setting.get();
  const seq = await next('farmerId', session);
  return `${(s.prefixes && s.prefixes.farmerId) || 'F'}-${String(seq).padStart(5, '0')}`;
}
module.exports = { next, docNumber, farmerId };
