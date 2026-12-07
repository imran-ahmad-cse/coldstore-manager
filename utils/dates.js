// All business dates are interpreted in Indian Standard Time (IST, +05:30).
const TZ = 'Asia/Kolkata';
const dFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' });
const dtFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
const pFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const valid = (d) => d && !isNaN(new Date(d).getTime());
const fmtDate = (d) => (valid(d) ? dFmt.format(new Date(d)) : '');
const fmtDateTime = (d) => (valid(d) ? dtFmt.format(new Date(d)).replace(/\bam\b/, 'AM').replace(/\bpm\b/, 'PM') : '');
function parts(d) {
  const o = {}; pFmt.formatToParts(new Date(d)).forEach((p) => { o[p.type] = p.value; }); return o;
}
function toInputDate(d = new Date()) { if (!valid(d)) return ''; const p = parts(d); return `${p.year}-${p.month}-${p.day}`; }
function toInputDateTime(d = new Date()) { if (!valid(d)) return ''; const p = parts(d); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; }
function parseDate(s, { end = false } = {}) {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T${end ? '23:59:59.999' : '00:00:00.000'}+05:30`);
  return valid(d) ? d : null;
}
function parseDateTime(s) {
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return parseDate(s);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return null;
  const d = new Date(`${s}:00+05:30`); return valid(d) ? d : null;
}
const startOfToday = () => parseDate(toInputDate(new Date()));
const endOfToday = () => parseDate(toInputDate(new Date()), { end: true });
module.exports = { TZ, fmtDate, fmtDateTime, toInputDate, toInputDateTime, parseDate, parseDateTime, startOfToday, endOfToday };
