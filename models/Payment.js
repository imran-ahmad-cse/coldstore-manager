const { Schema, model } = require('mongoose');
const schema = new Schema({
  receiptNo: { type: String, unique: true, required: true },
  farmer: { type: Schema.Types.ObjectId, ref: 'Farmer', required: true, index: true },
  season: { type: Schema.Types.ObjectId, ref: 'Season', required: true, index: true },
  kind: { type: String, enum: ['payment', 'refund'], default: 'payment' },
  amount: { type: Number, required: true, min: 0.01 },
  method: { type: String, required: true }, reference: String,
  paidAt: { type: Date, required: true, index: true }, notes: String,
  status: { type: String, enum: ['active', 'void'], default: 'active', index: true },
  voidReason: String, voidedAt: Date, voidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' }, operatorName: String,
  submitKey: { type: String, unique: true, sparse: true }
}, { timestamps: true });
module.exports = model('Payment', schema);
