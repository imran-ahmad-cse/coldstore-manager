const express = require('express');
const { can } = require('../middleware/auth');
const upload = require('../middleware/upload');
const C = {
  auth: require('../controllers/auth'), dash: require('../controllers/dashboard'), farmers: require('../controllers/farmers'), seasons: require('../controllers/seasons'),
  arrivals: require('../controllers/arrivals'), deposits: require('../controllers/deposits'), wd: require('../controllers/withdrawals'), pay: require('../controllers/payments'),
  exp: require('../controllers/expenses'), stock: require('../controllers/stock'), mon: require('../controllers/monitoring'), rep: require('../controllers/reports'),
  staff: require('../controllers/staff'), set: require('../controllers/settings'), backup: require('../controllers/backup'), docs: require('../controllers/documents')
};
const r = express.Router();
// NOTE: multipart forms send the CSRF token in the query string (?_csrf=...) because the body is parsed after CSRF validation.

r.get('/', can('dashboard.view'), C.dash.index);
r.get('/account/password', C.auth.passwordForm); r.post('/account/password', C.auth.passwordSave);

// farmers
r.get('/farmers', can('farmers.read'), C.farmers.list);
r.get('/farmers/new', can('farmers.write'), C.farmers.newForm);
r.post('/farmers/new', can('farmers.write'), upload.single(upload.photo, 'photo'), C.farmers.create);
r.get('/farmers/:id', can('farmers.read'), C.farmers.show);
r.get('/farmers/:id/edit', can('farmers.write'), C.farmers.editForm);
r.post('/farmers/:id/edit', can('farmers.write'), upload.single(upload.photo, 'photo'), C.farmers.update);
r.post('/farmers/:id/toggle', can('farmers.write'), C.farmers.toggle);
r.get('/api/farmers/search', can('farmers.read', 'arrivals.write', 'deposits.write', 'withdrawals.write', 'payments.write', 'accounts.read'), C.farmers.apiSearch);
r.get('/api/farmers/:id/position', can('farmers.read', 'arrivals.write', 'deposits.write', 'withdrawals.write', 'payments.write', 'accounts.read'), C.farmers.apiPosition);

// seasons
r.get('/seasons', can('seasons.manage', 'reports.read'), C.seasons.list);
r.get('/seasons/new', can('seasons.manage'), C.seasons.newForm); r.post('/seasons/new', can('seasons.manage'), C.seasons.create);
r.get('/seasons/:id', can('seasons.manage', 'reports.read'), C.seasons.show);
r.get('/seasons/:id/edit', can('seasons.manage'), C.seasons.editForm); r.post('/seasons/:id/edit', can('seasons.manage'), C.seasons.update);
r.post('/seasons/:id/status/:status', can('seasons.manage'), C.seasons.setStatus);

// arrivals
r.get('/arrivals', can('arrivals.read'), C.arrivals.list);
r.get('/arrivals/new', can('arrivals.write'), C.arrivals.newForm); r.post('/arrivals/new', can('arrivals.write'), C.arrivals.create);
r.get('/arrivals/:id', can('arrivals.read'), C.arrivals.show);
r.get('/arrivals/:id/edit', can('arrivals.write'), C.arrivals.editForm); r.post('/arrivals/:id/edit', can('arrivals.write'), C.arrivals.update);

// deposits
r.get('/deposits', can('deposits.read'), C.deposits.list);
r.get('/deposits/new', can('deposits.write'), C.deposits.newForm); r.post('/deposits/new', can('deposits.write'), C.deposits.create);
r.get('/deposits/:id', can('deposits.read'), C.deposits.show);
r.post('/deposits/:id/void', can('deposits.void'), C.deposits.void);

// withdrawals & gate
r.get('/withdrawals', can('withdrawals.read'), C.wd.list);
r.get('/withdrawals/new', can('withdrawals.write'), C.wd.newForm); r.post('/withdrawals/new', can('withdrawals.write'), C.wd.create);
r.get('/withdrawals/:id', can('withdrawals.read'), C.wd.show);
r.post('/withdrawals/:id/void', can('withdrawals.void'), C.wd.void);
r.post('/withdrawals/:id/verify', can('gate.verify'), C.wd.verify);
r.get('/gate', can('gate.verify'), C.wd.gate);

// stock
r.get('/stock', can('stock.read'), C.stock.index);
r.get('/stock/movements', can('stock.read'), C.stock.movements);
r.get('/stock/chambers/new', can('stock.manage'), C.stock.chamberForm); r.post('/stock/chambers/new', can('stock.manage'), C.stock.chamberSave);
r.get('/stock/chambers/:id/add-stacks', can('stock.manage'), C.stock.stacksBulkForm); r.post('/stock/chambers/:id/add-stacks', can('stock.manage'), C.stock.stacksBulk);
r.get('/stock/chambers/:id/edit', can('stock.manage'), C.stock.chamberForm); r.post('/stock/chambers/:id/edit', can('stock.manage'), C.stock.chamberSave);
r.get('/stock/stacks/new', can('stock.manage'), C.stock.stackForm); r.post('/stock/stacks/new', can('stock.manage'), C.stock.stackSave);
r.get('/stock/stacks/:id', can('stock.read'), C.stock.stackDetail);
r.get('/stock/stacks/:id/edit', can('stock.manage'), C.stock.stackForm); r.post('/stock/stacks/:id/edit', can('stock.manage'), C.stock.stackSave);
r.post('/stock/:kind/:id/toggle', can('stock.manage'), C.stock.toggle);

// payments & accounts
r.get('/payments', can('payments.read'), C.pay.list);
r.get('/payments/new', can('payments.write'), C.pay.newForm); r.post('/payments/new', can('payments.write'), C.pay.create);
r.get('/payments/:id', can('payments.read'), C.pay.show);
r.post('/payments/:id/void', can('payments.void'), C.pay.void);
r.get('/accounts', can('accounts.read'), C.pay.accounts);
r.get('/accounts/adjust', can('payments.write'), C.pay.adjustForm); r.post('/accounts/adjust', can('payments.write'), C.pay.adjust);
r.get('/accounts/ledger/:farmerId', can('accounts.read', 'payments.read'), C.pay.ledger);

// expenses
r.get('/expenses', can('expenses.read'), C.exp.list);
r.get('/expenses/new', can('expenses.write'), C.exp.newForm); r.post('/expenses/new', can('expenses.write'), upload.single(upload.attachment, 'attachment'), C.exp.create);
r.get('/expenses/:id/edit', can('expenses.write'), C.exp.editForm); r.post('/expenses/:id/edit', can('expenses.write'), upload.single(upload.attachment, 'attachment'), C.exp.update);
r.post('/expenses/:id/archive', can('expenses.write'), C.exp.archive);

// temperature & maintenance
r.get('/temperature', can('temperature.read'), C.mon.temps);
r.get('/temperature/new', can('temperature.write'), C.mon.tempForm); r.post('/temperature/new', can('temperature.write'), C.mon.tempSave);
r.get('/maintenance', can('temperature.read', 'maintenance.manage'), C.mon.maintList);
r.get('/maintenance/new', can('maintenance.manage'), C.mon.maintForm); r.post('/maintenance/new', can('maintenance.manage'), C.mon.maintSave);
r.get('/maintenance/:id/edit', can('maintenance.manage'), C.mon.maintForm); r.post('/maintenance/:id/edit', can('maintenance.manage'), C.mon.maintSave);

// reports & documents
r.get('/reports', can('reports.read', 'finance.read', 'accounts.read', 'stock.read'), C.rep.index);
r.get('/reports/:key', can('reports.read', 'finance.read', 'accounts.read', 'stock.read'), C.rep.view);
r.get('/documents/:type/:id', C.docs.pdf);

// staff, audit, settings, backup (owner-level)
r.get('/staff', can('staff.manage'), C.staff.list);
r.get('/staff/new', can('staff.manage'), C.staff.newForm); r.post('/staff/new', can('staff.manage'), C.staff.create);
r.get('/staff/activity', can('staff.manage'), C.staff.activity);
r.get('/staff/:id', can('staff.manage'), C.staff.editForm); r.post('/staff/:id', can('staff.manage'), C.staff.update);
r.post('/staff/:id/toggle', can('staff.manage'), C.staff.toggle); r.post('/staff/:id/reset-password', can('staff.manage'), C.staff.resetPassword);
r.get('/audit', can('audit.read'), C.staff.audit);
r.get('/settings', can('settings.manage'), C.set.form); r.post('/settings', can('settings.manage'), upload.single(upload.logo, 'logo'), C.set.save);
r.get('/backup', can('backup.manage'), C.backup.index); r.post('/backup/create', can('backup.manage'), C.backup.create);
r.get('/backup/download/:name', can('backup.manage'), C.backup.download);
r.post('/backup/restore', can('backup.manage'), C.backup.restoreUpload, C.backup.restore);
module.exports = r;
