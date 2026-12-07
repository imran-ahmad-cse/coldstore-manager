const config = require('./config');
const MongoStore = require('connect-mongo');
const { connect } = require('./config/db');
const { createApp } = require('./app');

(async () => {
  try {
    const conn = await connect();
    const app = createApp({ sessionStore: MongoStore.create({ client: conn.getClient(), collectionName: 'sessions', ttl: config.sessionIdleMinutes * 60 }) });
    const server = app.listen(config.port, () => console.log(`Smart ColdStore ERP running at http://localhost:${config.port}  (${config.env})`));
    const stop = () => server.close(() => conn.close().then(() => process.exit(0)));
    process.on('SIGINT', stop); process.on('SIGTERM', stop);
  } catch (e) {
    console.error('\nCould not start. Is MongoDB running and MONGODB_URI correct?\n', e.message);
    process.exit(1);
  }
})();
