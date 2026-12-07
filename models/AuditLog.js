const { Schema, model } = require('mongoose');
module.exports = model('AuditLog', new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User' }, userName: String,
  action: { type: String, required: true, index: true }, entity: { type: String, index: true }, entityId: Schema.Types.ObjectId,
  summary: String, before: Schema.Types.Mixed, after: Schema.Types.Mixed, ip: String,
  at: { type: Date, default: Date.now, index: true }
}));
