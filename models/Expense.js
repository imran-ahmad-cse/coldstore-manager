const { Schema, model } = require('mongoose');
const schema = new Schema({
  expenseId: { type: String, unique: true, required: true },
  category: { type: String, required: true }, amount: { type: Number, required: true, min: 0.01 },
  date: { type: Date, required: true, index: true }, method: { type: String, required: true },
  description: { type: String, required: true, trim: true }, vendor: String, attachment: String,
  archived: { type: Boolean, default: false, index: true }, archiveReason: String,
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' }, submitKey: { type: String, unique: true, sparse: true }
}, { timestamps: true });
module.exports = model('Expense', schema);
