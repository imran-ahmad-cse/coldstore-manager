const { Schema, model } = require('mongoose');
module.exports = model('Counter', new Schema({ key: { type: String, unique: true, required: true }, seq: { type: Number, default: 0 } }));
