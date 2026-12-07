const { AuditLog } = require('../models');
const plain = (d) => (d && d.toObject ? d.toObject() : d);
async function log({ user, action, entity, entityId, summary, before, after, ip }, session) {
  await AuditLog.create([{ user: user && user._id, userName: user && (user.name || user.username), action, entity, entityId, summary,
    before: plain(before), after: plain(after), ip }], { session });
}
module.exports = { log };
