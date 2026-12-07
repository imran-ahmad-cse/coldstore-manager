const crypto = require('crypto');
const { makeT } = require('../utils/i18n');
const dates = require('../utils/dates');
const h = require('../utils/helpers');
const { makeField } = require('../utils/forms');
const { Setting } = require('../models');

module.exports = async function locals(req, res, next) {
  try {
    const settings = await Setting.get();
    const lang = (req.session && req.session.lang) || (req.user && req.user.language) || settings.defaultLanguage || 'en';
    const t = makeT(lang);
    const theme = (req.session && req.session.theme) || (req.user && req.user.theme) || 'light';
    Object.assign(res.locals, {
      settings, lang, theme, t, req, currentPath: req.path, title: '', values: {}, errors: {}, duplicate: null,
      fmtDate: dates.fmtDate, fmtDateTime: dates.fmtDateTime, toInputDate: dates.toInputDate, toInputDateTime: dates.toInputDateTime,
      rupee: h.rupee, int: h.int, esc: h.esc, maskName: h.maskName,
      newKey: () => crypto.randomBytes(16).toString('hex'), // one-time form token: blocks duplicate submissions
      pageUrl: (n) => '?' + new URLSearchParams({ ...req.query, page: n }).toString(),
      query: req.query
    });
    req.t = t; req.lang = lang; req.settings = settings;
    req.flash = (type, key, params) => { req.session.flash = { type, message: t(key, params) }; };
    if (req.session && req.session.flash) { res.locals.flash = req.session.flash; delete req.session.flash; } else res.locals.flash = null;
    const origRender = res.render.bind(res);
    res.render = (view, options, cb) => {
      if (typeof options === 'function') { cb = options; options = {}; }
      options = options || {};
      const merged = { ...res.locals, ...options };
      if (res.locals.flashNow) merged.flash = res.locals.flashNow;
      merged.field = makeField(merged);
      return origRender(view, { ...options, flash: merged.flash, field: merged.field }, cb);
    };
    next();
  } catch (e) { next(e); }
};
