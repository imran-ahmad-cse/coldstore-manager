const { Schema, model } = require('mongoose');
// Append-only ledger of amounts owed. amount is signed: + charge, - discount/reversal.
const schema = new Schema({
  farmer: { type: Schema.Types.ObjectId, ref: 'Farmer', required: true, index: true },
  season: { type: Schema.Types.ObjectId, ref: 'Season', required: true, index: true },
  category: { type: String, enum: ['storage', 'handling', 'loading', 'other'], required: true },
  name: { type: String, required: true },
  kind: { type: String, enum: ['charge', 'adjustment', 'reversal'], default: 'charge' },
  amount: { type: Number, required: true },
  bags: Number, rate: Number,
  refModel: String, refId: Schema.Types.ObjectId, note: String,
  at: { type: Date, default: Date.now, index: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });
module.exports = model('Charge', schema);
