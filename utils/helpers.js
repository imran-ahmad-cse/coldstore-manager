const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const num = (v) => { if (v === '' || v === null || v === undefined) return NaN; return Number(String(v).replace(/,/g, '')); };
const money = (n) => 'Rs. ' + round2(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rupee = (n) => '\u20B9' + round2(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = (n) => Number(n || 0).toLocaleString('en-IN');
const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const isId = (v) => /^[a-f\d]{24}$/i.test(String(v || ''));
const str = (v) => (typeof v === 'string' ? v.trim() : '');
const maskName = (n) => { const s = String(n || '').trim(); if (!s) return ''; return s.split(/\s+/).map((w) => w[0] + '*'.repeat(Math.max(w.length - 1, 0))).join(' '); };

function csvCell(v) {
  if (v === null || v === undefined) return '';
  let s = v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralise spreadsheet formula injection
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function toCsv(columns, rows) {
  const head = columns.map((c) => csvCell(c.label)).join(',');
  const body = rows.map((r) => columns.map((c) => csvCell(r[c.key])).join(',')).join('\r\n');
  return '\uFEFF' + head + '\r\n' + body + '\r\n'; // BOM so Excel reads Hindi (UTF-8) correctly
}
module.exports = { round2, num, money, rupee, int, esc, escapeRegex, asyncHandler, isId, str, maskName, csvCell, toCsv };
