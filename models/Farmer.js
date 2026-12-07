const { Schema, model } = require('mongoose');
const schema = new Schema({
  farmerId: { type: String, unique: true, required: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  fatherName: { type: String, trim: true, maxlength: 100 },
  mobile: { type: String, required: true, trim: true, match: /^[0-9]{10}$/ },
  altMobile: { type: String, trim: true, match: /^([0-9]{10})?$/ },
  village: { type: String, required: true, trim: true, maxlength: 80 },
  postOffice: { type: String, trim: true }, tehsil: { type: String, trim: true }, district: { type: String, trim: true },
  address: { type: String, trim: true, maxlength: 400 },
  photo: { type: String }, notes: { type: String, trim: true, maxlength: 1000 },
  registrationReceipt: String,
  registeredAt: { type: Date, default: Date.now },
  active: { type: Boolean, default: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });
schema.index({ name: 1 }); schema.index({ mobile: 1 }); schema.index({ village: 1 });
module.exports = model('Farmer', schema);
