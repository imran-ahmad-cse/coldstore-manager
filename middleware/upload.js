const multer = require('multer');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const config = require('../config');
fs.mkdirSync(config.uploadDir, { recursive: true });
const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf' };
function make(allowed, maxMb = 5) {
  return multer({
    storage: multer.diskStorage({
      destination: (req, f, cb) => cb(null, config.uploadDir),
      filename: (req, f, cb) => cb(null, crypto.randomBytes(16).toString('hex') + EXT[f.mimetype]) // extension derived from validated MIME, never from the user's file name
    }),
    limits: { fileSize: maxMb * 1024 * 1024, files: 1 },
    fileFilter: (req, f, cb) => (allowed.includes(f.mimetype) ? cb(null, true) : cb(Object.assign(new Error('Unsupported file type'), { status: 400, upload: true })))
  });
}
const photo = make(['image/jpeg', 'image/png', 'image/webp']);
const logo = make(['image/jpeg', 'image/png']);
const attachment = make(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
// Check magic bytes so a renamed file with a spoofed MIME is rejected.
function verifyMagic(file) {
  if (!file) return true;
  const fd = fs.openSync(file.path, 'r'); const b = Buffer.alloc(12); fs.readSync(fd, b, 0, 12, 0); fs.closeSync(fd);
  const ok = (file.mimetype === 'image/jpeg' && b[0] === 0xff && b[1] === 0xd8) || (file.mimetype === 'image/png' && b.slice(0, 4).toString('hex') === '89504e47') ||
    (file.mimetype === 'image/webp' && b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP') || (file.mimetype === 'application/pdf' && b.slice(0, 4).toString() === '%PDF');
  if (!ok) fs.unlink(file.path, () => {});
  return ok;
}
const remove = (name) => { if (name) fs.unlink(path.join(config.uploadDir, path.basename(name)), () => {}); };
module.exports = { photo, logo, attachment, verifyMagic, remove };
// Wraps multer so upload errors don't abort the request: the form is re-rendered with the typed values and a message.
module.exports.single = (mw, field) => (req, res, next) => mw.single(field)(req, res, (err) => { if (err) req.uploadError = err; next(); });
