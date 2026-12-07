const documents = require('../services/documents');
const M = require('../models');
const { asyncHandler, maskName, isId } = require('../utils/helpers');
const { fmtDateTime } = require('../utils/dates');
const PERM = { farmer: ['farmers.read'], arrival: ['arrivals.read'], deposit: ['deposits.read'], withdrawal: ['withdrawals.read'], gatepass: ['withdrawals.read', 'gate.verify'], payment: ['payments.read'], ledger: ['accounts.read', 'payments.read'] };

exports.pdf = asyncHandler(async (req, res, next) => {
  const { type, id } = req.params;
  if (!PERM[type] || !isId(id)) return next();
  if (!PERM[type].some((p) => req.can(p))) return res.status(403).render('errors/403', { title: 'Forbidden' });
  const out = await documents.buildPdf(type, id, { lang: req.query.lang === 'hi' ? 'hi' : req.query.lang === 'en' ? 'en' : req.lang, format: req.query.format, user: req.user, seasonId: isId(req.query.season) ? req.query.season : undefined });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `${req.query.download ? 'attachment' : 'inline'}; filename="${out.filename}"`, 'Cache-Control': 'private, no-store' });
  res.send(out.buffer);
});
// Public QR verification page: shows only document facts, never contact details.
exports.verify = asyncHandler(async (req, res) => {
  const r = /^[a-f0-9]{32}$/.test(req.params.token) ? await M.Receipt.findOne({ verifyToken: req.params.token }).populate('farmer', 'name village').lean() : null;
  let facts = null;
  if (r) {
    const doc = { arrival: () => M.Arrival.findById(r.refId), deposit: () => M.Deposit.findById(r.refId), withdrawal: () => M.Withdrawal.findById(r.refId), gatepass: () => M.Withdrawal.findById(r.refId), payment: () => M.Payment.findById(r.refId) }[r.type];
    const d = doc ? await doc().lean() : null;
    facts = { status: d && d.status === 'void' ? 'void' : 'valid', bags: d && d.bags, amount: d && d.amount && r.type === 'payment' ? d.amount : null };
  }
  res.status(r ? 200 : 404).render('verify/index', { title: req.t('verify.title'), bare: true, r, facts, fmtDateTime });
});
