const { Schema, model } = require('mongoose');
// Append-only ledger of stock movements. "bags" is signed: + in, - out. Never edited or deleted.
const schema = new Schema({
  farmer: { type: Schema.Types.ObjectId, ref: 'Farmer', required: true },
  season: { type: Schema.Types.ObjectId, ref: 'Season', required: true },
  chamber: { type: Schema.Types.ObjectId, ref: 'Chamber', required: true },
  stack: { type: Schema.Types.ObjectId, ref: 'Stack', required: true },
  type: { type: String, enum: ['IN', 'OUT', 'REVERSE_IN', 'REVERSE_OUT'], required: true },
  bags: { type: Number, required: true }, weight: { type: Number, default: 0 },
  refModel: { type: String, enum: ['Deposit', 'Withdrawal'], required: true }, refId: { type: Schema.Types.ObjectId, required: true },
  receiptNo: String, at: { type: Date, default: Date.now, index: true }, note: String,
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });
schema.index({ farmer: 1, season: 1, stack: 1 }); schema.index({ season: 1, chamber: 1 });
module.exports = model('StockTransaction', schema);
