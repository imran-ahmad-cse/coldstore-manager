require('dotenv').config();
const port = parseInt(process.env.PORT, 10) || 3000;
// Database address. EASIEST: set MONGODB_HOST + MONGODB_USER + MONGODB_PASSWORD (+ MONGODB_DB). The password is URL-encoded
// automatically, so characters like @ # / : are safe. If MONGODB_HOST is set it wins over MONGODB_URI.
function buildMongoUri() {
  const clean = (v) => String(v || '').trim().replace(/^["']|["']$/g, '');
  const host = clean(process.env.MONGODB_HOST).replace(/^mongodb(\+srv)?:\/\//, '').replace(/\/.*$/, '');
  if (host) {
    const db = clean(process.env.MONGODB_DB) || 'smart_coldstore';
    return `mongodb+srv://${encodeURIComponent(clean(process.env.MONGODB_USER))}:${encodeURIComponent(clean(process.env.MONGODB_PASSWORD))}@${host}/${db}?retryWrites=true&w=majority`;
  }
  return clean(process.env.MONGODB_URI) || 'mongodb://127.0.0.1:27017/smart_coldstore';
}
const env = process.env.NODE_ENV || 'development';
if (!process.env.SESSION_SECRET && env !== 'test' && !process.env.SKIP_SECRET_CHECK) {
  console.error('\nSESSION_SECRET is missing. Copy .env.example to .env and set a long random value.\n' +
    'Generate one: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"\n');
  process.exit(1);
}
module.exports = {
  env, port,
  mongoUri: buildMongoUri(),
  sessionSecret: process.env.SESSION_SECRET || 'test-secret-not-for-production',
  sessionIdleMinutes: parseInt(process.env.SESSION_IDLE_MINUTES, 10) || 30,
  baseUrl: (process.env.BASE_URL || `http://localhost:${port}`).replace(/\/$/, ''),
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  uploadDir: require('path').join(__dirname, '..', 'public', 'uploads'),
  backupDir: require('path').join(__dirname, '..', 'backups'),
  fontDir: require('path').join(__dirname, '..', 'public', 'fonts')
};
