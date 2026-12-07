// Pure-logic tests: no database needed.
const dates = require('../utils/dates');
const h = require('../utils/helpers');
const { makeT, dict } = require('../utils/i18n');
const { effectivePermissions, ROLE_DEFAULTS, PERMISSIONS } = require('../config/permissions');
const { makeField } = require('../utils/forms');
const pdf = require('../services/pdf');

describe('dates (IST)', () => {
  test('parse + format round trip', () => {
    const d = dates.parseDateTime('2026-03-10T10:30');
    expect(d.toISOString()).toBe('2026-03-10T05:00:00.000Z');
    expect(dates.toInputDateTime(d)).toBe('2026-03-10T10:30');
    expect(dates.fmtDate(d)).toBe('10/03/2026');
  });
  test('end of day boundary', () => { expect(dates.parseDate('2026-03-10', { end: true }).toISOString()).toBe('2026-03-10T18:29:59.999Z'); });
  test('invalid input -> null', () => { expect(dates.parseDate('10-03-2026')).toBeNull(); expect(dates.parseDateTime('x')).toBeNull(); });
});
describe('helpers', () => {
  test('round2 avoids float drift', () => { expect(h.round2(0.1 + 0.2)).toBe(0.3); expect(h.round2(1.005 * 100)).toBe(100.5); });
  test('csv neutralises formula injection and quotes', () => {
    const csv = h.toCsv([{ key: 'a', label: 'A' }], [{ a: '=1+1' }, { a: 'x,"y"' }]);
    expect(csv).toContain("'=1+1"); expect(csv).toContain('"x,""y"""');
  });
  test('esc escapes html', () => { expect(h.esc('<a href="x">&')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;'); });
  test('maskName', () => { expect(h.maskName('Ramesh Kumar')).toBe('R***** K****'); });
});
describe('i18n', () => {
  test('English and Hindi have identical key sets', () => { expect(Object.keys(dict.hi).sort()).toEqual(Object.keys(dict.en).sort()); });
  test('switching language changes text; params interpolate', () => {
    expect(makeT('en')('nav.dashboard')).toBe('Dashboard'); expect(makeT('hi')('nav.dashboard')).toBe('डैशबोर्ड');
    expect(makeT('en')('err.insufficient_stock', { available: 7 })).toContain('7');
  });
  test('missing key falls back to the key itself', () => { expect(makeT('hi')('no.such.key')).toBe('no.such.key'); });
});
describe('permissions', () => {
  test('owner has everything and cannot be revoked', () => { expect(effectivePermissions({ role: 'owner', revokedPermissions: ['staff.manage'] }).has('staff.manage')).toBe(true); });
  test('operator cannot manage staff or approve dues overrides', () => {
    const p = effectivePermissions({ role: 'operator' }); expect(p.has('staff.manage')).toBe(false); expect(p.has('withdrawals.override')).toBe(false); expect(p.has('withdrawals.write')).toBe(true);
  });
  test('extra / revoked permissions apply', () => {
    const p = effectivePermissions({ role: 'operator', extraPermissions: ['expenses.write'], revokedPermissions: ['arrivals.write'] }); expect(p.has('expenses.write')).toBe(true); expect(p.has('arrivals.write')).toBe(false);
  });
  test('only Owner/Manager may change rent or add custom charges', () => { expect(effectivePermissions({ role: 'manager' }).has('charges.custom')).toBe(true); expect(effectivePermissions({ role: 'operator' }).has('charges.custom')).toBe(false); expect(effectivePermissions({ role: 'accountant' }).has('charges.custom')).toBe(false); });
  test('gate operator is minimal', () => { expect(ROLE_DEFAULTS.gate_operator.every((x) => PERMISSIONS.includes(x))).toBe(true); expect(ROLE_DEFAULTS.gate_operator.includes('payments.write')).toBe(false); });
});
describe('form field helper', () => {
  const field = makeField({ t: (k) => k, values: { name: '<b>x</b>' }, errors: { name: 'bad' } });
  test('escapes values, shows error, keeps value', () => { const html = field({ name: 'name', label: 'f.name', required: true }); expect(html).toContain('&lt;b&gt;'); expect(html).toContain('is-invalid'); expect(html).toContain('bad'); });
  test('numeric keyboards', () => { expect(field({ name: 'm', type: 'tel' })).toContain('inputmode="numeric"'); expect(field({ name: 'w', type: 'number', step: '0.01' })).toContain('inputmode="decimal"'); });
});
describe('PDF engine', () => {
  const settings = { name: 'Test Cold Storage', address: 'Agra', phone: '123', receiptFooter: 'Thanks' };
  const labels = { no: 'No.', operator: 'Operator', signature: 'Signature', verify: 'Scan' };
  const spec = (format) => ({ settings, lang: 'en', format, title: 'Receipt', number: 'DEP-000001', dateText: '10/03/2026', labels, farmerRows: [['Name', 'Ramesh']], rows: [['Bags', 100]], highlight: { label: 'Bags', value: '100' }, operator: 'Owner', qrUrl: 'http://localhost:3000/verify/abc' });
  test.each(['A5', 'thermal'])('renders a valid %s PDF', async (fmt) => { const b = await pdf.renderReceipt(spec(fmt)); expect(b.slice(0, 5).toString()).toBe('%PDF-'); expect(b.length).toBeGreaterThan(1500); });
  test('ledger table renders over multiple pages', async () => {
    const rows = Array.from({ length: 120 }, (_, i) => [`0${i}/03/2026`, `Charge ${i}`, 'Rs. 10', '', 'Rs. 10']);
    const b = await pdf.renderReceipt({ ...spec('A5'), table: { columns: [{ label: 'Date', w: 2 }, { label: 'Particulars', w: 5 }, { label: 'Dr', w: 2 }, { label: 'Cr', w: 2 }, { label: 'Bal', w: 2 }], rows } });
    expect((b.toString('latin1').match(/\/Type \/Page\b/g) || []).length).toBeGreaterThan(1);
  });
});
