const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const mongoose = require('mongoose');
const M = require('../models');
const config = require('../config');
const { AppError } = require('../utils/errors');
const EJSON = mongoose.mongo.BSON.EJSON;
const FORMAT = 'coldstore-backup-v1';
const NAME_RE = /^coldstore-[\w.-]+\.json\.gz$/;
const modelList = () => Object.values(M);

async function snapshot() {
  const collections = {}; const counts = {};
  for (const Model of modelList()) {
    const docs = await Model.collection.find({}).toArray();
    collections[Model.collection.name] = EJSON.serialize(docs); counts[Model.collection.name] = docs.length;
  }
  const files = {};
  if (fs.existsSync(config.uploadDir)) fs.readdirSync(config.uploadDir).filter((n) => n !== '.gitkeep').forEach((n) => { files[n] = fs.readFileSync(path.join(config.uploadDir, n)).toString('base64'); });
  return { payload: { format: FORMAT, createdAt: new Date().toISOString(), collections, files }, counts, fileCount: Object.keys(files).length };
}
async function createBackup(label = 'manual') {
  fs.mkdirSync(config.backupDir, { recursive: true });
  const { payload, counts, fileCount } = await snapshot();
  const name = `coldstore-${label}-${new Date().toISOString().replace(/[:.]/g, '-')}.json.gz`;
  const full = path.join(config.backupDir, name);
  await fs.promises.writeFile(full, zlib.gzipSync(Buffer.from(JSON.stringify(payload))));
  // Verify the file we just wrote: re-read, decompress, parse and compare record counts. Only then is it a successful backup.
  const check = JSON.parse(zlib.gunzipSync(fs.readFileSync(full)).toString());
  for (const [k, v] of Object.entries(counts)) {
    if (!check.collections[k] || check.collections[k].length !== v) { fs.unlinkSync(full); throw new AppError('err.backup_verify_failed'); }
  }
  return { name, size: fs.statSync(full).size, counts, fileCount };
}
function list() {
  if (!fs.existsSync(config.backupDir)) return [];
  return fs.readdirSync(config.backupDir).filter((n) => NAME_RE.test(n)).map((n) => { const s = fs.statSync(path.join(config.backupDir, n)); return { name: n, size: s.size, at: s.mtime }; }).sort((a, b) => b.at - a.at);
}
async function prune(keep) { list().slice(keep).forEach((b) => fs.unlinkSync(path.join(config.backupDir, b.name))); }
const pathFor = (name) => { if (!NAME_RE.test(name)) throw new AppError('err.not_found', {}, 404); const p = path.join(config.backupDir, name); if (!fs.existsSync(p)) throw new AppError('err.not_found', {}, 404); return p; };

async function restore(buffer) {
  let data;
  try { data = JSON.parse((buffer[0] === 0x1f && buffer[1] === 0x8b ? zlib.gunzipSync(buffer) : buffer).toString()); } catch (e) { throw new AppError('err.backup_invalid'); }
  if (!data || data.format !== FORMAT || !data.collections) throw new AppError('err.backup_invalid');
  const safety = await createBackup('pre-restore'); // always keep a way back
  for (const Model of modelList()) {
    const name = Model.collection.name; const raw = data.collections[name]; if (!raw) continue;
    const docs = EJSON.deserialize(raw);
    await Model.collection.deleteMany({});
    if (docs.length) await Model.collection.insertMany(docs);
  }
  if (data.files) { fs.mkdirSync(config.uploadDir, { recursive: true }); Object.entries(data.files).forEach(([n, b]) => { if (/^[\w.-]+$/.test(n)) fs.writeFileSync(path.join(config.uploadDir, n), Buffer.from(b, 'base64')); }); }
  return { safety: safety.name };
}
module.exports = { createBackup, list, prune, pathFor, restore };
