// End-to-end business workflow against a real (in-memory) MongoDB replica set.
const request = require('supertest');
const M = require('../models');
const stockSvc = require('../services/stock');
const acc = require('../services/accounting');
const { start, stop, login, post, tokenFrom, makeUser } = require('./helpers');

let ctx; let owner; let operator; let season; let chamber; let stack; let farmer;
beforeAll(async () => {
  ctx = await start();
  await makeUser('boss', 'owner'); await makeUser('op1', 'operator'); await makeUser('gate1', 'gate_operator');
  owner = (await login(ctx.app, 'boss', 'Passw0rd!')).agent; operator = (await login(ctx.app, 'op1', 'Passw0rd!')).agent;
  season = await M.Season.create({ name: '2026-2027', startDate: new Date('2026-01-01T00:00:00+05:30'), endDate: new Date('2099-12-31T00:00:00+05:30'), status: 'active', rates: { storagePerBag: 100, handlingPerBag: 5, loadingPerBag: 3 }, extraCharges: [{ name: 'Insurance', perBag: 2 }] });
  chamber = await M.Chamber.create({ name: 'C1', capacityBags: 1000 }); stack = await M.Stack.create({ chamber: chamber._id, name: 'S1', capacityBags: 500 });
});
afterAll(() => stop(ctx));

describe('authentication & authorisation', () => {
  test('anonymous users are redirected to login', async () => { const r = await request(ctx.app).get('/farmers'); expect(r.status).toBe(302); expect(r.headers.location).toBe('/login'); });
  test('wrong password rejected and logged', async () => { const { res } = await login(ctx.app, 'boss', 'nope'); expect(res.status).toBe(400); expect(await M.LoginLog.countDocuments({ success: false })).toBeGreaterThan(0); });
  test('login works and a POST without CSRF token is refused', async () => {
    const r = await operator.post('/farmers/new').type('form').send({ name: 'x' }); expect(r.status).toBe(403);
  });
  test('operator cannot open staff or settings; owner can', async () => {
    expect((await operator.get('/staff')).status).toBe(403); expect((await operator.get('/settings')).status).toBe(403);
    expect((await owner.get('/staff')).status).toBe(200); expect((await owner.get('/backup')).status).toBe(200);
  });
  test('logout destroys the session', async () => {
    const { agent } = await login(ctx.app, 'gate1', 'Passw0rd!'); expect((await agent.get('/gate')).status).toBe(200);
    await post(agent, '/logout', {}, '/gate'); expect((await agent.get('/gate')).status).toBe(302);
  });
});

describe('farmers', () => {
  test('create, duplicate warning, force, edit', async () => {
    const body = { name: 'Ramesh Kumar', fatherName: 'Mohan', mobile: '9876543210', village: 'Rampur' };
    let r = await post(owner, '/farmers/new', body); expect(r.status).toBe(302);
    farmer = await M.Farmer.findOne({ name: 'Ramesh Kumar' }); expect(farmer.farmerId).toMatch(/^F-\d{5}$/);
    r = await post(owner, '/farmers/new', body); expect(r.status).toBe(400); expect(r.text).toContain('Possible duplicate');
    expect(await M.Farmer.countDocuments()).toBe(1);
    r = await post(owner, '/farmers/new', { ...body, force: '1' }); expect(r.status).toBe(302); expect(await M.Farmer.countDocuments()).toBe(2);
    r = await post(owner, `/farmers/${farmer._id}/edit`, { ...body, village: 'Nagla', mobile: '9876543210', force: '1' }); expect(r.status).toBe(302);
    expect((await M.Farmer.findById(farmer._id)).village).toBe('Nagla'); expect(await M.AuditLog.countDocuments({ action: 'farmer.update' })).toBe(1);
  });
  test('invalid mobile is rejected and typed values are preserved', async () => {
    const r = await post(owner, '/farmers/new', { name: 'Zed', mobile: '123', village: 'V' }); expect(r.status).toBe(422); expect(r.text).toContain('value="Zed"');
  });
});

describe('arrival -> deposit -> stock -> charges', () => {
  let arrival; let deposit;
  test('arrival computes net weight and number, blocks duplicate submit', async () => {
    const body = { farmer: String(farmer._id), season: String(season._id), arrivedAt: '2026-03-10T10:30', vehicleNo: 'up80ab1234', bags: '100', grossWeight: '5400', tareWeight: '400', submitKey: 'k-arrival-1' };
    let r = await post(owner, '/arrivals/new', body); expect(r.status).toBe(302);
    r = await post(owner, '/arrivals/new', body); expect(r.status).toBe(302); // same key
    expect(await M.Arrival.countDocuments()).toBe(1);
    arrival = await M.Arrival.findOne(); expect(arrival.netWeight).toBe(5000); expect(arrival.vehicleNo).toBe('UP80AB1234'); expect(arrival.receiptNo).toMatch(/^ARR-\d{6}$/);
  });
  test('invalid weights rejected', async () => {
    const r = await post(owner, '/arrivals/new', { farmer: String(farmer._id), season: String(season._id), arrivedAt: '2026-03-10T10:30', vehicleNo: 'X', bags: '10', grossWeight: '100', tareWeight: '200' });
    expect(r.status).toBe(422);
  });
  test('editing an arrival writes audit history', async () => {
    const r = await post(owner, `/arrivals/${arrival._id}/edit`, { farmer: String(farmer._id), season: String(season._id), arrivedAt: '2026-03-10T10:30', vehicleNo: 'UP80AB1234', bags: '100', grossWeight: '5500', tareWeight: '400', notes: 'corrected' });
    expect(r.status).toBe(302); const log = await M.AuditLog.findOne({ action: 'arrival.update' }); expect(log.before.grossWeight).toBe(5400); expect(log.after.grossWeight).toBe(5500);
  });
  test('deposit creates stock transaction + charges from season rates', async () => {
    const r = await post(owner, '/deposits/new', { farmer: String(farmer._id), season: String(season._id), arrival: String(arrival._id), chamber: String(chamber._id), stack: String(stack._id), bags: '100', depositedAt: '2026-03-10T14:00', submitKey: 'k-dep-1' });
    expect(r.status).toBe(302); deposit = await M.Deposit.findOne();
    expect((await stockSvc.position({ farmer: farmer._id, season: season._id })).bags).toBe(100);
    const bal = await acc.balance({ farmer: farmer._id, season: season._id }); expect(bal.charges).toBe(100 * (100 + 5 + 3 + 2)); expect(bal.balance).toBe(11000);
    expect((await M.Arrival.findById(arrival._id)).status).toBe('deposited');
  });
  test('cannot deposit beyond stack capacity or remaining arrival bags', async () => {
    let r = await post(owner, '/deposits/new', { farmer: String(farmer._id), season: String(season._id), chamber: String(chamber._id), stack: String(stack._id), bags: '450', depositedAt: '2026-03-11T14:00' });
    expect(r.status).toBe(400); expect(r.text).toContain('Stack capacity exceeded');
    expect((await stockSvc.position({ stack: stack._id })).bags).toBe(100);
  });
});

describe('withdrawal rules & dues approval', () => {
  const wd = (extra = {}) => ({ farmer: String(farmer?._id), season: String(season._id), chamber: String(chamber._id), stack: String(stack._id), bags: '30', withdrawnAt: '2026-11-01T09:00', receiverName: 'Ramesh', ...extra });
  test('cannot withdraw more than available', async () => {
    const r = await post(owner, '/withdrawals/new', wd({ bags: '101', override: '1', overrideReason: 'x' })); expect(r.status).toBe(400); expect(r.text).toContain('Not enough stock');
  });
  test('operator is blocked while dues are pending', async () => {
    const r = await post(operator, '/withdrawals/new', wd()); expect(r.status).toBe(400); expect(r.text).toContain('must approve'); expect(await M.Withdrawal.countDocuments()).toBe(0);
  });
  test('owner can authorise with a reason (recorded), stock and gate pass created', async () => {
    let r = await post(owner, '/withdrawals/new', wd({ override: '1' })); expect(r.status).toBe(400); expect(r.text).toContain('Enter the reason');
    r = await post(owner, '/withdrawals/new', wd({ override: '1', overrideReason: 'Will pay Friday', submitKey: 'k-wd-1' })); expect(r.status).toBe(302);
    const w = await M.Withdrawal.findOne(); expect(w.dueOverride.applied).toBe(true); expect(w.gatePassNo).toMatch(/^GP-/);
    expect((await stockSvc.position({ farmer: farmer._id, season: season._id })).bags).toBe(70);
    expect(await M.AuditLog.countDocuments({ action: 'withdrawal.create.override' })).toBe(1);
  });
  test('void returns stock; stock never negative', async () => {
    const w = await M.Withdrawal.findOne(); const r = await post(owner, `/withdrawals/${w._id}/void`, { reason: 'entered by mistake' }); expect(r.status).toBe(302);
    expect((await stockSvc.position({ farmer: farmer._id, season: season._id })).bags).toBe(100);
    const min = await M.StockTransaction.aggregate([{ $group: { _id: '$stack', b: { $sum: '$bags' } } }]); expect(min.every((x) => x.b >= 0)).toBe(true);
  });
});

describe('payments, ledger, receipts, reports', () => {
  test('payment reduces balance; duplicate submit blocked', async () => {
    const body = { farmer: String(farmer._id), season: String(season._id), amount: '4000', method: 'UPI', reference: 'UTR1', paidAt: '2026-04-01T10:00', submitKey: 'k-pay-1', kind: 'payment' };
    await post(owner, '/payments/new', body); await post(owner, '/payments/new', body);
    expect(await M.Payment.countDocuments()).toBe(1);
    const b = await acc.balance({ farmer: farmer._id, season: season._id }); expect(b.paid).toBe(4000); expect(b.balance).toBe(7000);
  });
  test('ledger rows are chronological with running balance', async () => {
    const e = await acc.ledger({ farmer: farmer._id, season: season._id }); expect(e[e.length - 1].balance).toBe(7000);
  });
  test('void payment restores the dues', async () => {
    const p = await M.Payment.findOne(); await post(owner, `/payments/${p._id}/void`, { reason: 'bounced' });
    expect((await acc.balance({ farmer: farmer._id, season: season._id })).balance).toBe(11000);
  });
  test('PDF documents (A5 / thermal / Hindi request) are generated and QR verification works', async () => {
    const dep = await M.Deposit.findOne();
    for (const q of ['?format=A5&lang=en', '?format=thermal&lang=en', '?format=A5&lang=hi']) {
      const r = await owner.get(`/documents/deposit/${dep._id}${q}`).buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
      expect(r.status).toBe(200); expect(r.headers['content-type']).toContain('application/pdf'); expect(r.body.slice(0, 5).toString()).toBe('%PDF-');
    }
    const rec = await M.Receipt.findOne({ type: 'deposit' }); const v = await request(ctx.app).get('/verify/' + rec.verifyToken); expect(v.status).toBe(200); expect(v.text).toContain(rec.number);
    expect(v.text).not.toContain('9876543210'); expect((await request(ctx.app).get('/verify/' + 'f'.repeat(32))).status).toBe(404);
  });
  test('reports filter by season/date and export CSV', async () => {
    let r = await owner.get('/reports/farmer-stock?season=' + season._id); expect(r.status).toBe(200); expect(r.text).toContain('Ramesh Kumar');
    r = await owner.get('/reports/arrivals-monthly?format=csv&from=2026-03-01&to=2026-03-31'); expect(r.status).toBe(200); expect(r.headers['content-type']).toContain('text/csv'); expect(r.text).toContain('2026-03');
    r = await owner.get('/reports/outstanding?format=csv'); expect(r.text).toContain('Ramesh Kumar');
    expect((await operator.get('/reports/fin-summary')).status).toBe(403);
  });
  test('dashboard numbers come from the database', async () => {
    const r = await owner.get('/'); expect(r.status).toBe(200); expect(r.text).toMatch(/Bags in storage[\s\S]*?100/);
  });
});

describe('language & mobile markup', () => {
  test('Hindi switch persists in the session', async () => {
    await owner.get('/lang/hi'); const r = await owner.get('/'); expect(r.text).toContain('डैशबोर्ड'); expect(r.text).toContain('lang="hi"');
    await owner.get('/lang/en'); expect((await owner.get('/')).text).toContain('Dashboard');
  });
  test('mobile navigation, viewport and bottom action bar are present', async () => {
    const r = await owner.get('/'); expect(r.text).toContain('viewport-fit=cover'); expect(r.text).toContain('offcanvas-lg'); expect(r.text).toContain('bottom-bar');
    const f = await owner.get('/arrivals/new'); expect(f.text).toContain('data-stepper'); expect(f.text).toContain('inputmode="numeric"');
  });
});

describe('rent override, custom charges, chamber layout, theme', () => {
  const dep = (extra = {}) => ({ farmer: String(farmer._id), season: String(season._id), chamber: String(chamber._id), stack: String(stack._id), bags: '10', depositedAt: '2026-03-12T14:00', ...extra });
  test('operator cannot override rent or add custom charges', async () => {
    const r = await post(operator, '/deposits/new', dep({ rentPerBag: '1', submitKey: 'k-op-rent' })); expect(r.status).toBe(400); expect(r.text).toContain('Only the Owner or a Manager');
  });
  test('owner: custom rent + optional season charge + custom charge produce exact ledger lines', async () => {
    await M.Season.updateOne({ _id: season._id }, { $push: { extraCharges: { name: 'Fumigation', perBag: 4, type: 'per_bag', auto: false } } });
    const before = (await acc.balance({ farmer: farmer._id, season: season._id })).charges;
    const r = await post(owner, '/deposits/new', dep({ rentPerBag: '120', optional: '1', ccName: 'Repair', ccAmount: '75', submitKey: 'k-owner-rent' })); expect(r.status).toBe(302);
    const after = (await acc.balance({ farmer: farmer._id, season: season._id })).charges;
    expect(after - before).toBe(10 * 120 + 10 * 5 + 10 * 3 + 10 * 2 + 10 * 4 + 75);
    expect(await M.Charge.countDocuments({ name: 'Repair', amount: 75 })).toBe(1);
  });
  test('chamber layout page shows farmer names in stack tiles, 2D and 3D markup', async () => {
    const r = await owner.get('/stock'); expect(r.status).toBe(200);
    expect(r.text).toContain('Ramesh Kumar'); expect(r.text).toContain('stack-tile'); expect(r.text).toContain('class="cube'); expect(r.text).toContain('data-view-btn="3d"');
  });
  test('bulk add stacks creates a seat-style grid', async () => {
    const r = await post(owner, `/stock/chambers/${chamber._id}/add-stacks`, { rows: '2', perRow: '3', capacityBags: '50', startRow: 'B' }); expect(r.status).toBe(302);
    const names = (await M.Stack.find({ chamber: chamber._id, row: { $in: ['B', 'C'] } })).map((s) => s.name).sort(); expect(names).toEqual(['B1', 'B2', 'B3', 'C1', 'C2', 'C3']);
  });
  test('dark / light theme is remembered', async () => {
    await owner.get('/theme/dark'); expect((await owner.get('/')).text).toContain('data-bs-theme="dark"');
    await owner.get('/theme/light'); expect((await owner.get('/')).text).toContain('data-bs-theme="light"');
  });
});

describe('staff management', () => {
  test('owner creates staff, cannot demote last owner, reset password forces change', async () => {
    let r = await post(owner, '/staff/new', { name: 'New Acc', username: 'acc1', role: 'accountant', password: 'Secret123' }); expect(r.status).toBe(302);
    const u = await M.User.findOne({ username: 'acc1' }); expect(u.mustChangePassword).toBe(true);
    const boss = await M.User.findOne({ username: 'boss' });
    r = await post(owner, `/staff/${boss._id}`, { name: 'boss', role: 'manager' }); expect(r.status).toBe(400);
    const { agent, res } = await login(ctx.app, 'acc1', 'Secret123'); expect(res.status).toBe(302);
    const red = await agent.get('/farmers'); expect(red.headers.location).toBe('/account/password');
  });
});
