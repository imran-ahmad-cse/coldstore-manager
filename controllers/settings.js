const M = require('../models');
const audit = require('../services/audit');
const { asyncHandler, str, num } = require('../utils/helpers');
const { formAction } = require('../middleware/forms');
const { AppError } = require('../utils/errors');
const upload = require('../middleware/upload');
const pdf = require('../services/pdf');
const v = require('../validators');

const lines = (s) => [...new Set(String(s || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean))];
const toValues = (doc) => { const s = doc.toObject ? doc.toObject() : doc; return ({ name: s.name, nameHi: s.nameHi, address: s.address, addressHi: s.addressHi, phone: s.phone, email: s.email, gstin: s.gstin, totalCapacityBags: s.totalCapacityBags || '', defaultLanguage: s.defaultLanguage,
  receiptFormat: s.receiptFormat, receiptFooter: s.receiptFooter, ...Object.fromEntries(Object.entries(s.prefixes).map(([k, x]) => ['prefix_' + k, x])),
  paymentMethods: s.paymentMethods.join('\n'), expenseCategories: s.expenseCategories.join('\n'), varieties: s.varieties.join('\n'), tempMin: s.tempMin, tempMax: s.tempMax,
  dueMode: s.dueRule.mode, dueThreshold: s.dueRule.threshold, backupKeep: s.backupKeep }); };
const PREFIX_KEYS = ['farmerId', 'farmerReg', 'arrival', 'deposit', 'withdrawal', 'gatepass', 'payment', 'expense'];
const extra = (req) => ({ title: req.t('nav.settings'), hindiFont: pdf.hasHindiFont(), prefixKeys: PREFIX_KEYS });

exports.form = asyncHandler(async (req, res) => { const s = await M.Setting.get(); res.render('settings/index', { ...extra(req), values: toValues(s), current: s }); });
exports.save = formAction({
  view: 'settings/index', validators: v.settings, load: async (req) => ({ ...extra(req), current: await M.Setting.get() }),
  run: async (req, res) => {
    if (req.uploadError) throw new AppError('err.upload', { msg: req.uploadError.message });
    if (req.file && !upload.verifyMagic(req.file)) throw new AppError('err.upload_type');
    const b = req.body; const s = await M.Setting.get(); const before = s.toObject();
    const pm = lines(b.paymentMethods); const ec = lines(b.expenseCategories); if (!pm.length || !ec.length) throw new AppError('err.lists_required');
    s.set({ name: str(b.name), nameHi: str(b.nameHi), address: str(b.address), addressHi: str(b.addressHi), phone: str(b.phone), email: str(b.email), gstin: str(b.gstin), totalCapacityBags: num(b.totalCapacityBags) || 0,
      defaultLanguage: b.defaultLanguage === 'hi' ? 'hi' : 'en', receiptFormat: b.receiptFormat === 'thermal' ? 'thermal' : 'A5', receiptFooter: str(b.receiptFooter), paymentMethods: pm, expenseCategories: ec, varieties: lines(b.varieties),
      tempMin: num(b.tempMin), tempMax: num(b.tempMax), dueRule: { mode: ['off', 'warn', 'approval'].includes(b.dueMode) ? b.dueMode : 'approval', threshold: num(b.dueThreshold) || 0 }, backupKeep: num(b.backupKeep) || 10 });
    PREFIX_KEYS.forEach((k) => { const p = str(b['prefix_' + k]).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); if (p) s.prefixes[k] = p; });
    if (req.file) { upload.remove(s.logo); s.logo = '/uploads/' + req.file.filename; }
    await s.save();
    await audit.log({ user: req.user, action: 'settings.update', entity: 'Setting', entityId: s._id, summary: 'Settings updated', before, after: s });
    req.flash('success', 'common.saved'); req.res.redirect('/settings');
  }
});
