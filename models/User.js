const { Schema, model } = require('mongoose');
const bcrypt = require('bcrypt');
const { ROLES } = require('../config/permissions');
const schema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  username: { type: String, required: true, unique: true, lowercase: true, trim: true, minlength: 3, maxlength: 40 },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ROLES, required: true, default: 'operator' },
  mobile: { type: String, trim: true },
  extraPermissions: [String],
  revokedPermissions: [String],
  active: { type: Boolean, default: true },
  mustChangePassword: { type: Boolean, default: false },
  language: { type: String, enum: ['en', 'hi'], default: 'en' },
  theme: { type: String, enum: ['light', 'dark'], default: 'light' },
  lastLoginAt: Date,
  passwordChangedAt: Date
}, { timestamps: true });
schema.statics.hash = (plain) => bcrypt.hash(plain, 12);
schema.methods.verifyPassword = function (plain) { return bcrypt.compare(plain, this.passwordHash); };
module.exports = model('User', schema);
