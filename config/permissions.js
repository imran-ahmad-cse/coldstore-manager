// Every permission is a string "module.action". Roles get defaults; the owner can grant/revoke per user.
const PERMISSIONS = [
  'dashboard.view', 'farmers.read', 'farmers.write', 'seasons.manage',
  'arrivals.read', 'arrivals.write', 'deposits.read', 'deposits.write', 'deposits.void',
  'withdrawals.read', 'withdrawals.write', 'withdrawals.override', 'withdrawals.void', 'gate.verify',
  'stock.read', 'stock.manage', 'charges.custom',
  'payments.read', 'payments.write', 'payments.void', 'accounts.read',
  'expenses.read', 'expenses.write',
  'temperature.read', 'temperature.write', 'maintenance.manage',
  'reports.read', 'finance.read', 'audit.read',
  'staff.manage', 'settings.manage', 'backup.manage'
];
const ROLES = ['owner', 'manager', 'accountant', 'operator', 'gate_operator'];
const ROLE_DEFAULTS = {
  owner: PERMISSIONS.slice(),
  manager: ['dashboard.view', 'farmers.read', 'farmers.write', 'arrivals.read', 'arrivals.write', 'deposits.read', 'deposits.write', 'deposits.void',
    'withdrawals.read', 'withdrawals.write', 'withdrawals.override', 'withdrawals.void', 'gate.verify', 'stock.read', 'stock.manage', 'charges.custom',
    'payments.read', 'accounts.read', 'temperature.read', 'temperature.write', 'maintenance.manage', 'reports.read', 'expenses.read', 'audit.read'],
  accountant: ['dashboard.view', 'farmers.read', 'payments.read', 'payments.write', 'payments.void', 'accounts.read',
    'expenses.read', 'expenses.write', 'reports.read', 'finance.read', 'stock.read'],
  operator: ['dashboard.view', 'farmers.read', 'farmers.write', 'arrivals.read', 'arrivals.write', 'deposits.read', 'deposits.write',
    'withdrawals.read', 'withdrawals.write', 'stock.read', 'payments.read', 'payments.write', 'temperature.read', 'temperature.write'],
  gate_operator: ['dashboard.view', 'farmers.read', 'withdrawals.read', 'gate.verify', 'stock.read']
};
function effectivePermissions(user) {
  if (!user) return new Set();
  const set = new Set(ROLE_DEFAULTS[user.role] || []);
  (user.extraPermissions || []).forEach((p) => set.add(p));
  (user.revokedPermissions || []).forEach((p) => set.delete(p));
  if (user.role === 'owner') PERMISSIONS.forEach((p) => set.add(p)); // owner can never be locked out
  return set;
}
module.exports = { PERMISSIONS, ROLES, ROLE_DEFAULTS, effectivePermissions };
