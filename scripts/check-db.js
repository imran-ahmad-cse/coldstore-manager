/* Tests the database settings and explains the result:  npm run check-db */
process.env.SKIP_SECRET_CHECK = '1';
const config = require('../config');
const mask = (u) => u.replace(/(\/\/[^:]+:).*(@[^@]*)$/, '$1****$2');
console.log('Using: ' + mask(config.mongoUri));
require('mongoose').connect(config.mongoUri, { serverSelectionTimeoutMS: 8000 }).then(() => { console.log('CONNECTED OK - now run: npm run seed'); process.exit(0); }).catch((e) => {
  console.log('FAILED: ' + e.message);
  if (/bad auth|Authentication failed/i.test(e.message)) console.log('-> Username or password is wrong. In Atlas: Database Access -> Edit user -> Edit Password, then use the same in .env.');
  else if (/ENOTFOUND|EBADNAME/i.test(e.message)) console.log('-> The host name is wrong (often a password containing @). Use MONGODB_HOST/MONGODB_USER/MONGODB_PASSWORD in .env.');
  else if (/ETIMEDOUT|timed out|Server selection/i.test(e.message)) console.log('-> Cannot reach Atlas. In Atlas: Network Access -> allow 0.0.0.0/0, and check your internet.');
  process.exit(1);
});
