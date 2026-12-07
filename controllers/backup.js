const multer = require('multer');
const backup = require('../services/backup');
const audit = require('../services/audit');
const { asyncHandler } = require('../utils/helpers');
const { AppError } = require('../utils/errors');
const restoreUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 300 * 1024 * 1024, files: 1 } });
exports.restoreUpload = (req, res, next) => restoreUpload.single('file')(req, res, (e) => { if (e) req.uploadError = e; next(); });

exports.index = asyncHandler(async (req, res) => res.render('backup/index', { title: req.t('nav.backup'), backups: backup.list() }));
exports.create = asyncHandler(async (req, res) => {
  try {
    const r = await backup.createBackup('manual');
    await backup.prune(req.settings.backupKeep);
    await audit.log({ user: req.user, action: 'backup.create', entity: 'Backup', summary: r.name, ip: req.ip });
    req.flash('success', 'backup.created', { name: r.name, size: Math.round(r.size / 1024) });
  } catch (e) { if (!e.isAppError) { console.error(e); req.flash('danger', 'backup.failed'); } else req.flash('danger', e.key, e.params); }
  res.redirect('/backup');
});
exports.download = asyncHandler(async (req, res) => { const p = backup.pathFor(req.params.name); await audit.log({ user: req.user, action: 'backup.download', entity: 'Backup', summary: req.params.name, ip: req.ip }); res.download(p); });
exports.restore = asyncHandler(async (req, res) => {
  try {
    if (req.uploadError || !req.file) throw new AppError('err.backup_invalid');
    if (req.body.confirm !== 'RESTORE') throw new AppError('backup.confirm_wrong');
    const r = await backup.restore(req.file.buffer);
    req.flash('success', 'backup.restored', { name: r.safety });
    return req.session.regenerate(() => res.redirect('/login'));
  } catch (e) { if (!e.isAppError) { console.error(e); req.flash('danger', 'backup.failed'); } else req.flash('danger', e.key, e.params); }
  res.redirect('/backup');
});
