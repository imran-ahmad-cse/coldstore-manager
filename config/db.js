const mongoose = require('mongoose');
const config = require('./index');
mongoose.set('strictQuery', true);
async function connect(uri = config.mongoUri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  return mongoose.connection;
}
module.exports = { connect, mongoose };
