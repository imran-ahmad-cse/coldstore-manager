// Verifies that every translation key used in views/controllers/services exists in BOTH locales/en.json and locales/hi.json.
// Usage: node scripts/check-i18n.js [--list]   (--list prints all discovered keys)
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (['node_modules', 'public', 'tests', 'locales'].includes(e.name) ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]));
const files = walk(root).filter((f) => /\.(ejs|js)$/.test(f) && !f.includes('check-i18n'));
const keys = new Set();
const KEY = '[a-z][a-z0-9_]*(?:\\.[A-Za-z0-9_]+)+';
const res = [new RegExp(`\\bt\\(\\s*['"](${KEY})['"]`, 'g'), new RegExp(`flash\\(\\s*'[a-z]+'\\s*,\\s*'(${KEY})'`, 'g'), new RegExp(`AppError\\(\\s*'(${KEY})'`, 'g'),
  new RegExp(`withMessage\\('(${KEY})'\\)`, 'g'), new RegExp(`(?:label|help|placeholder|searchLabel)\\s*:\\s*'(${KEY})'`, 'g'), new RegExp(`\\['(${KEY})'\\]`, 'g'),
  new RegExp(`\\[\\s*'[^']*'\\s*,\\s*'[^']*'\\s*,\\s*'(${KEY})'`, 'g'), new RegExp(`'(?:nav|qa|doc|dash|rep|led|chg|err|auth|st|role|tx|mv|pfx|perm|f|v|common|farmers|seasons|arrivals|deposits|withdrawals|payments|accounts|expenses|stock|temp|maint|settings|backup|staff|audit|gate|verify|wd|dep|pay)\\.([A-Za-z0-9_.]+)'`, 'g')];
files.forEach((f) => { const s = fs.readFileSync(f, 'utf8'); res.forEach((r, i) => { let m; while ((m = r.exec(s))) keys.add(i === res.length - 1 ? m[0].slice(1, -1) : m[1]); }); });
// not translation keys: permission names, audit action names, key prefixes
const { PERMISSIONS: _P } = require('../config/permissions');
[..._P, 'staff.create', 'staff.update', 'staff.activate', 'staff.deactivate', 'staff.password_reset', 'staff.manage', 'settings.manage', 'settings.update', 'backup.manage', 'backup.download'].forEach((k) => keys.delete(k));
[...keys].filter((k) => /[._]$/.test(k)).forEach((k) => keys.delete(k));
// dynamic key families
['received', 'partial', 'deposited', 'void', 'active', 'void', 'draft', 'closed', 'pending', 'in_progress', 'done'].forEach((k) => keys.add('st.' + k));
['owner', 'manager', 'accountant', 'operator', 'gate_operator'].forEach((k) => keys.add('role.' + k));
['arrival', 'deposit', 'withdrawal', 'payment', 'refund'].forEach((k) => keys.add('tx.' + k));
['IN', 'OUT', 'REVERSE_IN', 'REVERSE_OUT'].forEach((k) => keys.add('mv.' + k));
['storage', 'handling', 'loading', 'other'].forEach((k) => keys.add('chg.' + k));
['farmer', 'stock', 'tx', 'fin'].forEach((k) => keys.add('rep.group_' + k));
['farmer', 'arrival', 'deposit', 'withdrawal', 'gatepass', 'payment', 'ledger', 'refund'].forEach((k) => keys.add('doc.title.' + k));
['farmerId', 'farmerReg', 'arrival', 'deposit', 'withdrawal', 'gatepass', 'payment', 'expense'].forEach((k) => keys.add('pfx.' + k));
['403', '404', '500'].forEach((k) => keys.add('err.page_' + k));
['light', 'dark'].forEach((k) => keys.add('theme.' + k));
const { PERMISSIONS } = require('../config/permissions'); PERMISSIONS.forEach((p) => keys.add('perm.' + p));
const { registry } = (() => { try { return require('../controllers/reports'); } catch (e) { return { registry: null }; } })();
['farmers', 'village-wise', 'farmer-stock', 'farmer-ledger', 'outstanding', 'stock-season', 'stock-chamber', 'stock-stack', 'arrivals-daily', 'arrivals-monthly', 'withdrawals-daily', 'withdrawals-monthly', 'farmer-transactions', 'fin-summary', 'fin-monthly', 'fin-methods', 'fin-collections', 'fin-expenses'].forEach((k) => keys.add('rep.' + k));
if (process.argv.includes('--list')) { console.log([...keys].sort().join('\n')); process.exit(0); }
const en = require('../locales/en.json'); const hi = require('../locales/hi.json');
const miss = (d) => [...keys].filter((k) => !(k in d)).sort();
const mEn = miss(en), mHi = miss(hi); const onlyEn = Object.keys(en).filter((k) => !(k in hi)); const onlyHi = Object.keys(hi).filter((k) => !(k in en));
console.log(`keys used: ${keys.size} | en: ${Object.keys(en).length} | hi: ${Object.keys(hi).length}`);
if (mEn.length) console.log('MISSING in en.json:\n  ' + mEn.join('\n  ')); if (mHi.length) console.log('MISSING in hi.json:\n  ' + mHi.join('\n  '));
if (onlyEn.length) console.log('in en but not hi:\n  ' + onlyEn.join('\n  ')); if (onlyHi.length) console.log('in hi but not en:\n  ' + onlyHi.join('\n  '));
if (mEn.length || mHi.length || onlyEn.length || onlyHi.length) process.exit(1);
console.log('i18n OK: all keys present in English and Hindi');
