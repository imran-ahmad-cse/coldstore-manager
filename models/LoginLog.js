const { Schema, model } = require('mongoose');
module.exports = model('LoginLog', new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User' }, username: String, success: Boolean, event: { type: String, default: 'login' },
  ip: String, userAgent: String, at: { type: Date, default: Date.now, index: true }
}));
