const { Schema, model } = require('mongoose');
module.exports = model('TemperatureLog', new Schema({
  chamber: { type: Schema.Types.ObjectId, ref: 'Chamber', required: true, index: true },
  temperature: { type: Number, required: true, min: -30, max: 60 },
  recordedAt: { type: Date, required: true, index: true }, abnormal: { type: Boolean, default: false },
  notes: String, recordedBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true }));
