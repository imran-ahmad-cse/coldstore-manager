const names = ['Counter', 'User', 'LoginLog', 'Setting', 'Farmer', 'Season', 'Chamber', 'Stack', 'Arrival', 'Deposit', 'Withdrawal',
  'StockTransaction', 'Charge', 'Payment', 'Expense', 'TemperatureLog', 'Maintenance', 'Receipt', 'AuditLog'];
const models = {};
names.forEach((n) => { models[n] = require('./' + n); });
module.exports = models;
