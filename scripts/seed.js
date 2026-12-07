/* Initial setup:  npm run seed          -> settings, first owner account, example season, sample chambers/stacks
 *                 npm run seed:demo     -> the above plus clearly marked DEMO farmers/transactions
 * The owner password is NEVER hard-coded: you type it (hidden) or provide SEED_OWNER_PASSWORD in the environment. */
process.env.SKIP_SECRET_CHECK = '1';
const { connect } = require('../config/db');
const M = require('../models');
const ops = require('../services/operations');
const { ask, askNewPassword, strongEnough } = require('./lib');
const demo = process.argv.includes('--demo');

async function ensureOwner() {
  const existing = await M.User.findOne({ role: 'owner' });
  if (existing) { console.log(`Owner account already exists (${existing.username}) - skipping.`); return existing; }
  let name = process.env.SEED_OWNER_NAME; let username = process.env.SEED_OWNER_USERNAME; let password = process.env.SEED_OWNER_PASSWORD;
  if (!username || !password) {
    if (!process.stdin.isTTY) { console.error('\nNo owner exists. Run "npm run seed" in a terminal, or set SEED_OWNER_USERNAME and SEED_OWNER_PASSWORD in the environment.\n'); process.exit(1); }
    console.log('\nCreate the first OWNER account (full access):');
    name = (await ask('Full name: ')).trim() || 'Owner';
    username = (await ask('Username (e.g. owner): ')).trim().toLowerCase();
    password = await askNewPassword();
  }
  username = String(username).trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new Error('Username must be 3-40 chars: a-z, 0-9, dot, dash, underscore.');
  if (!strongEnough(password)) throw new Error('Password must be at least 8 characters with letters and numbers.');
  const u = await M.User.create({ name: name || 'Owner', username, role: 'owner', passwordHash: await M.User.hash(password), mustChangePassword: false });
  console.log(`Owner account created: ${u.username}`); return u;
}

(async () => {
  await connect();
  const settings = await M.Setting.get();
  if (settings.name === 'Smart ColdStore' && !settings.address) console.log('Default settings created (edit them in Settings after login).');
  const owner = await ensureOwner();

  let season = await M.Season.findOne({ status: 'active' });
  if (!(await M.Season.countDocuments())) {
    season = await M.Season.create({ name: '2026\u20132027', startDate: new Date('2026-02-01T00:00:00+05:30'), endDate: new Date('2027-01-31T23:59:59+05:30'), status: 'active',
      rates: { storagePerBag: demo ? 180 : 0, handlingPerBag: demo ? 5 : 0, loadingPerBag: demo ? 3 : 0 }, notes: 'Example season - edit dates and rates in Seasons.' });
    console.log(`Example season created: ${season.name}${demo ? ' (DEMO rates)' : ' with rates 0 - SET YOUR REAL RATES under Seasons before recording deposits'}.`);
  }
  if (!(await M.Chamber.countDocuments())) {
    for (const [cname, cap] of [['Chamber 1', 6000], ['Chamber 2', 6000]]) {
      const c = await M.Chamber.create({ name: cname, capacityBags: cap });
      for (const row of ['A', 'B']) for (let n = 1; n <= 5; n++) await M.Stack.create({ chamber: c._id, name: `${row}${n}`, row, capacityBags: cap / 10 }); // seat-layout style grid
    }
    console.log('Sample chambers (2 rows x 5 stacks each) created. Edit or extend them under Stock -> Chamber layout.');
  }
  if (demo) await seedDemo(owner, season || await M.Season.findOne());
  console.log('\nSetup complete. Start the app with: npm run dev   then open http://localhost:3000\n');
  process.exit(0);
})().catch((e) => { console.error('Seed failed:', e.message); process.exit(1); });

async function seedDemo(owner, season) {
  if (await M.Farmer.exists({ notes: /\[DEMO DATA\]/ })) { console.log('Demo data already present - skipping.'); return; }
  const stacks = await M.Stack.find().populate('chamber').sort({ name: 1 }).limit(2);
  const people = [['Ramesh Kumar', 'Mohan Lal', 'Rampur', '9876500001'], ['Sunita Devi', 'Hari Singh', 'Rampur', '9876500002'], ['Mahendra Singh', 'Bhoop Singh', 'Nagla', '9876500003'], ['Kailash Yadav', 'Ram Dayal', 'Nagla', '9876500004']];
  const farmers = [];
  for (const [name, father, village, mobile] of people) farmers.push(await ops.createFarmer({ name, fatherName: father, mobile, village, district: 'Agra', notes: '[DEMO DATA] sample farmer' }, owner, { force: true }));
  const bagsFor = [220, 150, 300, 90];
  for (let i = 0; i < farmers.length; i++) {
    const day = `2026-03-${String(10 + i).padStart(2, '0')}T10:30:00+05:30`; const bags = bagsFor[i];
    const { doc: arr } = await ops.createArrival({ farmer: farmers[i]._id, season: season._id, arrivedAt: new Date(day), vehicleNo: `UP80AB${1000 + i}`, driverName: 'Demo Driver', variety: 'Kufri Jyoti', bags, grossWeight: bags * 50 + 400, tareWeight: 400, notes: '[DEMO DATA]' }, owner);
    await ops.createDeposit({ farmer: farmers[i]._id, season: season._id, arrival: arr._id, chamber: stacks[i % 2].chamber._id, stack: stacks[i % 2]._id, bags, depositedAt: new Date(day.replace('10:30', '14:00')), notes: '[DEMO DATA]' }, owner);
  }
  await ops.createPayment({ farmer: farmers[0]._id, season: season._id, amount: 220 * 188, method: 'Cash', paidAt: new Date('2026-04-02T11:00:00+05:30'), notes: '[DEMO DATA] paid in full' }, owner);
  await ops.createPayment({ farmer: farmers[1]._id, season: season._id, amount: 10000, method: 'UPI', reference: 'DEMO-UTR-0001', paidAt: new Date('2026-04-05T11:00:00+05:30'), notes: '[DEMO DATA] part payment' }, owner);
  await ops.createWithdrawal({ farmer: farmers[0]._id, season: season._id, chamber: stacks[0].chamber._id, stack: stacks[0]._id, bags: 50, withdrawnAt: new Date(), receiverName: 'Ramesh Kumar', vehicleNo: 'UP80XY9999', notes: '[DEMO DATA]' }, owner);
  console.log('Demo data created: 4 farmers (names start with sample values; notes say [DEMO DATA]) with arrivals, deposits, payments and one withdrawal.');
}
