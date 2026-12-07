const { esc } = require('./helpers');
// Server-side form field renderer: consistent, touch-friendly Bootstrap markup with preserved values and error messages.
function makeField(ctx) {
  const { t, values = {}, errors = {} } = ctx;
  return function field(f) {
    const id = 'f_' + f.name.replace(/[^\w]/g, '_');
    let val = f.value !== undefined ? f.value : values[f.name];
    if (val === undefined || val === null) val = '';
    const err = errors[f.name];
    const col = f.col || 'col-12 col-md-6';
    const label = f.rawLabel || (f.label ? t(f.label) : '');
    const req = f.required ? ' required' : '';
    const ph = f.placeholder ? ` placeholder="${esc(f.placeholderRaw ? f.placeholder : t(f.placeholder))}"` : '';
    const attrs = Object.entries(f.attrs || {}).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
    const cls = 'form-control form-control-lg' + (err ? ' is-invalid' : '');
    let input;
    if (f.type === 'hidden') return `<input type="hidden" name="${esc(f.name)}" value="${esc(val)}">`;
    if (f.type === 'select') {
      const opts = (f.options || []).map((o) => `<option value="${esc(o.value)}"${String(o.value) === String(val) ? ' selected' : ''}${o.attrs ? Object.entries(o.attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join('') : ''}>${esc(o.label)}</option>`).join('');
      input = `<select class="form-select form-select-lg${err ? ' is-invalid' : ''}" id="${id}" name="${esc(f.name)}"${req}${attrs}><option value="">${esc(t('common.select'))}</option>${opts}</select>`;
    } else if (f.type === 'textarea') {
      input = `<textarea class="${cls}" id="${id}" name="${esc(f.name)}" rows="${f.rows || 2}"${req}${ph}${attrs}>${esc(val)}</textarea>`;
    } else if (f.type === 'checkbox') {
      return `<div class="${f.col || 'col-12'}"><div class="form-check form-switch my-2"><input class="form-check-input" type="checkbox" role="switch" id="${id}" name="${esc(f.name)}" value="1"${val && val !== '0' ? ' checked' : ''}${attrs}><label class="form-check-label" for="${id}">${esc(label)}</label></div></div>`;
    } else {
      let type = f.type || 'text'; let extra = '';
      if (type === 'tel') extra = ' inputmode="numeric" pattern="[0-9]*" maxlength="' + (f.maxlength || 10) + '" autocomplete="tel"';
      else if (type === 'number') extra = ` inputmode="${f.step && f.step !== 'any' && Number(f.step) >= 1 ? 'numeric' : 'decimal'}" step="${f.step || 'any'}"${f.min !== undefined ? ` min="${f.min}"` : ''}${f.max !== undefined ? ` max="${f.max}"` : ''}`;
      else if (type === 'file') extra = `${f.accept ? ` accept="${f.accept}"` : ''}${f.capture ? ` capture="${f.capture}"` : ''}`;
      input = `<input class="${cls}" type="${type}" id="${id}" name="${esc(f.name)}"${type === 'file' || type === 'password' ? '' : ` value="${esc(val)}"`}${req}${ph}${extra}${attrs}>`;
    }
    return `<div class="${col}"><label class="form-label fw-semibold" for="${id}">${esc(label)}${f.required ? ' <span class="text-danger">*</span>' : ''}</label>${input}` +
      `${err ? `<div class="invalid-feedback d-block">${esc(err)}</div>` : ''}${f.help ? `<div class="form-text">${esc(f.helpRaw ? f.help : t(f.help))}</div>` : ''}</div>`;
  };
}
module.exports = { makeField };
