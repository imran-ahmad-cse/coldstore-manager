const { Schema, model } = require('mongoose');
module.exports = model('Maintenance', new Schema({
  category: { type: String, required: true }, chamber: { type: Schema.Types.ObjectId, ref: 'Chamber' }, equipment: String,
  description: { type: String, required: true }, date: { type: Date, required: true, index: true }, cost: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ['pending', 'in_progress', 'done'], default: 'pending' },
  assignedTo: { type: Schema.Types.ObjectId, ref: 'User' }, createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true }));
