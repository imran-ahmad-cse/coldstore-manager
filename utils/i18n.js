const path = require('path');
const dict = { en: require('../locales/en.json'), hi: require('../locales/hi.json') };
const LANGS = ['en', 'hi'];
function makeT(lang) {
  const l = LANGS.includes(lang) ? lang : 'en';
  return function t(key, params) {
    let s = (dict[l] && dict[l][key]) || dict.en[key] || key;
    if (params) s = s.replace(/\{(\w+)\}/g, (m, k) => (params[k] !== undefined ? params[k] : m));
    return s;
  };
}
module.exports = { makeT, LANGS, dict };
