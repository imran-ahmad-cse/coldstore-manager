// Builds the 7 printable documents (A5 / thermal, English / Hindi) from database records.
const crypto = require('crypto');
const M = require('../models');
const config = require('../config');
const { makeT } = require('../utils/i18n');
const { fmtDate, fmtDateTime } = require('../utils/dates');
const { AppError } = require('../utils/errors');
const pdf = require('./pdf');
const accounting = require('./accounting');
const stock = require('./stock');

const rs = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TYPES = ['farmer', 'arrival', 'deposit', 'withdrawal', 'gatepass', 'payment', 'ledger'];

async function tokenFor(type, refId, number, farmer, user) {
  let r = await M.Receipt.findOne({ type, refId });
  if (!r) r = await M.Receipt.create({ type, refModel: type, refId, number, farmer, issuedBy: user && user._id, verifyToken: crypto.randomBytes(16).toString('hex') });
  return r;
}
async function buildPdf(type, id, { lang = 'en', format, user, seasonId } = {}) {
  if (!TYPES.includes(type)) throw new AppError('err.not_found', {}, 404);
  const settingsDoc = await M.Setting.get(); const settings = settingsDoc.toObject();
  const fonts = pdf.pickFonts(lang); if (!fonts.ok) lang = 'en';
  const t = makeT(lang); const fmt = format === 'thermal' || format === 'A5' ? format : settings.receiptFormat;
  const labels = { no: t('doc.no'), operator: t('doc.operator'), signature: t('doc.signature'), verify: t('doc.verify') };
  let farmer; let spec = { settings, lang, format: fmt, labels };
  const fRows = (f) => [[t('f.farmer_id'), f.farmerId], [t('f.name'), f.name], [t('f.father'), f.fatherName], [t('f.mobile'), f.mobile], [t('f.village'), [f.village, f.tehsil, f.district].filter(Boolean).join(', ')]];

  if (type === 'farmer') {
    farmer = await M.Farmer.findById(id).lean(); if (!farmer) throw new AppError('err.not_found', {}, 404);
    const r = await tokenFor('farmer', farmer._id, farmer.registrationReceipt, farmer._id, user);
    Object.assign(spec, { title: t('doc.title.farmer'), number: farmer.registrationReceipt || farmer.farmerId, dateText: fmtDateTime(farmer.registeredAt), farmerRows: fRows(farmer),
      rows: [[t('f.alt_mobile'), farmer.altMobile], [t('f.post_office'), farmer.postOffice], [t('f.address'), farmer.address]], operator: user && user.name, qrUrl: `${config.baseUrl}/verify/${r.verifyToken}` });
  } else if (type === 'arrival') {
    const a = await M.Arrival.findById(id).populate('farmer').populate('season', 'name').lean(); if (!a) throw new AppError('err.not_found', {}, 404);
    const r = await tokenFor('arrival', a._id, a.receiptNo, a.farmer._id, user);
    Object.assign(spec, { title: t('doc.title.arrival'), number: a.receiptNo, dateText: fmtDateTime(a.arrivedAt), farmerRows: fRows(a.farmer),
      rows: [[t('f.season'), a.season.name], [t('f.vehicle'), a.vehicleNo], [t('f.driver'), a.driverName], [t('f.variety'), a.variety], [t('f.bags'), a.bags],
        [t('f.gross'), a.grossWeight + ' kg'], [t('f.tare'), a.tareWeight + ' kg'], [t('f.net'), a.netWeight + ' kg'], [t('f.notes'), a.notes]],
      highlight: { label: t('f.bags'), value: String(a.bags) }, operator: a.operatorName, qrUrl: `${config.baseUrl}/verify/${r.verifyToken}` });
  } else if (type === 'deposit') {
    const d = await M.Deposit.findById(id).populate('farmer').populate('season', 'name').populate('chamber', 'name').populate('stack', 'name').populate('arrival', 'receiptNo').lean(); if (!d) throw new AppError('err.not_found', {}, 404);
    const r = await tokenFor('deposit', d._id, d.receiptNo, d.farmer._id, user);
    Object.assign(spec, { title: t('doc.title.deposit') + (d.status === 'void' ? ' (VOID)' : ''), number: d.receiptNo, dateText: fmtDateTime(d.depositedAt), farmerRows: fRows(d.farmer),
      rows: [[t('f.season'), d.season.name], [t('f.arrival_no'), d.arrival && d.arrival.receiptNo], [t('f.chamber'), d.chamber.name], [t('f.stack'), d.stack.name],
        [t('f.bags'), d.bags], [t('f.weight'), d.weight ? d.weight + ' kg' : ''], [t('f.notes'), d.notes]],
      highlight: { label: t('f.bags'), value: String(d.bags) }, operator: d.operatorName, qrUrl: `${config.baseUrl}/verify/${r.verifyToken}` });
  } else if (type === 'withdrawal' || type === 'gatepass') {
    const w = await M.Withdrawal.findById(id).populate('farmer').populate('season', 'name').populate('chamber', 'name').populate('stack', 'name').lean(); if (!w) throw new AppError('err.not_found', {}, 404);
    const isGp = type === 'gatepass';
    const num = isGp ? w.gatePassNo : w.receiptNo;
    const r = await tokenFor(type, w._id, num, w.farmer._id, user);
    const left = await stock.position({ farmer: w.farmer._id, season: w.season._id });
    Object.assign(spec, { title: t(isGp ? 'doc.title.gatepass' : 'doc.title.withdrawal') + (w.status === 'void' ? ' (VOID)' : ''), number: num, dateText: fmtDateTime(w.withdrawnAt), farmerRows: fRows(w.farmer), big: isGp,
      rows: [[t('f.season'), w.season.name], [t('f.chamber'), w.chamber.name], [t('f.stack'), w.stack.name], [t('f.bags'), w.bags], [t('f.receiver'), w.receiverName], [t('f.receiver_mobile'), w.receiverMobile],
        [t('f.vehicle'), w.vehicleNo], [isGp ? t('doc.withdrawal_ref') : t('doc.gatepass_ref'), isGp ? w.receiptNo : w.gatePassNo], [t('doc.bags_left'), left.bags], [t('f.notes'), w.notes]],
      highlight: { label: t('f.bags'), value: String(w.bags) }, operator: w.operatorName, qrUrl: `${config.baseUrl}/verify/${r.verifyToken}` });
  } else if (type === 'payment') {
    const p = await M.Payment.findById(id).populate('farmer').populate('season', 'name').lean(); if (!p) throw new AppError('err.not_found', {}, 404);
    const r = await tokenFor('payment', p._id, p.receiptNo, p.farmer._id, user);
    const bal = await accounting.balance({ farmer: p.farmer._id, season: p.season._id });
    Object.assign(spec, { title: t(p.kind === 'refund' ? 'doc.title.refund' : 'doc.title.payment') + (p.status === 'void' ? ' (VOID)' : ''), number: p.receiptNo, dateText: fmtDateTime(p.paidAt), farmerRows: fRows(p.farmer),
      rows: [[t('f.season'), p.season.name], [t('f.method'), p.method], [t('f.reference'), p.reference], [t('f.notes'), p.notes], [t('doc.balance_now'), rs(bal.balance)]],
      highlight: { label: t('f.amount'), value: rs(p.amount) }, operator: p.operatorName, qrUrl: `${config.baseUrl}/verify/${r.verifyToken}` });
  } else if (type === 'ledger') {
    farmer = await M.Farmer.findById(id).lean(); if (!farmer) throw new AppError('err.not_found', {}, 404);
    const season = seasonId ? await M.Season.findById(seasonId).lean() : null;
    const entries = await accounting.ledger({ farmer: farmer._id, season: season && season._id });
    const bal = await accounting.balance({ farmer: farmer._id, season: season && season._id });
    const number = `STM-${farmer.farmerId}-${fmtDate(new Date()).replace(/\//g, '')}`;
    const r = await M.Receipt.create({ type: 'ledger', refModel: 'Farmer', refId: farmer._id, number, farmer: farmer._id, issuedBy: user && user._id, verifyToken: crypto.randomBytes(16).toString('hex') });
    const thermal = fmt === 'thermal';
    Object.assign(spec, { title: t('doc.title.ledger'), number, dateText: fmtDateTime(new Date()), farmerRows: fRows(farmer),
      rows: [[t('f.season'), season ? season.name : t('common.all')]],
      table: { columns: thermal ? [{ label: t('f.date'), w: 3 }, { label: t('led.particulars'), w: 5 }, { label: t('led.balance'), w: 3, align: 'right' }] :
          [{ label: t('f.date'), w: 2 }, { label: t('led.particulars'), w: 5 }, { label: t('led.debit'), w: 2, align: 'right' }, { label: t('led.credit'), w: 2, align: 'right' }, { label: t('led.balance'), w: 2, align: 'right' }],
        rows: entries.map((e) => (thermal ? [fmtDate(e.at), e.label, rs(e.balance)] : [fmtDate(e.at), e.label, e.debit ? rs(e.debit) : '', e.credit ? rs(e.credit) : '', rs(e.balance)])),
        footer: thermal ? ['', t('led.total'), rs(bal.balance)] : ['', t('led.total'), rs(bal.charges + bal.refunds), rs(bal.paid), rs(bal.balance)] },
      highlight: { label: t('led.outstanding'), value: rs(bal.balance) }, operator: user && user.name, qrUrl: `${config.baseUrl}/verify/${r.verifyToken}` });
  }
  return { buffer: await pdf.renderReceipt(spec), filename: `${type}-${spec.number}.pdf`, hindiFallback: !fonts.ok };
}
async function reportPdf({ title, subtitle, columns, rows, totals, lang }) {
  const settings = (await M.Setting.get()).toObject();
  if (!pdf.pickFonts(lang).ok) lang = 'en';
  return pdf.renderTable({ title, subtitle, columns, rows, totals, lang, settings });
}
module.exports = { buildPdf, reportPdf, TYPES };
