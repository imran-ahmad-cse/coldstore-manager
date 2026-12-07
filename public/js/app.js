/* Smart ColdStore ERP - vanilla JS (no inline scripts: strict CSP) */
(function () {
  'use strict';
  var I = {}; try { I = JSON.parse(document.getElementById('i18n-data').textContent); } catch (e) { I = { lg: {} }; }
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function fmtINR(n) { return '\u20B9' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

  /* ---------- navigation ---------- */
  var sb = $('#sidebar');
  if (sb && window.bootstrap) {
    $$('.nav-link-item', sb).forEach(function (a) { a.addEventListener('click', function () { var oc = window.bootstrap.Offcanvas.getInstance(sb); if (oc && window.innerWidth < 992) oc.hide(); }); });
  }
  var col = $('#sidebarCollapse');
  if (col) { if (store('sidebarCollapsed') === '1') document.body.classList.add('sidebar-collapsed'); col.addEventListener('click', function () { var c = document.body.classList.toggle('sidebar-collapsed'); store('sidebarCollapsed', c ? '1' : '0'); }); }

  /* ---------- generic helpers ---------- */
  $$('[data-autosubmit]').forEach(function (s) { s.addEventListener('change', function () { s.form.submit(); }); });
  $$('[data-print]').forEach(function (b) { b.addEventListener('click', function () { window.print(); }); });
  document.addEventListener('click', function (e) { var b = e.target.closest('[data-confirm]'); if (b && !window.confirm(b.getAttribute('data-confirm'))) { e.preventDefault(); e.stopPropagation(); } }, true);
  $$('form[data-confirm-submit]').forEach(function (f) { f.addEventListener('submit', function (e) { if (!window.confirm(f.getAttribute('data-confirm-submit'))) { e.preventDefault(); e.stopImmediatePropagation(); } }); });
  // prevent duplicate submissions + loading state
  $$('form[data-once]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      if (e.defaultPrevented) return;
      if (f.dataset.submitting === '1') { e.preventDefault(); return; }
      f.dataset.submitting = '1';
      $$('button[type=submit],button:not([type])', f).forEach(function (b) { if (b.closest('[data-confirm-skip]')) return; b.classList.add('loading'); var sp = el('span', 'spinner-inline'); b.insertBefore(sp, b.firstChild); });
    });
  });
  window.addEventListener('pageshow', function (e) { if (e.persisted) { $$('form[data-once]').forEach(function (f) { f.dataset.submitting = '0'; $$('.spinner-inline', f).forEach(function (s) { s.remove(); }); $$('.loading', f).forEach(function (b) { b.classList.remove('loading'); }); }); } });

  /* ---------- seasons: extra charge rows ---------- */
  var add = $('#addExtra'), tpl = $('#extraTpl'), rows = $('#extraRows');
  if (add && tpl && rows) add.addEventListener('click', function () { rows.appendChild(tpl.content.cloneNode(true)); });
  document.addEventListener('click', function (e) { var r = e.target.closest('[data-remove-row]'); if (r) r.closest('.extra-row').remove(); });

  /* ---------- arrival: net weight ---------- */
  $$('[data-weights]').forEach(function (box) {
    var g = $('[data-gross]', box), t = $('[data-tare]', box), n = $('[data-net]', box);
    function calc() { var v = (parseFloat(g.value) || 0) - (parseFloat(t.value) || 0); n.textContent = v > 0 ? v.toFixed(2) : '0'; n.classList.toggle('text-danger', v <= 0 && (g.value !== '')); }
    g.addEventListener('input', calc); t.addEventListener('input', calc); calc();
  });

  /* ---------- farmer picker ---------- */
  function api(url) { return fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' } }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); }); }
  $$('[data-picker]').forEach(function (box) {
    var input = $('[data-picker-input]', box), hid = $('[data-picker-id]', box), list = $('[data-picker-results]', box), timer;
    function close() { list.hidden = true; list.textContent = ''; }
    function choose(f) { hid.value = f.id; input.value = f.name + ' (' + f.farmerId + ') - ' + f.village; close(); input.classList.remove('is-invalid'); var form = box.closest('form') || document; form.dispatchEvent(new CustomEvent('farmer:change', { bubbles: true })); }
    input.addEventListener('input', function () {
      if (hid.value) { hid.value = ''; (box.closest('form') || document).dispatchEvent(new CustomEvent('farmer:change', { bubbles: true })); }
      clearTimeout(timer); var q = input.value.trim(); if (!q) { close(); return; }
      timer = setTimeout(function () {
        api('/api/farmers/search?q=' + encodeURIComponent(q)).then(function (rows) {
          list.textContent = ''; if (!rows.length) { var n = el('div', 'list-group-item text-muted', I.noResults); list.appendChild(n); list.hidden = false; return; }
          rows.forEach(function (f) { var b = el('button', 'list-group-item list-group-item-action'); b.type = 'button'; b.appendChild(el('div', 'fw-semibold', f.name + ' - ' + f.farmerId)); b.appendChild(el('small', 'text-muted', [f.fatherName, f.village, f.mobile].filter(Boolean).join(' \u00B7 '))); b.addEventListener('click', function () { choose(f); }); list.appendChild(b); });
          list.hidden = false;
        }).catch(function () { close(); });
      }, 220);
    });
    document.addEventListener('click', function (e) { if (!box.contains(e.target)) close(); });
  });

  /* ---------- position-aware forms ---------- */
  function ctx(form) { var f = $('[data-picker-id]', form), s = $('[data-season]', form); return { farmer: f && f.value, season: s && s.value }; }
  function onChange(form, fn) { form.addEventListener('farmer:change', fn); var s = $('[data-season]', form); if (s) s.addEventListener('change', fn); }
  function fetchPos(form) { var c = ctx(form); if (!c.farmer || !c.season) return Promise.resolve(null); return api('/api/farmers/' + c.farmer + '/position?season=' + c.season).catch(function () { return null; }); }

  // deposit
  $$('form[data-position-form]').forEach(function (form) {
    var sel = $('[data-arrival-select]', form), hint = $('[data-arrival-hint]', form), bags = $('[data-bags]', form), weight = $('[data-weight]', form);
    function fillFromArrival() {
      var o = sel.options[sel.selectedIndex]; hint.textContent = '';
      if (o && o.value) { var left = o.getAttribute('data-left'); bags.value = left; var w = (parseFloat(o.getAttribute('data-weight')) / parseFloat(o.getAttribute('data-bags'))) * left; if (w) weight.value = w.toFixed(2); hint.textContent = I.left + ': ' + left; }
    }
    sel.addEventListener('change', fillFromArrival);
    onChange(form, function () {
      var keep = sel.value;
      fetchPos(form).then(function (p) {
        sel.textContent = ''; var o0 = el('option', '', ''); o0.value = ''; o0.textContent = '-'; sel.appendChild(o0);
        if (!p) return;
        p.arrivals.forEach(function (a) { var o = el('option', '', a.receiptNo + ' (' + a.remaining + ' ' + I.bags + ')'); o.value = a.id; o.setAttribute('data-left', a.remaining); o.setAttribute('data-weight', a.weight); o.setAttribute('data-bags', a.bags); if (a.id === keep) o.selected = true; sel.appendChild(o); });
      });
    });
    // chamber -> stack filter
    var cs = $('[data-chamber-select]', form), ss = $('[data-stack-select]', form);
    if (cs && ss) {
      var all = $$('option', ss).map(function (o) { return { value: o.value, text: o.textContent, chamber: o.getAttribute('data-chamber') }; });
      function rebuild() { var cur = ss.value; ss.textContent = ''; all.forEach(function (o) { if (!o.value || !cs.value || o.chamber === cs.value) { var op = el('option', '', o.text); op.value = o.value; if (o.value === cur) op.selected = true; if (o.chamber) op.setAttribute('data-chamber', o.chamber); ss.appendChild(op); } }); }
      cs.addEventListener('change', rebuild);
      ss.addEventListener('change', function () { var o = ss.options[ss.selectedIndex]; if (o && o.getAttribute('data-chamber') && cs.value !== o.getAttribute('data-chamber')) { cs.value = o.getAttribute('data-chamber'); rebuild(); } });
      rebuild();
    }
  });

  // withdrawal
  $$('form[data-withdrawal-form]').forEach(function (form) {
    var line = $('[data-stack-line]', form), hc = $('[data-wd-chamber]', form), hs = $('[data-wd-stack]', form), info = $('[data-wd-info]', form), bags = $('[data-wd-bags]', form);
    var panel = $('[data-due-panel]', form), dueText = $('[data-due-text]', form), dueOv = $('[data-due-override]', form), dueCf = $('[data-due-confirm]', form);
    var canOverride = form.getAttribute('data-can-override') === '1', pos = null;
    function syncLine() { var o = line.options[line.selectedIndex]; if (o && o.value) { var p = o.value.split('|'); hc.value = p[0]; hs.value = p[1]; bags.max = o.getAttribute('data-bags'); } else { hc.value = ''; hs.value = ''; bags.removeAttribute('max'); } }
    line.addEventListener('change', syncLine);
    function render(p) {
      pos = p; info.hidden = !p; panel.hidden = true; dueOv.hidden = true; dueCf.hidden = true;
      if (!p) return;
      info.className = 'info-panel'; info.textContent = '';
      info.appendChild(el('div', 'fw-bold fs-5', I.available + ': ' + p.available + ' ' + I.bags));
      var r = p.rule || {};
      if (r.mode !== 'off' && p.balance > (r.threshold || 0)) {
        info.classList.add('warn'); info.appendChild(el('div', '', I.dues + ': ' + fmtINR(p.balance)));
        panel.hidden = false; dueText.textContent = I.dues + ': ' + fmtINR(p.balance);
        if (r.mode === 'approval') { if (canOverride) dueOv.hidden = false; else { dueText.textContent += ' - ' + I.approval; info.classList.add('bad'); } } else dueCf.hidden = false;
      }
    }
    function load() {
      var keep = hs.value;
      fetchPos(form).then(function (p) {
        var lines = p ? p.stacks : [];
        line.textContent = ''; var o0 = el('option', '', I.select); o0.value = ''; line.appendChild(o0);
        lines.forEach(function (s) { var o = el('option', '', s.chamberName + ' / ' + s.stackName + ' - ' + s.bags + ' ' + I.bags); o.value = s.chamber + '|' + s.stack; o.setAttribute('data-bags', s.bags); if (s.stack === keep) o.selected = true; line.appendChild(o); });
        if (!keep && lines.length === 1) line.selectedIndex = 1;
        syncLine(); render(p);
      });
    }
    onChange(form, load); if (ctx(form).farmer && ctx(form).season) load(); else syncLine();
  });

  // payment
  $$('form[data-pay-form]').forEach(function (form) {
    var info = $('[data-pay-info]', form), amt = $('[data-pay-amount]', form), bal = null;
    function note() { if (bal === null) return; var a = parseFloat(amt.value) || 0; var n = $('.pay-note', info); if (n) n.remove(); if (a > bal && bal >= 0) { info.appendChild(el('div', 'pay-note small text-warning', I.advance + ': ' + fmtINR(a - bal))); } }
    amt.addEventListener('input', note);
    function load() { fetchPos(form).then(function (p) { if (!p) { info.hidden = true; bal = null; return; } bal = p.balance; info.hidden = false; info.className = 'info-panel' + (p.balance > 0 ? ' warn' : ''); info.textContent = ''; info.appendChild(el('div', 'fw-bold fs-5', I.dues + ': ' + fmtINR(p.balance))); if (p.balance > 0) { var b = el('button', 'btn btn-sm btn-outline-primary mt-2', fmtINR(p.balance)); b.type = 'button'; b.addEventListener('click', function () { amt.value = p.balance.toFixed(2); note(); }); info.appendChild(b); } note(); }); }
    onChange(form, load); if (ctx(form).farmer && ctx(form).season) load();
  });

  /* ---------- multi-step forms on small screens ---------- */
  $$('form[data-stepper]').forEach(function (form) {
    var steps = $$('.form-step', form); if (steps.length < 2) return;
    var nav = $('[data-stepper-nav]', form), prev = $('[data-step-prev]', form), next = $('[data-step-next]', form), submit = $('[data-step-submit]', form), cur = 0;
    var mq = window.matchMedia('(max-width: 767.98px)');
    function show(i) {
      cur = i; steps.forEach(function (s, k) { s.classList.toggle('active', k === i); });
      if (nav) { nav.textContent = ''; steps.forEach(function (s, k) { nav.appendChild(el('div', 'dot' + (k <= i ? ' on' : ''))); }); var t = el('div', 'stepper-title', (i + 1) + '/' + steps.length + ' - ' + (steps[i].getAttribute('data-step-title') || '')); nav.parentNode.insertBefore(t, nav.nextSibling); var old = $$('.stepper-title', form); if (old.length > 1) old[0].remove(); }
      prev.hidden = i === 0; next.hidden = i === steps.length - 1; submit.hidden = i !== steps.length - 1;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    function valid() {
      var ok = true; $$('[required]', steps[cur]).forEach(function (f) { var empty = !String(f.value || '').trim(); var hidden = f.type === 'hidden'; if ((empty && !hidden) ) { f.classList.add('is-invalid'); if (ok) f.focus(); ok = false; } else f.classList.remove('is-invalid'); });
      var pk = $('[data-picker-id]', steps[cur]); if (pk && !pk.value) { var pi = $('[data-picker-input]', steps[cur]); pi.classList.add('is-invalid'); if (ok) pi.focus(); ok = false; }
      return ok;
    }
    function activate() {
      if (mq.matches) { form.classList.add('js-stepper'); var bad = steps.findIndex(function (s) { return s.querySelector('.is-invalid'); }); show(bad >= 0 ? bad : 0); }
      else { form.classList.remove('js-stepper'); steps.forEach(function (s) { s.classList.remove('active'); }); submit.hidden = false; }
    }
    next.addEventListener('click', function () { if (valid()) show(cur + 1); });
    prev.addEventListener('click', function () { show(cur - 1); });
    form.addEventListener('keydown', function (e) { if (e.key === 'Enter' && mq.matches && cur < steps.length - 1 && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); if (valid()) show(cur + 1); } });
    if (mq.addEventListener) mq.addEventListener('change', activate); activate();
  });

  /* ---------- client-side image compression (saves mobile data) ---------- */
  $$('input[type=file][data-compress]').forEach(function (inp) {
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0]; if (!f || !/^image\/(jpeg|png|webp)$/.test(f.type) || f.size < 300 * 1024 || !window.DataTransfer) return;
      var img = new Image(), url = URL.createObjectURL(f);
      img.onload = function () {
        var max = 1280, sc = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        var type = f.type === 'image/png' ? 'image/png' : 'image/jpeg';
        c.toBlob(function (b) { if (!b || b.size >= f.size) return; var dt = new DataTransfer(); dt.items.add(new File([b], f.name.replace(/\.\w+$/, '') + (type === 'image/png' ? '.png' : '.jpg'), { type: type })); inp.files = dt.files; }, type, 0.8);
      };
      img.onerror = function () { URL.revokeObjectURL(url); }; img.src = url;
    });
  });

  /* ---------- charts ---------- */
  var cd = document.getElementById('chart-data');
  if (cd && window.Chart) {
    var D = JSON.parse(cd.textContent), L = I.lg || {}, NAVY = '#0b2a4a', GREEN = '#1b7f4b', ORANGE = '#d9822b', RED = '#c0392b';
    Chart.defaults.font.family = "'Noto Sans','Noto Sans Devanagari',sans-serif"; Chart.defaults.maintainAspectRatio = false;
    var mk = function (name, cfg) { var c = document.querySelector('[data-chart="' + name + '"]'); if (c) new Chart(c, cfg); };
    mk('flow', { type: 'bar', data: { labels: D.months, datasets: [{ label: L.arr, data: D.arrivals, backgroundColor: NAVY }, { label: L.wd, data: D.withdrawals, backgroundColor: ORANGE }] }, options: { scales: { y: { beginAtZero: true } } } });
    mk('money', { type: 'line', data: { labels: D.months, datasets: [{ label: L.rev, data: D.revenue, borderColor: NAVY, backgroundColor: NAVY, tension: .25 }, { label: L.col, data: D.collections, borderColor: GREEN, backgroundColor: GREEN, tension: .25 }] }, options: { scales: { y: { beginAtZero: true } } } });
    mk('util', { type: 'bar', data: { labels: D.chambers.map(function (c) { return c.name; }), datasets: [{ label: L.used, data: D.chambers.map(function (c) { return c.used; }), backgroundColor: GREEN }, { label: L.cap, data: D.chambers.map(function (c) { return c.capacity; }), backgroundColor: '#cfd8e3' }] }, options: { indexAxis: 'y', scales: { x: { beginAtZero: true } } } });
    mk('out', { type: 'bar', data: { labels: D.outstanding.map(function (o) { return o.name; }), datasets: [{ label: L.amt, data: D.outstanding.map(function (o) { return o.amount; }), backgroundColor: RED }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true } } } });
  }
  var td = document.getElementById('temp-data');
  if (td && window.Chart) {
    var T = JSON.parse(td.textContent), c2 = document.querySelector('[data-chart="temp"]'); Chart.defaults.maintainAspectRatio = false;
    if (c2) new Chart(c2, { type: 'line', data: { labels: T.labels, datasets: [{ label: (I.lg || {}).temp, data: T.values, borderColor: '#0b2a4a', pointBackgroundColor: T.values.map(function (v) { return v < T.min || v > T.max ? '#c0392b' : '#1b7f4b'; }), tension: .2 }, { label: 'min', data: T.labels.map(function () { return T.min; }), borderColor: '#d9822b', borderDash: [5, 5], pointRadius: 0 }, { label: 'max', data: T.labels.map(function () { return T.max; }), borderColor: '#d9822b', borderDash: [5, 5], pointRadius: 0 }] } });
  }

  /* ---------- theme-aware charts ---------- */
  if (window.Chart) { var dark = document.documentElement.getAttribute('data-bs-theme') === 'dark'; Chart.defaults.color = dark ? '#c3ccd6' : '#4a5a6a'; Chart.defaults.borderColor = dark ? 'rgba(255,255,255,.1)' : 'rgba(0,0,0,.08)'; }

  /* ---------- chamber layout: 2D / 3D, farmer search, stack panel ---------- */
  var mapRoot = document.querySelector('[data-map]');
  if (mapRoot) {
    var MD = {}; try { MD = JSON.parse(document.getElementById('map-data').textContent); } catch (e) { MD = { stacks: {}, l: {} }; }
    var L = MD.l || {};
    function setView(v) { mapRoot.setAttribute('data-view', v); $$('[data-view-btn]').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-view-btn') === v); }); store('mapView', v); }
    $$('[data-view-btn]').forEach(function (b) { b.addEventListener('click', function () { setView(b.getAttribute('data-view-btn')); }); });
    setView(store('mapView') === '3d' ? '3d' : '2d');
    var rz = $('[data-rot-z]'), rx = $('[data-rot-x]');
    function rot() { $$('.view-3d').forEach(function (v) { v.style.setProperty('--rz', rz.value + 'deg'); v.style.setProperty('--rx', rx.value + 'deg'); }); }
    if (rz && rx) { rz.addEventListener('input', rot); rx.addEventListener('input', rot); rot(); }

    // find a farmer's potatoes: highlight every stack that holds them
    var search = $('[data-map-search]'), sres = $('[data-map-search-result]');
    if (search) search.addEventListener('input', function () {
      var q = search.value.trim().toLowerCase(), n = 0;
      $$('.stack-tile,.cube', mapRoot).forEach(function (t) { var hit = q && (t.getAttribute('data-search') || '').indexOf(q) >= 0; t.classList.toggle('match', !!hit); t.classList.toggle('dim', !!q && !hit); if (hit && t.classList.contains('stack-tile')) n++; });
      sres.textContent = q ? (n ? n + ' ' + MD.matches : MD.noMatch) : '';
    });

    var panelEl = document.getElementById('stackPanel'), panel = panelEl && window.bootstrap ? window.bootstrap.Offcanvas.getOrCreateInstance(panelEl) : null;
    function stat(label, val) { var c = el('div', 'col-4'), d = el('div', 'panel-stat'); d.appendChild(el('b', '', String(val))); d.appendChild(el('small', '', label)); c.appendChild(d); return c; }
    function openStack(id) {
      var s = MD.stacks[id]; if (!s || !panel) return;
      $('#stackPanelTitle').textContent = s.name; $('[data-panel-sub]', panelEl).textContent = L.chamber + ': ' + s.chamberName;
      var st = $('[data-panel-stats]', panelEl); st.textContent = ''; st.appendChild(stat(L.capacity, s.capacity)); st.appendChild(stat(L.stored, s.used)); st.appendChild(stat(L.free, s.free));
      var bar = $('[data-panel-bar]', panelEl), pct = s.capacity ? Math.min(100, Math.round(s.used / s.capacity * 100)) : 0; bar.style.width = pct + '%'; bar.className = 'progress-bar ' + (pct >= 95 ? 'bg-danger' : pct >= 80 ? 'bg-warning' : 'bg-success');
      var fl = $('[data-panel-farmers]', panelEl); fl.textContent = '';
      if (!s.farmers.length) fl.appendChild(el('div', 'list-group-item text-muted', MD.empty));
      s.farmers.forEach(function (f) { var a = el('a', 'list-group-item list-group-item-action d-flex justify-content-between align-items-center'); a.href = '/farmers/' + f.id; var left = el('div'); left.appendChild(el('div', 'fw-semibold', f.name)); left.appendChild(el('small', 'text-muted', [f.code, f.village, f.season].filter(Boolean).join(' \u00B7 '))); a.appendChild(left); a.appendChild(el('span', 'badge text-bg-primary fs-6', f.bags + ' ' + L.bags)); fl.appendChild(a); });
      var ac = $('[data-panel-actions]', panelEl); ac.textContent = '';
      if (MD.canDeposit && s.active && s.free > 0) { var d = el('a', 'btn btn-success btn-lg', L.deposit); d.href = '/deposits/new?stack=' + id; ac.appendChild(d); }
      if (MD.canManage) {
        var e = el('a', 'btn btn-outline-primary btn-lg', L.edit); e.href = '/stock/stacks/' + id + '/edit'; ac.appendChild(e);
        if (!s.used) { var f = document.createElement('form'); f.method = 'post'; f.action = '/stock/stack/' + id + '/toggle'; var h = document.createElement('input'); h.type = 'hidden'; h.name = '_csrf'; h.value = MD.csrf; f.appendChild(h); var b = el('button', 'btn btn-outline-' + (s.active ? 'danger' : 'success') + ' btn-lg w-100', s.active ? L.block : L.unblock); b.type = 'submit'; b.addEventListener('click', function (ev) { if (s.active && !window.confirm(L.confirm)) ev.preventDefault(); }); f.appendChild(b); ac.appendChild(f); }
      }
      panel.show();
    }
    mapRoot.addEventListener('click', function (e) { var t = e.target.closest('[data-stack]'); if (t) openStack(t.getAttribute('data-stack')); });
    mapRoot.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('cube')) { e.preventDefault(); openStack(e.target.getAttribute('data-stack')); } });
  }

  /* ---------- deposit: live charge preview, optional charges, custom charges ---------- */
  $$('form[data-charges-form]').forEach(function (form) {
    var RT = {}; try { RT = JSON.parse(document.getElementById('rates-data').textContent); } catch (e) { RT = {}; }
    var season = $('[data-season]', form), bags = $('[data-bags]', form), rent = $('[data-rent]', form), lines = $('[data-preview-lines]', form), total = $('[data-preview-total]', form);
    var optWrap = $('[data-opt-wrap]', form), optList = $('[data-opt-list]', form), canCustom = form.getAttribute('data-can-custom') === '1';
    var selected = []; try { selected = JSON.parse(optList ? optList.getAttribute('data-selected') : '[]').map(Number); } catch (e) { selected = []; }
    function buildOpt() {
      if (!optList) return; var r = RT[season.value]; optList.textContent = ''; var any = false;
      if (r) r.extras.forEach(function (x, i) { if (x.auto) return; any = true; var w = el('div', 'form-check'); var c = document.createElement('input'); c.type = 'checkbox'; c.className = 'form-check-input'; c.name = 'optional'; c.value = i; c.id = 'opt' + i; c.checked = selected.indexOf(i) >= 0; c.addEventListener('change', calc); var lb = el('label', 'form-check-label', x.name + ' - ' + fmtINR(x.rate) + (x.type === 'fixed' ? '' : ' / ' + I.bags)); lb.htmlFor = c.id; w.appendChild(c); w.appendChild(lb); optList.appendChild(w); });
      optWrap.hidden = !any;
    }
    function calc() {
      var r = RT[season.value], n = parseInt(bags.value, 10) || 0; lines.textContent = ''; var sum = 0;
      function add(label, amt, detail) { if (!(amt > 0)) return; sum += amt; var d = el('div', 'd-flex justify-content-between'); d.appendChild(el('span', '', label + (detail ? ' (' + detail + ')' : ''))); d.appendChild(el('span', '', fmtINR(amt))); lines.appendChild(d); }
      if (r) {
        var rr = rent && rent.value !== '' ? parseFloat(rent.value) || 0 : r.storage;
        add(I.lg.storage, n * rr, n + ' \u00D7 ' + fmtINR(rr)); add(I.lg.handling, n * r.handling, n + ' \u00D7 ' + fmtINR(r.handling)); add(I.lg.loading, n * r.loading, n + ' \u00D7 ' + fmtINR(r.loading));
        r.extras.forEach(function (x, i) { var on = x.auto || (optList && optList.querySelector('input[value="' + i + '"]') && optList.querySelector('input[value="' + i + '"]').checked); if (!on) return; add(x.name, x.type === 'fixed' ? x.rate : n * x.rate, x.type === 'fixed' ? '' : n + ' \u00D7 ' + fmtINR(x.rate)); });
        if (rent && rent.placeholder !== fmtINR(r.storage)) rent.placeholder = String(r.storage);
      }
      if (canCustom) $$('.cc-row', form).forEach(function (row) { var nm = $('input[name=ccName]', row).value.trim(), am = parseFloat($('input[name=ccAmount]', row).value) || 0; if (nm) add(nm, am, ''); });
      total.textContent = I.lg.totalCharges + ': ' + fmtINR(sum);
    }
    [season, bags, rent].forEach(function (x) { if (x) x.addEventListener('input', function () { if (x === season) buildOpt(); calc(); }); });
    if (season) season.addEventListener('change', function () { buildOpt(); calc(); });
    var addCc = $('#addCc'), tplCc = $('#ccTpl'), rowsCc = $('#ccRows');
    if (addCc) addCc.addEventListener('click', function () { rowsCc.appendChild(tplCc.content.cloneNode(true)); });
    form.addEventListener('input', function (e) { if (e.target.closest('.cc-row')) calc(); });
    form.addEventListener('click', function (e) { var b = e.target.closest('[data-remove-cc]'); if (b) { b.closest('.cc-row').remove(); calc(); } });
    buildOpt(); calc();
  });

})();
