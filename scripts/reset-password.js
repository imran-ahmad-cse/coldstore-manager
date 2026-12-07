/* Emergency recovery if every owner is locked out:  npm run reset-password -- <username> */
process.env.SKIP_SECRET_CHECK = '1';
const { connect } = require('../config/db'); const { User } = require('../models'); const { askNewPassword } = require('./lib');
(async () => {
  const username = (process.argv[2] || '').toLowerCase(); if (!username) { console.error('Usage: npm run reset-password -- <username>'); process.exit(1); }
  await connect(); const u = await User.findOne({ username }); if (!u) { console.error('No such user.'); process.exit(1); }
  u.passwordHash = await User.hash(await askNewPassword()); u.active = true; u.mustChangePassword = false; await u.save();
  console.log(`Password updated for ${u.username}.`); process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
