const { Schema, model } = require('mongoose');
const schema = new Schema({
  receiptNo: { type: String, unique: true, required: true },
  gatePassNo: { type: String, unique: true, required: true },
  farmer: { type: Schema.Types.ObjectId, ref: 'Farmer', required: true, index: true },
  season: { type: Schema.Types.ObjectId, ref: 'Season', required: true, index: true },
  chamber: { type: Schema.Types.ObjectId, ref: 'Chamber', required: true },
  stack: { type: Schema.Types.ObjectId, ref: 'Stack', required: true },
  bags: { type: Number, required: true, min: 1 }, weight: { type: Number, default: 0, min: 0 },
  withdrawnAt: { type: Date, required: true, index: true },
  vehicleNo: { type: String, trim: true, uppercase: true },
  receiverName: { type: String, required: true, trim: true }, receiverMobile: String,
  outstandingAtTime: { type: Number, default: 0 },
  dueOverride: { applied: { type: Boolean, default: false }, reason: String, by: { type: Schema.Types.ObjectId, ref: 'User' } },
  gateVerified: { type: Boolean, default: false }, gateVerifiedAt: Date, gateVerifiedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  status: { type: String, enum: ['active', 'void'], default: 'active', index: true },
  voidReason: String, voidedAt: Date, voidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  notes: String, operator: { type: Schema.Types.ObjectId, ref: 'User' }, operatorName: String,
  submitKey: { type: String, unique: true, sparse: true }
}, { timestamps: true });
module.exports = model('Withdrawal', schema);
