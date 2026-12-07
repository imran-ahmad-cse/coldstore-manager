const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const config = require('../config');

function pickFonts(lang) {
  const reg = path.join(config.fontDir, 'NotoSansDevanagari-Regular.ttf');
  const bold = path.join(config.fontDir, 'NotoSansDevanagari-Bold.ttf');
  if (lang === 'hi') {
    if (fs.existsSync(reg)) return { reg, bold: fs.existsSync(bold) ? bold : reg, ok: true };
    return { reg: 'Helvetica', bold: 'Helvetica-Bold', ok: false }; // Hindi font not installed -> caller falls back to English
  }
  return { reg: 'Helvetica', bold: 'Helvetica-Bold', ok: true };
}
const hasHindiFont = () => fs.existsSync(path.join(config.fontDir, 'NotoSansDevanagari-Regular.ttf'));

function collect(doc) {
  return new Promise((resolve, reject) => {
    const bufs = []; doc.on('data', (b) => bufs.push(b)); doc.on('end', () => resolve(Buffer.concat(bufs))); doc.on('error', reject);
  });
}
// Replace the rupee sign if the active font lacks it (Helvetica has no U+20B9)
const rs = (n, fontsOk) => 'Rs. ' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function qrBuffer(url) { return QRCode.toBuffer(url, { margin: 1, width: 220, errorCorrectionLevel: 'M' }); }

/**
 * spec: { settings, lang, format('A5'|'thermal'), title, number, dateText, farmerRows[[l,v]], rows[[l,v]], table{columns[{label,w,align}],rows[[..]]},
 *         highlight{label,value}, operator, qrUrl, labels{operator,signature,verify,page}, big }
 */
async function renderReceipt(spec) {
  const first = await draw(spec, 4000);
  if (spec.format !== 'thermal') return first.buffer;
  const second = await draw(spec, Math.ceil(first.endY + 24));
  return second.buffer;
}
async function draw(spec, thermalHeight) {
  const thermal = spec.format === 'thermal';
  const f = pickFonts(spec.lang);
  const size = thermal ? [226, thermalHeight] : 'A5';
  const margin = thermal ? 10 : 28;
  const doc = new PDFDocument({ size, margin, autoFirstPage: true, info: { Title: spec.title, Author: spec.settings.name } });
  const done = collect(doc);
  const W = doc.page.width - margin * 2; const X = margin;
  const fs1 = thermal ? 8 : 9;
  const qr = spec.qrUrl ? await qrBuffer(spec.qrUrl) : null;
  const shop = (spec.lang === 'hi' && spec.settings.nameHi) ? spec.settings.nameHi : spec.settings.name;
  const addr = (spec.lang === 'hi' && spec.settings.addressHi) ? spec.settings.addressHi : spec.settings.address;
  const ensure = (h) => { if (!thermal && doc.y + h > doc.page.height - margin - 10) doc.addPage(); };

  // header
  if (spec.settings.logo && /\.(png|jpe?g)$/i.test(spec.settings.logo)) {
    const lp = path.join(config.uploadDir, path.basename(spec.settings.logo));
    if (fs.existsSync(lp)) { try { doc.image(lp, thermal ? X + W / 2 - 18 : X, doc.y, { fit: [thermal ? 36 : 44, thermal ? 36 : 44] }); doc.y += thermal ? 38 : 46; } catch (e) { /* ignore bad logo */ } }
  }
  doc.font(f.bold).fontSize(thermal ? 11 : 15).fillColor('#0b2a4a').text(shop, X, doc.y, { width: W, align: 'center' });
  doc.font(f.reg).fontSize(thermal ? 7 : 8).fillColor('#555');
  if (addr) doc.text(addr, X, doc.y, { width: W, align: 'center' });
  const contact = [spec.settings.phone && 'Ph: ' + spec.settings.phone, spec.settings.email, spec.settings.gstin && 'GSTIN: ' + spec.settings.gstin].filter(Boolean).join('  |  ');
  if (contact) doc.text(contact, X, doc.y, { width: W, align: 'center' });
  doc.moveDown(0.4);
  const line = () => { doc.moveTo(X, doc.y).lineTo(X + W, doc.y).lineWidth(0.6).strokeColor('#9aa5b1').stroke(); doc.moveDown(0.4); };
  line();
  doc.font(f.bold).fontSize(thermal ? 10 : (spec.big ? 18 : 12)).fillColor('#111').text(spec.title, X, doc.y, { width: W, align: 'center' });
  doc.moveDown(0.3);
  doc.font(f.reg).fontSize(fs1).fillColor('#111');
  doc.text(`${spec.labels.no}: ${spec.number}`, X, doc.y, { width: W, align: thermal ? 'center' : 'left', continued: !thermal });
  if (!thermal) doc.text(spec.dateText, { width: W, align: 'right' }); else doc.text(spec.dateText, X, doc.y, { width: W, align: 'center' });
  doc.moveDown(0.3); line();

  const kv = (rows) => {
    rows.filter((r) => r && r[1] !== undefined && r[1] !== null && r[1] !== '').forEach(([l, v]) => {
      ensure(18);
      const y = doc.y; const lw = thermal ? 70 : 120;
      doc.font(f.reg).fontSize(fs1).fillColor('#555').text(l, X, y, { width: lw });
      const h1 = doc.y - y;
      doc.font(f.bold).fillColor('#111').text(String(v), X + lw + 4, y, { width: W - lw - 4 });
      doc.y = Math.max(y + h1, doc.y) + 2;
    });
  };
  if (spec.farmerRows) { kv(spec.farmerRows); doc.moveDown(0.2); line(); }
  if (spec.rows) kv(spec.rows);
  if (spec.table) {
    doc.moveDown(0.4);
    const cols = spec.table.columns; const totalW = cols.reduce((a, c) => a + c.w, 0);
    const scale = W / totalW; const drawRow = (cells, bold, shade) => {
      let x = X; const y = doc.y; let h = 0;
      doc.font(bold ? f.bold : f.reg).fontSize(thermal ? 6.5 : 8);
      cells.forEach((c, i) => { h = Math.max(h, doc.heightOfString(String(c === undefined || c === null ? '' : c), { width: cols[i].w * scale - 4 })); });
      if (!thermal && y + h + 6 > doc.page.height - margin - 10) { doc.addPage(); return drawRow(cells, bold, shade); }
      if (shade) doc.rect(X, y - 1, W, h + 4).fill('#eef2f6');
      doc.fillColor('#111');
      cells.forEach((c, i) => { doc.text(String(c === undefined || c === null ? '' : c), x + 2, y + 1, { width: cols[i].w * scale - 4, align: cols[i].align || 'left' }); x += cols[i].w * scale; });
      doc.y = y + h + 4;
    };
    drawRow(cols.map((c) => c.label), true, true);
    spec.table.rows.forEach((r) => drawRow(r, false, false));
    if (spec.table.footer) drawRow(spec.table.footer, true, true);
  }
  if (spec.highlight) {
    doc.moveDown(0.5); ensure(40);
    const y = doc.y; doc.roundedRect(X, y, W, thermal ? 26 : 32, 4).lineWidth(1).strokeColor('#0b2a4a').stroke();
    doc.font(f.reg).fontSize(fs1).fillColor('#555').text(spec.highlight.label, X + 8, y + (thermal ? 4 : 5), { width: W - 16 });
    doc.font(f.bold).fontSize(thermal ? 11 : 14).fillColor('#0b6b3a').text(spec.highlight.value, X + 8, y + (thermal ? 4 : 7), { width: W - 16, align: 'right' });
    doc.y = y + (thermal ? 30 : 38);
  }
  doc.moveDown(0.6); ensure(thermal ? 120 : 110);
  const yb = doc.y;
  doc.font(f.reg).fontSize(fs1).fillColor('#111');
  if (spec.operator) doc.text(`${spec.labels.operator}: ${spec.operator}`, X, yb, { width: thermal ? W : W - 100 });
  if (!thermal) {
    const sy = Math.max(doc.y + 26, yb + 36);
    doc.moveTo(X, sy).lineTo(X + 130, sy).lineWidth(0.5).strokeColor('#555').stroke();
    doc.font(f.reg).fontSize(7.5).fillColor('#555').text(spec.labels.signature, X, sy + 2, { width: 130 });
    if (qr) { doc.image(qr, X + W - 80, yb, { width: 80 }); doc.fontSize(6.5).text(spec.labels.verify, X + W - 90, yb + 80, { width: 100, align: 'center' }); }
    doc.y = Math.max(sy + 16, yb + 92);
  } else {
    doc.moveDown(1.2);
    doc.moveTo(X, doc.y).lineTo(X + 110, doc.y).lineWidth(0.5).strokeColor('#555').stroke();
    doc.fontSize(7).fillColor('#555').text(spec.labels.signature, X, doc.y + 2, { width: W });
    doc.moveDown(0.5);
    if (qr) { doc.image(qr, X + W / 2 - 35, doc.y, { width: 70 }); doc.y += 72; doc.fontSize(6).text(spec.labels.verify, X, doc.y, { width: W, align: 'center' }); }
  }
  if (spec.settings.receiptFooter) { doc.moveDown(0.4); doc.font(f.reg).fontSize(7).fillColor('#777').text(spec.settings.receiptFooter, X, doc.y, { width: W, align: 'center' }); }
  const endY = doc.y;
  doc.end();
  return { buffer: await done, endY };
}

// Generic landscape A4 table for reports
async function renderTable({ title, subtitle, columns, rows, totals, lang, settings }) {
  const f = pickFonts(lang);
  const doc = new PDFDocument({ size: 'A4', layout: columns.length > 6 ? 'landscape' : 'portrait', margin: 30, bufferPages: true });
  const done = collect(doc);
  const W = doc.page.width - 60; const X = 30;
  const shop = (lang === 'hi' && settings.nameHi) ? settings.nameHi : settings.name;
  doc.font(f.bold).fontSize(14).fillColor('#0b2a4a').text(shop, X, 30, { width: W });
  doc.font(f.bold).fontSize(11).fillColor('#111').text(title, X, doc.y + 2, { width: W });
  if (subtitle) doc.font(f.reg).fontSize(8).fillColor('#555').text(subtitle, X, doc.y, { width: W });
  doc.moveDown(0.6);
  const cw = columns.map((c) => c.w || 1); const tot = cw.reduce((a, b) => a + b, 0);
  const widths = cw.map((w) => (w / tot) * W);
  const row = (cells, bold, shade) => {
    doc.font(bold ? f.bold : f.reg).fontSize(7.5);
    let h = 0; cells.forEach((c, i) => { h = Math.max(h, doc.heightOfString(String(c ?? ''), { width: widths[i] - 4 })); });
    if (doc.y + h + 6 > doc.page.height - 40) { doc.addPage(); row(columns.map((c) => c.label), true, true); }
    const y = doc.y; if (shade) doc.rect(X, y - 1, W, h + 4).fill('#eef2f6');
    doc.fillColor('#111'); let x = X;
    cells.forEach((c, i) => { doc.text(String(c ?? ''), x + 2, y + 1, { width: widths[i] - 4, align: columns[i].align || 'left' }); x += widths[i]; });
    doc.y = y + h + 4;
  };
  row(columns.map((c) => c.label), true, true);
  rows.forEach((r) => row(columns.map((c) => r[c.key]), false, false));
  if (totals) row(columns.map((c) => (totals[c.key] !== undefined ? totals[c.key] : '')), true, true);
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) { doc.switchToPage(i); doc.font(f.reg).fontSize(7).fillColor('#777').text(`${i + 1} / ${range.count}`, X, doc.page.height - 24, { width: W, align: 'right' }); }
  doc.end();
  return done;
}
module.exports = { renderReceipt, renderTable, pickFonts, hasHindiFont, rs };
