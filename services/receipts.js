const crypto = require('crypto');
const { Receipt } = require('../models');
async function issue({ type, refModel, refId, number, farmer, user }, session) {
  const [r] = await Receipt.create([{ number, type, refModel, refId, farmer, issuedBy: user && user._id, verifyToken: crypto.randomBytes(16).toString('hex') }], { session });
  return r;
}
async function findFor(type, refId) { return Receipt.findOne({ type, refId }); }
module.exports = { issue, findFor };
