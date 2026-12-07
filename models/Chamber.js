const { Schema, model } = require('mongoose');
module.exports = model('Chamber', new Schema({
  name: { type: String, required: true, unique: true, trim: true },
  capacityBags: { type: Number, required: true, min: 0 },
  minTemp: Number, maxTemp: Number, notes: String, active: { type: Boolean, default: true }
}, { timestamps: true }));
