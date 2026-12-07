const { Schema, model } = require('mongoose');
const schema = new Schema({
  receiptNo: { type: String, unique: true, required: true },
  farmer: { type: Schema.Types.ObjectId, ref: 'Farmer', required: true, index: true },
  season: { type: Schema.Types.ObjectId, ref: 'Season', required: true, index: true },
  arrivedAt: { type: Date, required: true, index: true },
  vehicleNo: { type: String, trim: true, uppercase: true, required: true },
  driverName: String, driverMobile: String, variety: String,
  bags: { type: Number, required: true, min: 1 },
  grossWeight: { type: Number, required: true, min: 0 }, tareWeight: { type: Number, default: 0, min: 0 }, netWeight: { type: Number, required: true, min: 0 },
  depositedBags: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ['received', 'partial', 'deposited', 'void'], default: 'received', index: true },
  notes: String, operator: { type: Schema.Types.ObjectId, ref: 'User' }, operatorName: String,
  submitKey: { type: String, unique: true, sparse: true }
}, { timestamps: true });
module.exports = model('Arrival', schema);
