const { Schema, model } = require('mongoose');
const schema = new Schema({
  name: { type: String, required: true, unique: true, trim: true },
  startDate: { type: Date, required: true }, endDate: { type: Date, required: true },
  status: { type: String, enum: ['draft', 'active', 'closed'], default: 'draft', index: true },
  rates: { storagePerBag: { type: Number, default: 0, min: 0 }, handlingPerBag: { type: Number, default: 0, min: 0 }, loadingPerBag: { type: Number, default: 0, min: 0 } },
  // perBag holds the RATE. type: per_bag (rate x bags) or fixed (flat per deposit). auto=false -> optional, chosen at deposit time
  extraCharges: [{ name: { type: String, trim: true, required: true }, perBag: { type: Number, min: 0, required: true }, type: { type: String, enum: ['per_bag', 'fixed'], default: 'per_bag' }, auto: { type: Boolean, default: true } }],
  notes: String
}, { timestamps: true });
module.exports = model('Season', schema);
