const { Schema, model } = require('mongoose');
const schema = new Schema({
  key: { type: String, default: 'main', unique: true },
  name: { type: String, default: 'Smart ColdStore' }, nameHi: { type: String, default: '' },
  address: { type: String, default: '' }, addressHi: { type: String, default: '' },
  phone: { type: String, default: '' }, email: { type: String, default: '' }, gstin: { type: String, default: '' },
  logo: { type: String, default: '' },
  totalCapacityBags: { type: Number, default: 0, min: 0 },
  defaultLanguage: { type: String, enum: ['en', 'hi'], default: 'en' },
  prefixes: {
    farmerReg: { type: String, default: 'REG' }, arrival: { type: String, default: 'ARR' }, deposit: { type: String, default: 'DEP' },
    withdrawal: { type: String, default: 'WDL' }, gatepass: { type: String, default: 'GP' }, payment: { type: String, default: 'PAY' },
    expense: { type: String, default: 'EXP' }, farmerId: { type: String, default: 'F' }
  },
  receiptFormat: { type: String, enum: ['A5', 'thermal'], default: 'A5' },
  receiptFooter: { type: String, default: 'Thank you.' },
  paymentMethods: { type: [String], default: ['Cash', 'UPI', 'Bank transfer', 'Cheque'] },
  expenseCategories: { type: [String], default: ['Electricity', 'Labour', 'Maintenance', 'Transportation', 'Repairs', 'Office expenses', 'Other expenses'] },
  varieties: { type: [String], default: ['Kufri Jyoti', 'Kufri Badshah', 'Kufri Pukhraj', 'Kufri Bahar', 'Lady Rosetta', 'Other'] },
  tempMin: { type: Number, default: 2 }, tempMax: { type: Number, default: 4 },
  dueRule: { mode: { type: String, enum: ['off', 'warn', 'approval'], default: 'approval' }, threshold: { type: Number, default: 0, min: 0 } },
  backupKeep: { type: Number, default: 10, min: 1 }
}, { timestamps: true });
schema.statics.get = async function () {
  let s = await this.findOne({ key: 'main' });
  if (!s) { try { s = await this.create({ key: 'main' }); } catch (e) { s = await this.findOne({ key: 'main' }); } }
  return s;
};
module.exports = model('Setting', schema);
