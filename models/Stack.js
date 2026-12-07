const { Schema, model } = require('mongoose');
const schema = new Schema({
  chamber: { type: Schema.Types.ObjectId, ref: 'Chamber', required: true, index: true },
  name: { type: String, required: true, trim: true },
  row: { type: String, trim: true, uppercase: true }, // layout row label (A, B, C ...), derived from the name when empty
  capacityBags: { type: Number, required: true, min: 0 },
  active: { type: Boolean, default: true }
}, { timestamps: true });
schema.index({ chamber: 1, name: 1 }, { unique: true });
module.exports = model('Stack', schema);
