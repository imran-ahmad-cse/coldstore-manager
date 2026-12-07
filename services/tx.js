const mongoose = require('mongoose');
let supported = null; // null = unknown, true/false after first attempt
const unsupported = (e) => e && (e.code === 20 || /Transaction numbers are only allowed|replica set|not supported/i.test(e.message || ''));
/**
 * Runs fn(session) inside a MongoDB transaction when the server supports it (replica set / Atlas).
 * On a standalone mongod it transparently runs fn(undefined) without a transaction.
 */
async function runInTransaction(fn) {
  if (supported === false) return fn(undefined);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await fn(session); });
    supported = true;
    return result;
  } catch (e) {
    if (supported === null && unsupported(e)) { supported = false; return fn(undefined); }
    throw e;
  } finally { session.endSession(); }
}
module.exports = { runInTransaction, isTransactional: () => supported };
