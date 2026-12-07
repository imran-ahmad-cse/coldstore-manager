const { Schema, model } = require('mongoose');
// Registry of issued documents; verifyToken is what the QR code points to (no personal data inside).
module.exports = model('Receipt', new Schema({
  number: { type: String, required: true, index: true },
  type: { type: String, enum: ['farmer', 'arrival', 'deposit', 'withdrawal', 'gatepass', 'payment', 'ledger'], required: true },
  refModel: String, refId: { type: Schema.Types.ObjectId, index: true },
  farmer: { type: Schema.Types.ObjectId, ref: 'Farmer' },
  verifyToken: { type: String, unique: true, required: true },
  issuedAt: { type: Date, default: Date.now }, issuedBy: { type: Schema.Types.ObjectId, ref: 'User' }
}));
