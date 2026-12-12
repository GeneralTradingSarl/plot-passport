/* Plot Passport app: screens, storage and GPS capture. No network requests. */
(function () {
  'use strict';
  const Geo = window.PlotGeo, PP = window.PlotPassport, C = window.PlotCountries;
  const DEMO = document.documentElement.dataset.demo === '1';
  const KEY_REG = 'plotpassport.v1.register';
  const KEY_ID = 'plotpassport.v1.identity';
  const KEY_SET = 'plotpassport.v1.settings';

  /* ------------------------------------------------------------------ */
  /* Storage with an in-memory fallback                                 */
  /* ------------------------------------------------------------------ */
  const store = {
    mem: {},
    ok: (() => { try { localStorage.setItem('pp.t', '1'); localStorage.removeItem('pp.t'); return true; } catch (e) { return false; } })(),
    get(k) { try { if (this.ok) { const v = localStorage.getItem(k); if (v != null) return v; } } catch (e) { } return this.mem[k] == null ? null : this.mem[k]; },
    set(k, v) { this.mem[k] = v; try { if (this.ok) localStorage.setItem(k, v); return true; } catch (e) { toast('This device is out of storage space. Back up your register now.'); return false; } },
    del(k) { delete this.mem[k]; try { if (this.ok) localStorage.removeItem(k); } catch (e) { } }
  };
  function loadJSON(k, fallback) { try { const v = store.get(k); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } }

  let reg = loadJSON(KEY_REG, null) || PP.emptyRegister();
  let identity = loadJSON(KEY_ID, null);
  let settings = Object.assign({ recorder: '', accuracy: 10 }, loadJSON(KEY_SET, {}));
  const saveReg = () => store.set(KEY_REG, JSON.stringify({ format: reg.format, version: reg.version, plots: reg.plots }));
  const saveSettings = () => store.set(KEY_SET, JSON.stringify(settings));
  const by = () => settings.recorder || (identity && identity.name) || '';

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                      */
  /* ------------------------------------------------------------------ */
  const app = document.getElementById('app');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
  const keyOf = (p) => p.localId || p.id;
  const findPlot = (k) => reg.plots.find(p => keyOf(p) === k);
  const fmtDate = (ts) => { if (!ts) return ''; const d = new Date(ts); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
  const fmtTime = (ts) => { if (!ts) return ''; const d = new Date(ts); return fmtDate(ts) + ', ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); };
  const countryName = (cc) => (cc && C.NAMES[cc]) || cc || '';
  const levelPill = { error: 'err', warning: 'warn', info: 'info' };
  const levelWord = { error: 'Must fix', warning: 'Check', info: 'Note' };

  let toastTimer = null;
  function toast(msg) {
    let t = $('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.remove(), 3600);
  }

  // Inside a Claude artifact, files are saved through the page's downloads capability.
  let downloadsApi = null;
  if (window.claude && typeof window.claude.use === 'function') {
    try { window.claude.use('downloads').then(d => { downloadsApi = d; }).catch(() => { }); } catch (e) { }
  }

  function download(name, text, mime) {
    window.__lastDownload = { name, text };
    if (downloadsApi) {
      downloadsApi.save({ filename: name, data: text }).then(() => toast('Saved ' + name)).catch(() => toast('The file was not saved.'));
      return;
    }
    const blob = new Blob([text], { type: mime || 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Saved ' + name);
  }

  const slug = (s) => String(s || 'plot').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'plot';
  const stamp = () => new Date().toISOString().slice(0, 10);

  function readFile(input) {
    return new Promise((resolve, reject) => {
      const f = input.files && input.files[0];
      if (!f) return reject(new Error('No file chosen.'));
      if (f.size > 60 * 1024 * 1024) return reject(new Error('This file is larger than 60 MB.'));
      const r = new FileReader();
      r.onload = () => resolve({ name: f.name, text: String(r.result) });
      r.onerror = () => reject(new Error('The file could not be read.'));
      r.readAsText(f);
    });
  }

  function countryOptions(selected) {
    const codes = Object.keys(C.NAMES).sort((a, b) => C.NAMES[a].localeCompare(C.NAMES[b]));
    const top = ['CI', 'GH', 'CM', 'NG', 'ET', 'UG', 'KE', 'BR', 'CO', 'PE', 'ID', 'VN', 'MY', 'HN'];
    const opt = (c) => `<option value="${c}"${c === selected ? ' selected' : ''}>${esc(C.NAMES[c])} (${c})</option>`;
    return `<option value="">Choose a country</option><optgroup label="Main producing countries">${top.map(opt).join('')}</optgroup><optgroup label="All countries">${codes.map(opt).join('')}</optgroup>`;
  }
  const COMMODITY_OPTIONS = (sel) => ['', 'cocoa', 'coffee', 'oil palm', 'rubber', 'soya', 'cattle', 'wood', 'other']
    .map(c => `<option value="${c}"${c === (sel || '') ? ' selected' : ''}>${c ? c[0].toUpperCase() + c.slice(1) : 'Choose a crop'}</option>`).join('');

  /* ------------------------------------------------------------------ */
  /* Maps drawn as SVG                                                  */
  /* ------------------------------------------------------------------ */
  function mapSVG(main, opts) {
    opts = opts || {};
    const W = opts.w || 640, H = opts.h || 400, pad = opts.pad != null ? opts.pad : 28;
    const others = (opts.others || []).filter(o => o.geometry);
    const mainGeoms = (Array.isArray(main) ? main : [main]).filter(Boolean);
    const all = mainGeoms.concat(opts.fitOthers ? others.map(o => o.geometry) : []);
    const ps = all.flatMap(g => Geo.allPositions(g)).filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[1]) <= 90 && Math.abs(p[0]) <= 180);
    if (!ps.length) return `<svg class="map" viewBox="0 0 ${W} ${H}" role="img" aria-label="No location"><text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#7b867f" font-size="16">No location yet</text></svg>`;
    let b = [Infinity, Infinity, -Infinity, -Infinity];
    ps.forEach(p => { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); });
    const P = Geo.projector([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]);
    const lo = P.fwd([b[0], b[1]]), hi = P.fwd([b[2], b[3]]);
    let spanX = Math.max(hi[0] - lo[0], 40), spanY = Math.max(hi[1] - lo[1], 40);
    const s = Math.min((W - 2 * pad) / spanX, (H - 2 * pad) / spanY);
    const cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2;
    const xy = (p) => { const m = P.fwd(p); return [(W / 2 + (m[0] - cx) * s).toFixed(1), (H / 2 - (m[1] - cy) * s).toFixed(1)]; };
    const ringPath = (r) => r.map((p, i) => (i ? 'L' : 'M') + xy(p).join(' ')).join(' ') + ' Z';
    const geomSVG = (g, cls) => {
      if (!g) return '';
      if (g.type === 'Point') { const c = xy(g.coordinates); return `<circle cx="${c[0]}" cy="${c[1]}" r="${cls === 'main' ? 9 : 6}" class="${cls}"/>`; }
      if (g.type === 'MultiPoint') return g.coordinates.map(c => { const q = xy(c); return `<circle cx="${q[0]}" cy="${q[1]}" r="7" class="${cls}"/>`; }).join('');
      if (g.type === 'LineString') return `<path d="${g.coordinates.map((p, i) => (i ? 'L' : 'M') + xy(p).join(' ')).join(' ')}" class="${cls} line"/>`;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      return polys.map(poly => `<path d="${poly.map(ringPath).join(' ')}" fill-rule="evenodd" class="${cls}"/>`).join('');
    };
    let out = `<svg class="map" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || 'Plot map')}" xmlns="http://www.w3.org/2000/svg">`;
    out += `<style>.main{fill:rgba(47,107,82,.28);stroke:#1f4d3a;stroke-width:2.5;stroke-linejoin:round}.other{fill:rgba(120,120,110,.14);stroke:#8d8b80;stroke-width:1.4}.line{fill:none}.mark{fill:#b3261e}.vx{fill:#fff;stroke:#1f4d3a;stroke-width:1.5}.lbl{font:12px system-ui,sans-serif;fill:#4b544f}</style>`;
    out += `<rect x="0" y="0" width="${W}" height="${H}" fill="#eef0e6"/>`;
    others.forEach(o => { out += geomSVG(o.geometry, 'other'); });
    others.forEach(o => { if (o.label && o.geometry) { const c = Geo.centroid(o.geometry); if (c) { const q = xy(c); out += `<text x="${q[0]}" y="${q[1]}" text-anchor="middle" class="lbl">${esc(o.label)}</text>`; } } });
    mainGeoms.forEach(g => { out += geomSVG(g, 'main'); });
    if (opts.vertices !== false) {
      mainGeoms.forEach(g => {
        const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
        polys.forEach(poly => { const r = Geo.openRing(poly[0] || []); if (r.length <= 60) r.forEach(p => { const q = xy(p); out += `<circle cx="${q[0]}" cy="${q[1]}" r="3.2" class="vx"/>`; }); });
      });
    }
    (opts.marks || []).forEach(m => { const q = xy(m); out += `<circle cx="${q[0]}" cy="${q[1]}" r="6" class="mark"/><circle cx="${q[0]}" cy="${q[1]}" r="11" fill="none" stroke="#b3261e" stroke-width="1.5"/>`; });
    if (opts.scale !== false) {
      const target = (W * 0.22) / s;
      const nice = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000].reduce((a, v) => (v <= target ? v : a), 5);
      const len = nice * s;
      out += `<g transform="translate(14 ${H - 16})"><rect x="-4" y="-18" width="${(len + 60).toFixed(0)}" height="26" rx="4" fill="rgba(255,255,255,.8)"/><path d="M0 0 H${len.toFixed(1)} M0 -5 V0 M${len.toFixed(1)} -5 V0" stroke="#1c2420" stroke-width="2" fill="none"/><text x="${(len + 6).toFixed(1)}" y="1" class="lbl">${nice >= 1000 ? nice / 1000 + ' km' : nice + ' m'}</text></g>`;
      out += `<g transform="translate(${W - 24} 30)"><path d="M0 -14 L6 4 L0 0 L-6 4 Z" fill="#1c2420"/><text x="0" y="18" text-anchor="middle" class="lbl">N</text></g>`;
    }
    return out + '</svg>';
  }

  /* ------------------------------------------------------------------ */
  /* Shared computations                                                */
  /* ------------------------------------------------------------------ */
  function states() { return reg.plots.map(p => ({ p, st: PP.derivePlot(p) })); }

  function batchIssues(list) {
    const geoPlots = list.map(x => PP.asGeoPlot(x.st));
    return Geo.checkBatch(geoPlots).map(i => Object.assign({}, i, { keys: (i.plots || []).map(n => keyOf(list[n].p)) }));
  }

  function issueCounts(issues) {
    return { error: issues.filter(i => i.level === 'error').length, warning: issues.filter(i => i.level === 'warning').length, info: issues.filter(i => i.level === 'info').length };
  }

  function issuePills(c, disputed) {
    let s = '';
    if (c.error) s += `<span class="pill err">${c.error} to fix</span> `;
    if (c.warning) s += `<span class="pill warn">${c.warning} to check</span> `;
    if (disputed) s += `<span class="pill clay">Disputed</span> `;
    if (!c.error && !c.warning && !disputed) s += `<span class="pill">Ready</span>`;
    return s;
  }

  function issueList(issues, fixAction) {
    if (!issues.length) return '<p class="ok">No problems found.</p>';
    return issues.map((i, n) => `<div class="issue"><span class="pill ${levelPill[i.level]}">${levelWord[i.level]}</span><div class="txt">${esc(i.message)}</div>${i.fix && fixAction ? `<button class="btn small ghost" data-fix="${esc(i.fix)}" data-n="${n}">Fix</button>` : ''}</div>`).join('');
  }

  /** Records a repaired geometry as a new history entry. */
  function applyRepair(p, fixes) {
    const st = PP.derivePlot(p);
    if (!st.geometry) return [];
    const res = Geo.repairPlot(PP.asGeoPlot(st), fixes);
    if (!res.changes.length) return [];
    PP.record(p, 'plot.geometry', { geometry: res.plot.geometry, method: 'repair', changes: res.changes, fixes: st.fixes }, { by: by() });
    return res.changes;
  }

  /* ------------------------------------------------------------------ */
  /* Router                                                             */
  /* ------------------------------------------------------------------ */
  let cleanup = null;
  function route() {
    if (cleanup) { try { cleanup(); } catch (e) { } cleanup = null; }
    const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    const [view, arg, arg2] = h.split('/');
    $$('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === (view || 'home') || (view === 'plot' && a.dataset.tab === 'plots')));
    try {
      switch (view) {
        case '': case undefined: case 'home': return home();
        case 'plots': return plotsView();
        case 'plot': return plotView(arg);
        case 'new': return newView();
        case 'edit': return editView(arg);
        case 'capture': return captureView(arg, arg2);
        case 'coords': return coordsView(arg);
        case 'import': return importView();
        case 'verify': return verifyView();
        case 'export': return exportView();
        case 'settings': return settingsView();
        default: return home();
      }
    } catch (e) {
      console.error(e);
      app.innerHTML = `<div class="banner bad">Something went wrong: ${esc(e.message)}</div><p><a href="#/plots">Back to your plots</a></p>`;
    } finally {
      window.scrollTo && window.scrollTo(0, 0);
    }
  }
  const go = (h) => { if (location.hash === h) route(); else location.hash = h; };

  /* ------------------------------------------------------------------ */
  /* Home                                                               */
  /* ------------------------------------------------------------------ */
  function home() {
    const n = reg.plots.length;
    app.innerHTML = `
      <section class="hero">
        <h1>A record of your farm that you own</h1>
        <p>Map each plot, have your neighbours confirm the boundary, and keep a history that nobody can quietly change. Share it with a cooperative or a buyer when you choose, as a file the EU deforestation rules accept.</p>
        <div class="row">
          <a class="btn" href="#/new">Record a plot</a>
          ${n ? `<a class="btn ghost" href="#/plots">Open your ${n} plot${n > 1 ? 's' : ''}</a>` : `<button class="btn ghost" id="loadSample">Try a sample cooperative</button>`}
          <a class="btn ghost" href="#/import">Check a file</a>
        </div>
      </section>
      <div class="grid3">
        <div class="feature"><b>Works without internet</b>Walk the boundary or stand at each corner with any phone. GPS readings are averaged and their accuracy is kept as evidence.</div>
        <div class="feature"><b>Neighbours confirm it</b>Record which neighbours agree with each side, who disputes it, and who witnessed. Print a certificate they can sign.</div>
        <div class="feature"><b>Cannot be quietly changed</b>Every entry is linked to the one before by a SHA-256 hash. A passport can be signed and checked by anyone, offline.</div>
        <div class="feature"><b>Ready for the EU rules</b>Exports GeoJSON in the exact form the EU Information System accepts from December 30, 2026, after checking the errors that get files rejected.</div>
        <div class="feature"><b>Fixes messy data</b>Import GeoJSON, KML, GPX or CSV from ODK, Kobo or a spreadsheet. Finds crossed boundaries, swapped coordinates, village-centre points and plots mapped twice.</div>
        <div class="feature"><b>The farmer decides</b>Nothing leaves the phone unless you export it. Each sharing consent is written into the plot's history.</div>
      </div>
      <h2>Why it matters</h2>
      <p>Over 1.1 billion people live without secure rights to their land, and most farmland in Sub-Saharan Africa is held under customary rules that are rarely written down. From December 30, 2026, coffee, cocoa, palm oil, rubber, soya, cattle and wood sold into the EU must come with the location of every plot. Farmers without a usable record risk being dropped by buyers. Plot Passport gives them that record for free, in a form they keep.</p>
      <p class="muted small">Plot Passport checks the shape and details of each plot. It does not judge deforestation: for that, open the exported file in <a href="https://whisp.openforis.org/" target="_blank" rel="noopener">FAO Whisp</a>, a free tool that compares plots with satellite data.</p>`;
    const ls = $('#loadSample');
    if (ls) ls.onclick = loadSample;
  }

  function loadSample() {
    const s = window.PlotSamples.buildRegister(PP, by() || 'Demo field officer');
    const r = PP.mergeInto(reg, PP.exportRegister(s));
    saveReg();
    toast('Added ' + r.added.length + ' sample plots');
    go('#/plots');
  }

  /* ------------------------------------------------------------------ */
  /* Register                                                           */
  /* ------------------------------------------------------------------ */
  let filter = '';
  function plotsView() {
    const list = states();
    if (!list.length) {
      app.innerHTML = `<h1>Your plots</h1><div class="card"><p>No plots yet.</p><div class="row"><a class="btn" href="#/new">Record a plot</a><a class="btn ghost" href="#/import">Import a file</a><button class="btn ghost" id="loadSample">Try a sample cooperative</button></div></div>`;
      $('#loadSample').onclick = loadSample;
      return;
    }
    const per = list.map(x => ({ x, issues: PP.checkRecord(x.st) }));
    const batch = batchIssues(list);
    const batchByKey = {};
    batch.forEach(b => b.keys.forEach(k => { (batchByKey[k] = batchByKey[k] || []).push(b); }));
    const ha = list.reduce((s, x) => s + (x.st.geometry && x.st.geometry.type !== 'Point' ? x.st.areaHa : (x.st.declaredArea || 0)), 0);
    const ready = per.filter(o => !issueCounts(o.issues).error).length;
    const disputes = list.filter(x => x.st.neighbours.some(n => n.status === 'disputed')).length;
    const q = filter.toLowerCase();
    const shown = per.filter(o => !q || [o.x.st.name, o.x.st.producer.name, o.x.st.place, o.x.st.id, o.x.st.commodity, countryName(o.x.st.producer.country)].join(' ').toLowerCase().includes(q));
    app.innerHTML = `
      <div class="row"><h1>Your plots</h1><span class="spacer"></span><a class="btn" href="#/new">Record a plot</a></div>
      <div class="stats">
        <div class="stat"><div class="n">${list.length}</div><div class="l">plots</div></div>
        <div class="stat"><div class="n">${(Math.round(ha * 10) / 10).toLocaleString('en-US')}</div><div class="l">hectares</div></div>
        <div class="stat"><div class="n">${ready}</div><div class="l">ready for the EU file</div></div>
        <div class="stat"><div class="n">${list.length - ready}</div><div class="l">need a fix</div></div>
        <div class="stat"><div class="n">${disputes}</div><div class="l">boundary disputes</div></div>
      </div>
      ${batch.length ? `<div class="card"><h3>Across plots</h3>${batch.map(b => `<div class="issue"><span class="pill ${levelPill[b.level]}">${levelWord[b.level]}</span><div class="txt">${esc(b.message)} ${b.keys.map(k => `<a href="#/plot/${encodeURIComponent(k)}">${esc(PP.derivePlot(findPlot(k)).name)}</a>`).join(', ')}</div></div>`).join('')}</div>` : ''}
      <div class="card">
        <div class="row"><input type="search" id="q" placeholder="Search by name, producer, place or ID" value="${esc(filter)}" aria-label="Search plots"></div>
        <ul class="plotlist" id="list">${shown.map(o => {
          const st = o.x.st, c = issueCounts(o.issues.concat(batchByKey[keyOf(o.x.p)] || []));
          const area = st.geometry && st.geometry.type !== 'Point' ? Geo.fmtArea(st.areaHa) : (st.declaredArea != null ? Geo.fmtArea(st.declaredArea) + ' declared' : 'point');
          return `<li data-key="${esc(keyOf(o.x.p))}" tabindex="0"><span class="mini">${mapSVG(st.geometry, { w: 108, h: 108, pad: 10, scale: false, vertices: false, label: st.name })}</span>
            <span class="meta"><b>${esc(st.name)}</b><span class="muted small">${esc([st.producer.name, countryName(st.producer.country), st.commodity, area].filter(Boolean).join(' · '))}</span><br>${o.x.p.conflictOf ? '<span class="pill clay">Conflicting copy</span> ' : ''}${issuePills(c, st.neighbours.some(n => n.status === 'disputed'))}</span></li>`;
        }).join('')}</ul>
        ${shown.length ? '' : '<p class="muted">No plot matches.</p>'}
      </div>
      <div class="card">
        <h3>Do more with the whole register</h3>
        <div class="row">
          <button class="btn ghost" id="fixAll">Fix safe problems in all plots</button>
          <a class="btn" href="#/export">Export the EU file</a>
          <button class="btn ghost" id="csv">Spreadsheet (CSV)</button>
          <button class="btn ghost" id="backup">Back up everything</button>
        </div>
        <p class="muted small">Safe fixes only round, close and tidy boundaries: they never move a plot. Each change is written into the plot's history.</p>
      </div>`;
    const qi = $('#q');
    qi.oninput = () => { filter = qi.value; const pos = qi.selectionStart; plotsView(); const n = $('#q'); n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { } };
    $$('#list li').forEach(li => { const open = () => go('#/plot/' + encodeURIComponent(li.dataset.key)); li.onclick = open; li.onkeydown = (e) => { if (e.key === 'Enter') open(); }; });
    $('#fixAll').onclick = () => {
      let plots = 0, changes = 0;
      reg.plots.forEach(p => { const c = applyRepair(p, ['safe']); if (c.length) { plots++; changes += c.length; } });
      saveReg();
      toast(plots ? `Fixed ${changes} problem${changes > 1 ? 's' : ''} in ${plots} plot${plots > 1 ? 's' : ''}` : 'Nothing to fix safely');
      plotsView();
    };
    $('#csv').onclick = () => download('plot-register-' + stamp() + '.csv', PP.registerCSV(reg.plots), 'text/csv');
    $('#backup').onclick = () => download('plot-register-backup-' + stamp() + '.json', JSON.stringify(PP.exportRegister(reg), null, 1));
  }

  /* ------------------------------------------------------------------ */
  /* EU export                                                          */
  /* ------------------------------------------------------------------ */
  function exportView() {
    const list = states().filter(x => x.st.geometry);
    const draw = () => {
      const names = $('#names') ? $('#names').checked : true;
      const onlyReady = $('#onlyReady') ? $('#onlyReady').checked : true;
      const country = $('#country') ? $('#country').value : '';
      const commodity = $('#commodity') ? $('#commodity').value : '';
      let chosen = list.filter(x => (!country || x.st.producer.country === country) && (!commodity || x.st.commodity === commodity));
      const withIssues = chosen.map(x => ({ x, c: issueCounts(PP.checkRecord(x.st, { multiProducer: true })) }));
      const blocked = withIssues.filter(o => o.c.error);
      if (onlyReady) chosen = withIssues.filter(o => !o.c.error).map(o => o.x);
      const report = Geo.eudrFileReport(chosen.map(x => PP.asGeoPlot(x.st)), { producerNames: names, multiProducer: true });
      $('#summary').innerHTML = `
        <div class="stats">
          <div class="stat"><div class="n">${report.featureCount}</div><div class="l">plots in the file</div></div>
          <div class="stat"><div class="n">${(report.bytes / 1024).toFixed(1)} KB</div><div class="l">of the 25 MB limit</div></div>
          <div class="stat"><div class="n">${blocked.length}</div><div class="l">left out, need a fix</div></div>
        </div>
        ${report.errors ? `<div class="banner bad">${report.errors} problem(s) would get this file rejected. Turn on "Only plots without problems" or fix them first.</div>` : report.featureCount ? '<div class="banner ok">This file passes every check Plot Passport knows for the EU Information System.</div>' : '<div class="banner warn">No plot to export with these choices.</div>'}
        ${blocked.length && onlyReady ? `<p class="small">Left out: ${blocked.map(o => `<a href="#/plot/${encodeURIComponent(keyOf(o.x.p))}">${esc(o.x.st.name)}</a>`).join(', ')}.</p>` : ''}`;
      $('#dl').disabled = !report.featureCount || report.errors > 0 || report.tooBig;
      $('#dl').onclick = () => download('eudr-plots-' + (country ? country.toLowerCase() + '-' : '') + stamp() + '.geojson', report.text, 'application/geo+json');
    };
    const countries = Array.from(new Set(list.map(x => x.st.producer.country).filter(Boolean))).sort();
    const crops = Array.from(new Set(list.map(x => x.st.commodity).filter(Boolean))).sort();
    app.innerHTML = `
      <h1>Export the EU file</h1>
      <p>This GeoJSON file is what an exporter or operator uploads with a due diligence statement in the EU Information System (TRACES). Coordinates are in WGS 84, rounded to 6 decimals, with longitude first and the property names spelled exactly as the system expects.</p>
      <div class="card">
        <div class="two">
          <div><label class="f" for="country">Producer country</label><select id="country"><option value="">All countries</option>${countries.map(c => `<option value="${c}">${esc(countryName(c))}</option>`).join('')}</select></div>
          <div><label class="f" for="commodity">Crop</label><select id="commodity"><option value="">All crops</option>${crops.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select></div>
        </div>
        <p><label><input type="checkbox" id="onlyReady" checked> Only plots without problems</label><br>
        <label><input type="checkbox" id="names" checked> Include producer names</label> <span class="muted small">(needed when one file holds several producers; leave it off if the farmers have not agreed to share their names)</span></p>
      </div>
      <div id="summary"></div>
      <div class="row"><button class="btn" id="dl">Download GeoJSON</button><a class="btn ghost" href="#/plots">Back</a></div>
      <div class="card small">
        <b>Next steps</b>
        <p>To see whether any plot overlaps forest lost after December 31, 2020, open this file in <a href="https://whisp.openforis.org/" target="_blank" rel="noopener">FAO Whisp</a>. Plot Passport does not judge deforestation risk.</p>
        <p>Large and medium operators must comply from December 30, 2026, and micro and small operators from June 30, 2027 (Regulation (EU) 2025/2650).</p>
      </div>`;
    ['country', 'commodity', 'onlyReady', 'names'].forEach(id => { $('#' + id).onchange = draw; });
    draw();
  }

  /* ------------------------------------------------------------------ */
  /* One plot                                                           */
  /* ------------------------------------------------------------------ */
  const EV_LABEL = {
    'plot.create': 'Plot created', 'plot.geometry': 'Location recorded', 'plot.update': 'Details changed',
    'plot.neighbour': 'Neighbour statement', 'plot.witness': 'Witness added', 'plot.consent': 'Sharing consent', 'plot.note': 'Note'
  };
  const METHOD_LABEL = { walk: 'boundary walked with GPS', corners: 'corners visited with GPS', point: 'one GPS point', import: 'imported from a file', manual: 'typed in', repair: 'repaired' };

  function eventText(ev) {
    const d = ev.data || {};
    switch (ev.type) {
      case 'plot.create': return `“${d.name}” for ${d.producer && d.producer.name ? d.producer.name : 'an unnamed producer'}${d.producer && d.producer.country ? ', ' + countryName(d.producer.country) : ''}`;
      case 'plot.geometry': return (d.geometry ? d.geometry.type : '') + ', ' + (METHOD_LABEL[d.method] || d.method) + (d.geometry && d.geometry.type !== 'Point' ? ', ' + Geo.fmtArea(Geo.areaHa(d.geometry)) : '') + (d.changes && d.changes.length ? ': ' + d.changes.join(' ') : '') + (d.source ? ' (' + d.source + ')' : '');
      case 'plot.update': return Object.keys(d).map(k => k === 'producer' ? 'producer ' + d.producer.name + ' ' + d.producer.country : k + ' ' + (d[k] == null ? 'cleared' : d[k])).join(', ');
      case 'plot.neighbour': return `${d.name}${d.side ? ' (' + d.side + ')' : ''} ${d.status === 'agreed' ? 'agrees with' : 'disputes'} the boundary${d.note ? ': ' + d.note : ''}`;
      case 'plot.witness': return `${d.name}${d.role ? ', ' + d.role : ''}${d.statement ? ': ' + d.statement : ''}`;
      case 'plot.consent': return `${d.granted ? 'Shared with' : 'Withdrawn from'} ${d.sharedWith}${d.purpose ? ' for ' + d.purpose : ''}${d.until ? ' until ' + d.until : ''}`;
      case 'plot.note': return d.text;
      default: return '';
    }
  }

  function plotView(k) {
    const p = findPlot(k);
    if (!p) { app.innerHTML = '<div class="banner warn">This plot is not in your register.</div><p><a href="#/plots">Back to your plots</a></p>'; return; }
    const st = PP.derivePlot(p);
    const chain = PP.verifyChain(p);
    const issues = PP.checkRecord(st);
    const all = states();
    const batch = batchIssues(all).filter(b => b.keys.includes(k));
    const near = all.filter(x => keyOf(x.p) !== k && x.st.geometry && st.geometry && Geo.distance(x.st.centroid || [0, 0], st.centroid || [0, 0]) < 1500).map(x => ({ geometry: x.st.geometry, label: x.st.name.split(',')[0] }));
    const marks = issues.flatMap(i => i.at || []);
    const ev = PP.evidenceSummary(st);
    const disputed = st.neighbours.some(n => n.status === 'disputed');
    const safe = issues.some(i => i.fix && Geo.SAFE_FIXES.includes(i.fix));
    app.innerHTML = `
      <p class="small"><a href="#/plots">← All plots</a></p>
      <div class="row"><h1>${esc(st.name)}</h1></div>
      <p>${issuePills(issueCounts(issues.concat(batch)), disputed)} ${p.conflictOf ? '<span class="pill clay">Conflicting copy</span>' : ''} <span class="muted small code">${esc(st.id)}</span></p>
      ${chain.ok ? '' : `<div class="banner bad">This record's history is damaged at entry ${chain.brokenAt}: ${esc(PP.REASONS[chain.reason])}</div>`}
      ${p.conflictOf ? `<div class="banner warn">Another copy of this plot with a different history was imported. Compare the two, then delete the one that is wrong. <button class="btn small ghost" id="keepThis">Keep this one, delete the other</button></div>` : ''}
      ${mapSVG(st.geometry, { others: near, marks, label: 'Map of ' + st.name })}
      <div class="card">
        <dl class="kv">
          <dt>Producer</dt><dd>${esc(st.producer.name || 'Not given')}</dd>
          <dt>Country</dt><dd>${esc(countryName(st.producer.country) || 'Not given')}</dd>
          <dt>Crop</dt><dd>${esc(st.commodity || 'Not given')}</dd>
          <dt>Place</dt><dd>${esc(st.place || 'Not given')}</dd>
          <dt>Area</dt><dd>${st.geometry && st.geometry.type !== 'Point' ? esc(Geo.fmtArea(st.areaHa)) + ' measured' : ''}${st.declaredArea != null ? (st.geometry && st.geometry.type !== 'Point' ? ', ' : '') + esc(Geo.fmtArea(st.declaredArea)) + ' declared' : ''}${!st.geometry || (st.geometry.type === 'Point' && st.declaredArea == null) ? 'Not known' : ''}</dd>
          <dt>Centre</dt><dd class="code">${st.centroid ? st.centroid[1].toFixed(6) + ', ' + st.centroid[0].toFixed(6) : '–'}</dd>
          <dt>Location</dt><dd>${st.method ? esc(METHOD_LABEL[st.method] || st.method) : 'Not recorded'}${st.geometryVersions > 1 ? ` (version ${st.geometryVersions})` : ''}</dd>
          <dt>History code</dt><dd class="code">${esc(PP.fingerprint(st.head))} <span class="muted small">(${st.count} entries)</span></dd>
        </dl>
        <div class="row" style="margin-top:10px">
          <a class="btn small ghost" href="#/edit/${encodeURIComponent(k)}">Edit details</a>
          <a class="btn small ghost" href="#/capture/${encodeURIComponent(k)}/walk">Walk the boundary</a>
          <a class="btn small ghost" href="#/capture/${encodeURIComponent(k)}/corners">Visit corners</a>
          <a class="btn small ghost" href="#/coords/${encodeURIComponent(k)}">Type coordinates</a>
        </div>
      </div>
      <div class="card">
        <div class="row"><h3>Problems</h3><span class="spacer"></span>${safe ? '<button class="btn small" id="fixSafe">Fix all safe problems</button>' : ''}</div>
        <div id="issues">${issueList(issues, true)}</div>
        ${batch.map(b => `<div class="issue"><span class="pill ${levelPill[b.level]}">${levelWord[b.level]}</span><div class="txt">${esc(b.message)} ${b.keys.filter(x => x !== k).map(x => `<a href="#/plot/${encodeURIComponent(x)}">Open the other plot</a>`).join(' ')}</div></div>`).join('')}
      </div>
      <div class="card">
        <h3>Evidence <span class="muted small">(${ev.score} of ${ev.of})</span></h3>
        <ul class="chk">${ev.items.map(i => `<li class="${i.ok ? 'y' : ''}">${esc(i.label)}</li>`).join('')}</ul>
      </div>
      <div class="card">
        <h3>Neighbours</h3>
        ${st.neighbours.length ? `<table class="t"><tr><th>Name</th><th>Side</th><th>Says</th></tr>${st.neighbours.map(n => `<tr><td>${esc(n.name)}</td><td>${esc(n.side || '–')}</td><td>${n.status === 'agreed' ? '<span class="pill">Agrees</span>' : '<span class="pill clay">Disputes</span>'} ${esc(n.note)}</td></tr>`).join('')}</table>` : '<p class="muted">No neighbour has confirmed the boundary yet. Walk it with them, then record what each one says.</p>'}
        <details><summary>Record a neighbour's statement</summary>
          <div class="two">
            <div><label class="f" for="nName">Neighbour's name</label><input type="text" id="nName"></div>
            <div><label class="f" for="nSide">Side of the plot</label><select id="nSide">${PP.SIDES.map(s => `<option value="${s}">${s || 'Not stated'}</option>`).join('')}</select></div>
          </div>
          <label class="f" for="nStatus">What they say</label>
          <select id="nStatus"><option value="agreed">They agree with this boundary</option><option value="disputed">They dispute this boundary</option></select>
          <label class="f" for="nNote">Details (optional)</label><input type="text" id="nNote" placeholder="For example: agrees up to the stream">
          <div class="row" style="margin-top:8px"><button class="btn small" id="addN">Add statement</button></div>
        </details>
      </div>
      <div class="card">
        <h3>Witnesses</h3>
        ${st.witnesses.length ? `<ul class="hist">${st.witnesses.map(w => `<li><span>${esc(w.name)}${w.role ? ', ' + esc(w.role) : ''}${w.statement ? ': ' + esc(w.statement) : ''}</span></li>`).join('')}</ul>` : '<p class="muted">No witness yet. A chief, a land committee member or an extension officer makes the record stronger.</p>'}
        <details><summary>Add a witness</summary>
          <div class="two"><div><label class="f" for="wName">Name</label><input type="text" id="wName"></div><div><label class="f" for="wRole">Role</label><input type="text" id="wRole" placeholder="Village chief, land committee"></div></div>
          <label class="f" for="wSt">Statement (optional)</label><input type="text" id="wSt" placeholder="Present when the boundary was walked">
          <div class="row" style="margin-top:8px"><button class="btn small" id="addW">Add witness</button></div>
        </details>
      </div>
      <div class="card">
        <h3>Who may see this record</h3>
        ${st.consents.length ? `<ul class="hist">${st.consents.map(c => `<li><span>${c.granted ? '<span class="pill">Allowed</span>' : '<span class="pill err">Withdrawn</span>'} ${esc(c.sharedWith)}${c.purpose ? ', for ' + esc(c.purpose) : ''}${c.until ? ', until ' + esc(c.until) : ''}</span></li>`).join('')}</ul>` : '<p class="muted">No sharing recorded. The record stays on this device until you export it.</p>'}
        <details><summary>Record a sharing decision</summary>
          <label class="f" for="cWho">Shared with</label><input type="text" id="cWho" placeholder="Cooperative, exporter or buyer">
          <label class="f" for="cWhy">For what</label><input type="text" id="cWhy" placeholder="EU due diligence">
          <div class="two"><div><label class="f" for="cUntil">Until (optional)</label><input type="text" id="cUntil" placeholder="2027-12-31"></div>
          <div><label class="f" for="cGrant">Decision</label><select id="cGrant"><option value="1">Allow</option><option value="0">Withdraw</option></select></div></div>
          <div class="row" style="margin-top:8px"><button class="btn small" id="addC">Record decision</button></div>
        </details>
      </div>
      <div class="card">
        <h3>Share or print</h3>
        <p class="small muted">${identity ? `Passports are signed as <b>${esc(identity.name)}</b>${identity.organisation ? ', ' + esc(identity.organisation) : ''}, key code <span class="code">${esc(identity.keyId)}</span>.` : `Passports are not signed yet. <a href="#/settings">Create a signing key</a> so others can check who issued them.`}</p>
        <div class="row">
          <button class="btn" id="passport">Export passport</button>
          <button class="btn ghost" id="eu1">EU file for this plot</button>
          <button class="btn ghost" id="certBtn">Print certificate</button>
        </div>
      </div>
      <div class="card">
        <h3>History</h3>
        <ul class="hist">${p.events.slice().reverse().map(e => `<li><span class="seq">#${e.seq}</span><span><b>${esc(EV_LABEL[e.type] || e.type)}</b>: ${esc(eventText(e))}<br><span class="muted small">${esc(fmtTime(e.ts))}${e.by ? ' · by ' + esc(e.by) : ''} · <span class="code">${esc(PP.fingerprint(e.hash))}</span></span></span></li>`).join('')}</ul>
        <details><summary>Add a note</summary><label class="f" for="note">Note</label><input type="text" id="note"><div class="row" style="margin-top:8px"><button class="btn small" id="addNote">Add note</button></div></details>
      </div>
      <div class="row end"><button class="btn danger small" id="del">Delete this plot</button></div>`;

    const act = (fn) => () => { try { fn(); saveReg(); plotView(k); } catch (e) { toast(e.message); } };
    $$('#issues [data-fix]').forEach(b => { b.onclick = act(() => { const c = applyRepair(p, [b.dataset.fix]); toast(c.length ? c.join(' ') : 'Nothing changed'); }); });
    if ($('#fixSafe')) $('#fixSafe').onclick = act(() => { const c = applyRepair(p, ['safe']); toast(c.length ? c.length + ' fix(es) recorded' : 'Nothing changed'); });
    $('#addN').onclick = act(() => { PP.record(p, 'plot.neighbour', { name: $('#nName').value, side: $('#nSide').value, status: $('#nStatus').value, note: $('#nNote').value }, { by: by() }); toast('Statement recorded'); });
    $('#addW').onclick = act(() => { PP.record(p, 'plot.witness', { name: $('#wName').value, role: $('#wRole').value, statement: $('#wSt').value }, { by: by() }); toast('Witness added'); });
    $('#addC').onclick = act(() => {
      const until = $('#cUntil').value.trim();
      if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Error('Write the date as year-month-day, for example 2027-12-31.');
      PP.record(p, 'plot.consent', { sharedWith: $('#cWho').value, purpose: $('#cWhy').value, until, granted: $('#cGrant').value === '1' }, { by: by() }); toast('Decision recorded');
    });
    $('#addNote').onclick = act(() => { PP.record(p, 'plot.note', { text: $('#note').value }, { by: by() }); toast('Note added'); });
    $('#passport').onclick = async () => {
      try {
        const doc = await PP.issuePassport(p, identity);
        download('plot-passport-' + slug(st.name) + '.json', JSON.stringify(doc, null, 1));
      } catch (e) { toast(e.message); }
    };
    $('#eu1').onclick = () => {
      const r = Geo.eudrFileReport([PP.asGeoPlot(st)], { producerNames: true });
      if (r.errors) { toast('Fix the problems marked "Must fix" first.'); return; }
      download('eudr-' + slug(st.name) + '.geojson', r.text, 'application/geo+json');
    };
    $("#certBtn").onclick = () => printCertificate(p);
    const keep = $('#keepThis');
    if (keep) keep.onclick = () => {
      reg.plots = reg.plots.filter(x => !(x.id === p.id && x !== p));
      delete p.conflictOf; delete p.localId;
      saveReg(); toast('Kept this version'); go('#/plot/' + encodeURIComponent(p.id));
    };
    const del = $('#del');
    del.onclick = () => {
      if (del.dataset.armed !== '1') { del.dataset.armed = '1'; del.textContent = 'Tap again to delete for good'; return; }
      reg.plots = reg.plots.filter(x => x !== p); saveReg(); toast('Plot deleted'); go('#/plots');
    };
  }

  /* ------------------------------------------------------------------ */
  /* Certificate                                                        */
  /* ------------------------------------------------------------------ */
  function certificateHTML(p) {
    const st = PP.derivePlot(p);
    const ev = PP.evidenceSummary(st);
    const ring = st.geometry && st.geometry.type === 'Polygon' ? Geo.openRing(st.geometry.coordinates[0]) : st.geometry && st.geometry.type === 'Point' ? [st.geometry.coordinates] : [];
    const corners = ring.length <= 24 ? ring : [];
    const signers = st.neighbours.map(n => n.name + (n.side ? ' (' + n.side + ')' : '')).concat(st.witnesses.map(w => w.name + (w.role ? ', ' + w.role : '')));
    while (signers.length < 4) signers.push('');
    return `<div class="certbox">
      <div class="row"><h1 style="margin:0">Plot Passport</h1><span class="spacer"></span><span class="code">${esc(st.id)}</span></div>
      <p style="margin:2px 0 10px"><b>${esc(st.name)}</b></p>
      ${mapSVG(st.geometry, { w: 640, h: 330 })}
      <div class="two" style="margin-top:10px">
        <dl class="kv">
          <dt>Producer</dt><dd>${esc(st.producer.name)}</dd>
          <dt>Country</dt><dd>${esc(countryName(st.producer.country))}</dd>
          <dt>Crop</dt><dd>${esc(st.commodity)}</dd>
          <dt>Place</dt><dd>${esc(st.place)}</dd>
          <dt>Area</dt><dd>${st.geometry && st.geometry.type !== 'Point' ? esc(Geo.fmtArea(st.areaHa)) : st.declaredArea != null ? esc(Geo.fmtArea(st.declaredArea)) + ' declared' : ''}</dd>
          <dt>Recorded</dt><dd>${esc(fmtDate(st.createdAt))} (${esc(METHOD_LABEL[st.method] || '')})</dd>
        </dl>
        <div>
          <b>Evidence</b>
          <ul class="chk">${ev.items.map(i => `<li class="${i.ok ? 'y' : ''}">${esc(i.label)}</li>`).join('')}</ul>
        </div>
      </div>
      ${corners.length ? `<p class="small"><b>Corners</b> (latitude, longitude, WGS 84): ${corners.map((c, i) => `${i + 1}: ${c[1].toFixed(6)}, ${c[0].toFixed(6)}`).join(' · ')}</p>` : ''}
      ${st.neighbours.length ? `<p class="small"><b>Neighbours</b>: ${st.neighbours.map(n => `${esc(n.name)}${n.side ? ' (' + esc(n.side) + ')' : ''}: ${n.status === 'agreed' ? 'agrees' : 'disputes'}${n.note ? ', ' + esc(n.note) : ''}`).join('; ')}</p>` : ''}
      <p class="small">We, the undersigned, have seen this boundary on the ground. Each person signs only if they agree with it.</p>
      <div class="sigs">${signers.slice(0, 8).map(s => `<div><div class="sigline"></div><span class="small">${esc(s) || 'Name and role'}</span></div>`).join('')}<div><div class="sigline"></div><span class="small">Producer: ${esc(st.producer.name)}</span></div><div><div class="sigline"></div><span class="small">Date</span></div></div>
      <p class="small" style="margin-top:12px">History code <span class="code"><b>${esc(PP.fingerprint(st.head))}</b></span> after ${st.count} entries. Anyone with the passport file can check this code in Plot Passport, offline.</p>
      <p class="notice">This certificate records a farm plot and the people who confirmed its boundary. It is not a land title and does not by itself prove ownership.</p>
    </div>`;
  }

  function printCertificate(p) {
    document.getElementById('cert').innerHTML = certificateHTML(p);
    try { if (typeof window.print === 'function') window.print(); } catch (e) { }
    toast('Use your browser’s print dialog to print or save as PDF');
  }

  /* ------------------------------------------------------------------ */
  /* Create and edit                                                    */
  /* ------------------------------------------------------------------ */
  function detailsForm(v) {
    v = v || {};
    return `
      <label class="f" for="fName">Plot name</label><input type="text" id="fName" value="${esc(v.name)}" placeholder="For example: Ama Kouassi, cocoa near the river">
      <div class="two">
        <div><label class="f" for="fProducer">Producer's name</label><input type="text" id="fProducer" value="${esc(v.producer && v.producer.name)}"></div>
        <div><label class="f" for="fCountry">Country</label><select id="fCountry">${countryOptions(v.producer && v.producer.country)}</select></div>
        <div><label class="f" for="fCommodity">Crop</label><select id="fCommodity">${COMMODITY_OPTIONS(v.commodity)}</select></div>
        <div><label class="f" for="fArea">Area in hectares (if known)</label><input type="number" step="0.01" min="0" id="fArea" value="${v.declaredArea != null ? esc(v.declaredArea) : ''}"></div>
      </div>
      <label class="f" for="fPlace">Village or place</label><input type="text" id="fPlace" value="${esc(v.place)}">`;
  }
  function readDetails() {
    return {
      name: $('#fName').value, producer: { name: $('#fProducer').value, country: $('#fCountry').value },
      commodity: $('#fCommodity').value, place: $('#fPlace').value, declaredArea: $('#fArea').value
    };
  }

  function newView() {
    app.innerHTML = `
      <h1>Record a plot</h1>
      <div class="card">${detailsForm({ producer: { country: lastCountry() } })}</div>
      <h2>How will you record the location?</h2>
      <div class="grid3">
        <button class="feature btn ghost" data-m="walk" style="text-align:left;display:block;height:auto"><b>Walk the boundary</b><span class="muted small">Best evidence. The phone records your track as you walk round the plot.</span></button>
        <button class="feature btn ghost" data-m="corners" style="text-align:left;display:block;height:auto"><b>Stand at each corner</b><span class="muted small">Good for fields with straight sides. Several readings are averaged at each corner.</span></button>
        <button class="feature btn ghost" data-m="point" style="text-align:left;display:block;height:auto"><b>One point in the middle</b><span class="muted small">Allowed by the EU rules for plots up to 4 hectares.</span></button>
        <button class="feature btn ghost" data-m="coords" style="text-align:left;display:block;height:auto"><b>Type coordinates</b><span class="muted small">From a paper form, a GPS unit or a spreadsheet.</span></button>
        <button class="feature btn ghost" data-m="none" style="text-align:left;display:block;height:auto"><b>Save the details only</b><span class="muted small">Add the location later.</span></button>
      </div>`;
    $$('[data-m]').forEach(b => {
      b.onclick = () => {
        try {
          const d = readDetails();
          const p = PP.createPlot(d, { by: by() });
          reg.plots.push(p); saveReg();
          const m = b.dataset.m, k = encodeURIComponent(keyOf(p));
          go(m === 'none' ? '#/plot/' + k : m === 'coords' ? '#/coords/' + k : '#/capture/' + k + '/' + m);
        } catch (e) { toast(e.message); }
      };
    });
  }
  function lastCountry() { const p = reg.plots[reg.plots.length - 1]; return p ? PP.derivePlot(p).producer.country : ''; }

  function editView(k) {
    const p = findPlot(k);
    if (!p) return go('#/plots');
    const st = PP.derivePlot(p);
    app.innerHTML = `<p class="small"><a href="#/plot/${encodeURIComponent(k)}">← Back to the plot</a></p><h1>Edit details</h1><div class="card">${detailsForm(st)}</div>
      <p class="muted small">The old values stay in the history.</p><div class="row"><button class="btn" id="save">Save changes</button></div>`;
    $('#save').onclick = () => {
      try {
        const d = readDetails(), ch = {};
        if (d.name.trim() !== st.name) ch.name = d.name;
        if (d.producer.name.trim() !== st.producer.name || d.producer.country !== st.producer.country) ch.producer = d.producer;
        if (d.commodity !== st.commodity) ch.commodity = d.commodity;
        if (d.place.trim() !== st.place) ch.place = d.place;
        const area = d.declaredArea === '' ? undefined : Number(d.declaredArea);
        if (area !== st.declaredArea) ch.declaredArea = d.declaredArea === '' ? null : d.declaredArea;
        if (!Object.keys(ch).length) { toast('Nothing changed'); return; }
        PP.record(p, 'plot.update', ch, { by: by() }); saveReg(); toast('Saved'); go('#/plot/' + encodeURIComponent(k));
      } catch (e) { toast(e.message); }
    };
  }

  /* ------------------------------------------------------------------ */
  /* GPS capture                                                        */
  /* ------------------------------------------------------------------ */
  /** Real GPS, or a simulated walk in the demo so the screen can be tried on a laptop. */
  function gpsSource(simulate, centre) {
    if (simulate) {
      let id = 0;
      const c = centre || [-5.9468, 6.1286];
      return {
        watch(onFix) {
          let t = 0;
          const P = Geo.projector(c);
          const path = (u) => { // an irregular field of about 1.3 ha walked in 120 steps
            const a = u * 2 * Math.PI, r = 62 + 9 * Math.sin(3 * a) + 5 * Math.cos(5 * a);
            return [r * Math.cos(a) * 1.15, r * Math.sin(a) * 0.9];
          };
          id = setInterval(() => {
            const u = (t % 120) / 120, m = path(u), jitter = () => (Math.random() - 0.5) * 3;
            const ll = P.inv([m[0] + jitter(), m[1] + jitter()]);
            onFix({ lat: ll[1], lon: ll[0], acc: 3 + Math.random() * 4, t: Date.now() });
            t++;
          }, window.__ppFastSim ? 5 : 250);
        },
        stop() { clearInterval(id); }
      };
    }
    let id = null;
    return {
      watch(onFix, onErr) {
        if (!navigator.geolocation) { onErr(new Error('This device or browser has no GPS access.')); return; }
        id = navigator.geolocation.watchPosition(pos => onFix({ lat: pos.coords.latitude, lon: pos.coords.longitude, acc: pos.coords.accuracy, t: pos.timestamp || Date.now() }),
          err => onErr(new Error(err.code === 1 ? 'Location permission was refused. Allow location for this page in your browser settings.' : err.code === 3 ? 'No GPS signal yet. Move into the open and wait a moment.' : 'The GPS position is not available.')),
          { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
      },
      stop() { if (id != null && navigator.geolocation) navigator.geolocation.clearWatch(id); }
    };
  }

  function accClass(acc) { return acc <= settings.accuracy ? 'acc-good' : acc <= settings.accuracy * 2 ? 'acc-ok' : 'acc-bad'; }

  function captureView(k, mode) {
    const p = findPlot(k);
    if (!p) return go('#/plots');
    const st = PP.derivePlot(p);
    mode = ['walk', 'corners', 'point'].includes(mode) ? mode : 'corners';
    const canSim = DEMO || window.__ppForceSim;
    let simulate = false, src = null, last = null, err = null;
    let track = [], corners = [], sampling = null, running = false;
    const titles = { walk: 'Walk the boundary', corners: 'Stand at each corner', point: 'One point in the middle' };
    const help = {
      walk: 'Start at a corner, press Start, then walk slowly all the way round with the phone held up, until you are back where you started. Ask the neighbours to walk with you.',
      corners: 'Go to the first corner and press "Record this corner". Wait for the readings, then go to the next corner, walking round the plot in order.',
      point: 'Stand near the middle of the plot and press "Record point".'
    };
    app.innerHTML = `
      <p class="small"><a href="#/plot/${encodeURIComponent(k)}">← ${esc(st.name)}</a></p>
      <h1>${titles[mode]}</h1>
      <p>${help[mode]}</p>
      <div class="card">
        <div class="row"><div><div class="muted small">GPS accuracy</div><div class="live" id="acc">–</div></div><span class="spacer"></span><div class="small muted" id="gpsMsg">Waiting for GPS…</div></div>
        <p class="small muted">Aim for ${settings.accuracy} m or better. Accuracy is worse under trees: wait in a gap if you can.</p>
        ${canSim ? '<label class="small"><input type="checkbox" id="sim"> Simulate GPS (demo on a computer)</label>' : ''}
      </div>
      <div class="card" id="panel"></div>
      <div id="preview"></div>
      <div class="row" id="actions"></div>`;
    const accEl = $('#acc'), msgEl = $('#gpsMsg');
    const onFix = (f) => {
      last = f; err = null;
      accEl.textContent = Math.round(f.acc) + ' m'; accEl.className = 'live ' + accClass(f.acc);
      msgEl.textContent = f.lat.toFixed(6) + ', ' + f.lon.toFixed(6);
      if (sampling) { sampling.push(f); drawPanel(); }
      if (mode === 'walk' && running && f.acc <= Math.max(settings.accuracy * 2, 15)) {
        const prev = track[track.length - 1];
        if (!prev || Geo.distance([prev.lon, prev.lat], [f.lon, f.lat]) >= 2) { track.push(f); drawPanel(); }
      }
    };
    const onErr = (e) => { err = e; msgEl.textContent = e.message; accEl.textContent = '–'; drawPanel(); };
    const start = () => { if (src) src.stop(); src = gpsSource(simulate, st.centroid); src.watch(onFix, onErr); };
    cleanup = () => { if (src) src.stop(); if (sampling && sampling.timer) clearTimeout(sampling.timer); };
    if ($('#sim')) $('#sim').onchange = () => { simulate = $('#sim').checked; track = []; corners = []; running = false; start(); drawPanel(); };

    function sample(done) {
      sampling = [];
      const started = Date.now();
      const finish = () => {
        const fixes = sampling; sampling = null;
        const good = fixes.filter(f => f.acc <= settings.accuracy * 2);
        const use = good.length ? good : fixes;
        const avg = PP.averageFixes(use);
        if (!avg) { toast('No GPS reading yet. Wait for the accuracy to show, then try again.'); drawPanel(); return; }
        done(avg);
      };
      const tick = () => {
        if (!sampling) return;
        const minMs = window.__ppFastSim ? 30 : 3000;
        if ((sampling.length >= 6 && Date.now() - started > minMs) || Date.now() - started > 12000) finish();
        else sampling.timer = setTimeout(tick, simulate ? 150 : 500);
      };
      tick();
      drawPanel();
    }

    function geometryNow() {
      if (mode === 'corners' && corners.length >= 3) return PP.polygonFromFixes(corners);
      if (mode === 'walk' && track.length >= 4) return PP.polygonFromFixes(PP.thinTrack(track, 3), 1);
      if (mode === 'point' && corners.length) return { type: 'Point', coordinates: [corners[0].lon, corners[0].lat] };
      if (mode === 'walk' && track.length >= 2) return { type: 'LineString', coordinates: track.map(f => [f.lon, f.lat]) };
      return null;
    }

    function drawPanel() {
      const panel = $('#panel'), actions = $('#actions'), preview = $('#preview');
      if (!panel) return;
      const g = geometryNow();
      let html = '', acts = '';
      if (mode === 'walk') {
        const dist = track.reduce((s, f, i) => i ? s + Geo.distance([track[i - 1].lon, track[i - 1].lat], [f.lon, f.lat]) : 0, 0);
        const gap = track.length > 2 ? Geo.distance([track[0].lon, track[0].lat], [track[track.length - 1].lon, track[track.length - 1].lat]) : null;
        html = `<b>${running ? 'Recording your walk' : track.length ? 'Walk paused' : 'Ready to start'}</b><p class="small">${track.length} points, ${Math.round(dist)} m walked${gap != null ? `, ${Math.round(gap)} m from the start` : ''}.</p>`;
        acts = `<button class="btn" id="startStop">${running ? 'Pause' : track.length ? 'Continue' : 'Start'}</button>${track.length >= 4 ? '<button class="btn clay" id="finish">Finish and save</button>' : ''}${track.length ? '<button class="btn ghost" id="reset">Start again</button>' : ''}`;
      } else {
        const label = mode === 'point' ? 'Record point' : 'Record corner ' + (corners.length + 1);
        html = `<b>${sampling ? 'Taking readings… ' + sampling.length : mode === 'point' ? (corners.length ? 'Point recorded' : 'Ready') : corners.length + ' corner(s) recorded'}</b>
          ${corners.length ? `<table class="t"><tr><th>#</th><th>Latitude, longitude</th><th>Accuracy</th><th>Readings</th></tr>${corners.map((c, i) => `<tr><td>${i + 1}</td><td class="code">${c.lat.toFixed(6)}, ${c.lon.toFixed(6)}</td><td class="${accClass(c.acc)}">${c.acc != null ? Math.round(c.acc) + ' m' : '–'}</td><td>${c.n}</td></tr>`).join('')}</table>` : ''}
          ${mode === 'point' ? `<label class="f" for="ptArea">Area in hectares</label><input type="number" id="ptArea" step="0.01" min="0" value="${st.declaredArea != null ? st.declaredArea : ''}">` : ''}`;
        acts = (mode === 'corners' || !corners.length ? `<button class="btn" id="rec"${sampling || (!last && !simulate) ? ' disabled' : ''}>${label}</button>` : '') +
          (corners.length ? '<button class="btn ghost" id="undo">Undo last</button>' : '') +
          ((mode === 'corners' && corners.length >= 3) || (mode === 'point' && corners.length) ? '<button class="btn clay" id="finish">Finish and save</button>' : '');
      }
      if (err && !simulate) html += `<div class="banner warn">${esc(err.message)} <a href="#/coords/${encodeURIComponent(k)}">Type coordinates instead</a>.</div>`;
      panel.innerHTML = html;
      actions.innerHTML = acts;
      preview.innerHTML = g ? mapSVG(g, { h: 300 }) + (g.type === 'Polygon' ? `<p class="small">Area so far: <b>${esc(Geo.fmtArea(Geo.areaHa(g)))}</b></p>` : '') : '';
      const ss = $('#startStop'); if (ss) ss.onclick = () => { running = !running; drawPanel(); };
      const rs = $('#reset'); if (rs) rs.onclick = () => { track = []; running = false; drawPanel(); };
      const rc = $('#rec'); if (rc) rc.onclick = () => sample(avg => { corners.push(avg); if (mode === 'point') corners = [avg]; drawPanel(); });
      const ud = $('#undo'); if (ud) ud.onclick = () => { corners.pop(); drawPanel(); };
      const fn = $('#finish'); if (fn) fn.onclick = () => {
        try {
          const geom = geometryNow();
          const issues = Geo.checkGeometry(geom);
          if (issues.some(i => i.code === 'self-intersection')) toast('The boundary crosses itself. It is saved so you can see it; record the corners again in order.');
          const fixes = mode === 'walk' ? PP.thinTrack(track, 3) : corners;
          const data = { geometry: geom, method: mode, fixes };
          if (mode === 'point' && $('#ptArea') && $('#ptArea').value !== '') data.declaredArea = $('#ptArea').value;
          PP.record(p, 'plot.geometry', data, { by: by() });
          saveReg(); toast('Location saved'); go('#/plot/' + encodeURIComponent(k));
        } catch (e) { toast(e.message); }
      };
    }
    start();
    drawPanel();
  }

  /* ------------------------------------------------------------------ */
  /* Typed coordinates                                                  */
  /* ------------------------------------------------------------------ */
  function parseTyped(text) {
    const t = text.trim();
    if (!t) throw new Error('Type or paste some coordinates.');
    if (/^[{[]/.test(t)) { const r = Geo.parseGeoJSON(t); if (!r.plots.length) throw new Error('No shape found.'); return r.plots[0].geometry; }
    const w = Geo.parseWKT(t); if (w) return w;
    const lines = t.split(/\n|;/).map(l => l.trim()).filter(Boolean);
    const pts = lines.map((l, i) => {
      let parts = l.split(/\s*,\s*|\t|\s{2,}/).filter(Boolean);
      if (parts.length < 2) {
        // "6.1318 -5.9512" or "6°7'54"N 5°57'4"W"
        const m = l.match(/^(.*?[NSns]|-?[\d.]+)\s+(.*)$/);
        parts = m ? [m[1], m[2]] : l.split(/\s+/);
      }
      const lat = Geo.parseCoordinate(parts[0]), lon = Geo.parseCoordinate(parts[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error('Line ' + (i + 1) + ' is not a pair of coordinates: ' + l);
      return [lon, lat];
    });
    if (pts.length === 1) return { type: 'Point', coordinates: pts[0] };
    return { type: 'Polygon', coordinates: [Geo.closeRing(pts)] };
  }

  function coordsView(k) {
    const p = findPlot(k);
    if (!p) return go('#/plots');
    const st = PP.derivePlot(p);
    app.innerHTML = `
      <p class="small"><a href="#/plot/${encodeURIComponent(k)}">← ${esc(st.name)}</a></p>
      <h1>Type coordinates</h1>
      <p>One corner per line, <b>latitude first</b>, then longitude, walking round the plot in order. Decimal degrees (6.131800, -5.951200) and degrees-minutes-seconds (6°7'54.5"N 5°57'4.3"W) both work. One line makes a point. You can also paste GeoJSON or WKT.</p>
      <div class="card">
        <label class="f" for="txt">Coordinates</label><textarea id="txt" placeholder="6.131800, -5.951200&#10;6.131950, -5.949850&#10;6.132900, -5.949700&#10;6.132800, -5.951100"></textarea>
        <label class="f" for="src">Where they come from (optional)</label><input type="text" id="src" placeholder="Paper form signed by the land committee">
        <div class="row" style="margin-top:8px"><button class="btn ghost" id="check">Check</button></div>
      </div>
      <div id="out"></div>`;
    let geom = null;
    $('#check').onclick = () => {
      try {
        geom = parseTyped($('#txt').value);
        const issues = Geo.checkPlot({ name: st.name, producer: st.producer, geometry: geom, commodity: st.commodity, declaredArea: st.declaredArea });
        $('#out').innerHTML = mapSVG(geom, { marks: issues.flatMap(i => i.at || []), h: 300 }) +
          `<div class="card">${geom.type === 'Polygon' ? `<p>Area: <b>${esc(Geo.fmtArea(Geo.areaHa(geom)))}</b></p>` : ''}${issueList(issues, true)}</div><div class="row"><button class="btn" id="save">Save this location</button></div>`;
        $$('#out [data-fix]').forEach(b => { b.onclick = () => { const r = Geo.repairPlot({ geometry: geom, producer: st.producer }, [b.dataset.fix]); geom = r.plot.geometry; $('#txt').value = geomToText(geom); $('#check').onclick(); toast(r.changes.join(' ') || 'Nothing changed'); }; });
        $('#save').onclick = () => { PP.record(p, 'plot.geometry', { geometry: geom, method: 'manual', source: $('#src').value }, { by: by() }); saveReg(); toast('Location saved'); go('#/plot/' + encodeURIComponent(k)); };
      } catch (e) { $('#out').innerHTML = `<div class="banner bad">${esc(e.message)}</div>`; }
    };
  }
  function geomToText(g) {
    if (g.type === 'Point') return g.coordinates[1] + ', ' + g.coordinates[0];
    if (g.type === 'Polygon') return Geo.openRing(g.coordinates[0]).map(c => c[1] + ', ' + c[0]).join('\n');
    return JSON.stringify(g);
  }

  /* ------------------------------------------------------------------ */
  /* Import and check files                                             */
  /* ------------------------------------------------------------------ */
  let staged = null;
  function importView() {
    app.innerHTML = `
      <h1>Import or check a file</h1>
      <p>Open a GeoJSON, KML, GPX or CSV file from ODK, KoboToolbox, a GPS unit or a spreadsheet. Plot Passport checks each plot against the rules the EU Information System applies, fixes what is safe to fix, and lets you download a clean file or add the plots to your register. A Plot Passport file or a register backup can be opened here too.</p>
      <div class="card">
        <label class="f" for="file">File</label><input type="file" id="file" accept=".geojson,.json,.kml,.gpx,.csv,.txt,application/json,application/geo+json,text/csv">
        <details style="margin-top:10px"><summary>Or paste the content</summary><textarea id="paste"></textarea><div class="row" style="margin-top:6px"><button class="btn small ghost" id="readPaste">Read</button></div></details>
        <div class="row" style="margin-top:10px"><button class="btn small ghost" id="sample">Try a messy sample file</button></div>
      </div>
      <div id="result"></div>`;
    const handle = (name, text) => {
      try {
        const t = text.replace(/^﻿/, '').trim();
        if (/^\{/.test(t)) {
          const obj = JSON.parse(t);
          if (obj.format === PP.FORMAT || obj.format === PP.REGISTER_FORMAT) return mergeFile(obj);
        }
        const r = Geo.parseAny(text, name);
        staged = { name, format: r.format, problems: r.problems, plots: r.plots };
        drawStaged();
      } catch (e) { $('#result').innerHTML = `<div class="banner bad">${esc(e.message)}</div>`; }
    };
    $('#file').onchange = async () => { try { const f = await readFile($('#file')); handle(f.name, f.text); } catch (e) { toast(e.message); } };
    $('#readPaste').onclick = () => handle('pasted', $('#paste').value);
    $('#sample').onclick = () => handle('cooperative-sample.geojson', JSON.stringify(window.PlotSamples.messyGeoJSON()));
    if (staged) drawStaged();
  }

  function mergeFile(obj) {
    const r = PP.mergeInto(reg, obj);
    saveReg();
    const parts = [];
    if (r.added.length) parts.push(r.added.length + ' added');
    if (r.updated.length) parts.push(r.updated.length + ' brought up to date');
    if (r.unchanged.length) parts.push(r.unchanged.length + ' already here');
    if (r.conflicts.length) parts.push(r.conflicts.length + ' with a different history, kept as a separate copy');
    if (r.rejected.length) parts.push(r.rejected.length + ' refused because their history is damaged');
    $('#result').innerHTML = `<div class="banner ${r.rejected.length || r.conflicts.length ? 'warn' : 'ok'}">${esc(parts.join(', ') || 'Nothing to import')}.</div><p><a class="btn" href="#/plots">Open your plots</a></p>`;
  }

  function drawStaged() {
    const s = staged;
    const defaults = s.defaults || (s.defaults = { country: '', commodity: '' });
    const plots = s.plots.map(p => Object.assign({}, p, {
      producer: { name: p.producer.name, country: p.producer.country || defaults.country },
      commodity: p.commodity || defaults.commodity
    }));
    const per = plots.map(p => Geo.checkPlot(p, { multiProducer: true }));
    const batch = Geo.checkBatch(plots);
    const totals = issueCounts(per.flat());
    const missingCountry = plots.some(p => !p.producer.country);
    const okCount = per.filter(l => !l.some(i => i.level === 'error')).length;
    $('#result').innerHTML = `
      <h2>${esc(s.name)} <span class="muted small">(${esc(s.format)})</span></h2>
      <div class="stats">
        <div class="stat"><div class="n">${plots.length}</div><div class="l">plots read</div></div>
        <div class="stat"><div class="n">${okCount}</div><div class="l">would be accepted</div></div>
        <div class="stat"><div class="n">${totals.error}</div><div class="l">problems to fix</div></div>
        <div class="stat"><div class="n">${totals.warning + batch.length}</div><div class="l">things to check</div></div>
      </div>
      ${s.problems.length ? `<div class="banner warn">${s.problems.map(esc).join('<br>')}</div>` : ''}
      ${missingCountry || plots.some(p => !p.commodity) ? `<div class="card"><b>Fill in what the file leaves out</b><div class="two">
        <div><label class="f" for="dCountry">Country for plots without one</label><select id="dCountry">${countryOptions(defaults.country)}</select></div>
        <div><label class="f" for="dCrop">Crop for plots without one</label><select id="dCrop">${COMMODITY_OPTIONS(defaults.commodity)}</select></div></div></div>` : ''}
      ${batch.length ? `<div class="card"><h3>Across plots</h3>${batch.map(b => `<div class="issue"><span class="pill ${levelPill[b.level]}">${levelWord[b.level]}</span><div class="txt">${esc(b.message)}${b.plots && b.code === 'shared-point' ? ' ' + b.plots.map(n => esc(plots[n].name)).join(', ') + '.' : ''}</div></div>`).join('')}</div>` : ''}
      ${mapSVG(plots.map(p => p.geometry).filter(g => g && g.type !== 'LineString'), { h: 320, vertices: false, label: 'All plots in the file' })}
      <div class="card"><table class="t"><tr><th>Plot</th><th>Problems</th></tr>${plots.map((p, n) => `<tr><td><b>${esc(p.name)}</b><br><span class="muted small">${esc([p.producer.name, p.producer.country, p.geometry && p.geometry.type, p.geometry && (p.geometry.type === 'Polygon' || p.geometry.type === 'MultiPolygon') ? Geo.fmtArea(Geo.areaHa(p.geometry)) : ''].filter(Boolean).join(' · '))}</span></td><td>${per[n].length ? per[n].map(i => `<div class="small"><span class="pill ${levelPill[i.level]}">${levelWord[i.level]}</span> ${esc(i.message)}</div>`).join('') : '<span class="pill">OK</span>'}</td></tr>`).join('')}</table></div>
      <div class="row">
        <button class="btn ghost" id="fixSafe">Fix safe problems</button>
        <button class="btn ghost" id="fixMore">Also fix swapped coordinates, spikes, lines and holes</button>
        <button class="btn ghost" id="dlClean">Download the accepted plots as an EU file</button>
        <button class="btn" id="addAll">Add to my register</button>
      </div>
      <p class="muted small">Safe fixes round to 6 decimals, close rings, remove repeated points, write areas as numbers and fix corner order. The second button also moves points: check those plots on the map afterwards.</p>`;
    const dc = $('#dCountry'); if (dc) dc.onchange = () => { defaults.country = dc.value; drawStaged(); };
    const dk = $('#dCrop'); if (dk) dk.onchange = () => { defaults.commodity = dk.value; drawStaged(); };
    const runFix = (fixList) => {
      let n = 0;
      s.plots = s.plots.map((p, i) => {
        let fl = fixList.slice();
        if (fixList.includes('more')) fl = ['safe', ...new Set(per[i].map(x => x.fix).filter(f => ['swap', 'flip-lon', 'flip-lat', 'despike', 'line-to-polygon', 'drop-holes', 'simplify'].includes(f)))];
        const r = Geo.repairPlot(p, fl); n += r.changes.length;
        if (r.changes.length) r.plot.repairs = (p.repairs || []).concat(r.changes);
        return r.plot;
      });
      toast(n ? n + ' fix(es) made' : 'Nothing to fix'); drawStaged();
    };
    $('#fixSafe').onclick = () => runFix(['safe']);
    $('#fixMore').onclick = () => runFix(['more']);
    $('#dlClean').onclick = () => {
      const ok = plots.filter((p, i) => !per[i].some(x => x.level === 'error'));
      if (!ok.length) { toast('No plot is ready yet'); return; }
      const r = Geo.eudrFileReport(ok, { producerNames: true });
      download(slug(s.name.replace(/\.[a-z]+$/i, '')) + '-eudr.geojson', r.text, 'application/geo+json');
    };
    $('#addAll').onclick = () => {
      let added = 0;
      plots.forEach(p => {
        try {
          const g = p.geometry && (p.geometry.type === 'LineString' || p.geometry.type === 'MultiLineString') ? null : p.geometry;
          const area = typeof p.declaredArea === 'number' ? p.declaredArea : undefined;
          const rec = PP.createPlot({ name: p.name, producer: p.producer, commodity: p.commodity, declaredArea: area, geometry: g, method: 'import', source: s.name, fixes: undefined }, { by: by() });
          if (p.repairs && p.repairs.length) PP.record(rec, 'plot.note', { text: 'Fixed on import: ' + p.repairs.join(' ') }, { by: by() });
          if (p.geometry && !g) PP.record(rec, 'plot.note', { text: 'The file held a line, not an area, so no location was saved. Walk the boundary or fix the file.' }, { by: by() });
          reg.plots.push(rec); added++;
        } catch (e) { }
      });
      saveReg(); staged = null; toast('Added ' + added + ' plot(s)'); go('#/plots');
    };
  }

  /* ------------------------------------------------------------------ */
  /* Verify a passport                                                  */
  /* ------------------------------------------------------------------ */
  function verifyView() {
    app.innerHTML = `
      <h1>Check a passport</h1>
      <p>Open a Plot Passport file that someone sent you. Plot Passport checks, without internet, that its history is complete and unchanged, and that the signature matches.</p>
      <div class="card">
        <label class="f" for="vf">Passport file</label><input type="file" id="vf" accept=".json,application/json">
        <details style="margin-top:10px"><summary>Or paste it</summary><textarea id="vp"></textarea><div class="row" style="margin-top:6px"><button class="btn small ghost" id="vgo">Check</button></div></details>
      </div>
      <div id="vr"></div>`;
    const run = async (text) => {
      const v = await PP.verifyPassport(text);
      const out = $('#vr');
      if (!v.plot) {
        const lead = v.format ? 'Do not trust this passport: it was changed after it was issued. ' : '';
        out.innerHTML = `<div class="banner bad">${esc(lead + ((v.problems || []).join(' ') || 'This file cannot be checked.'))}</div>`; return;
      }
      const head = !v.ok ? `<div class="banner bad">Do not trust this passport: it was changed after it was issued.</div>`
        : v.signature === 'valid' ? `<div class="banner ok">Authentic and unchanged. Signed by ${esc(v.issuer && v.issuer.name || 'an unnamed issuer')}${v.issuer && v.issuer.organisation ? ', ' + esc(v.issuer.organisation) : ''}.</div>`
          : v.signature === 'unsupported' ? `<div class="banner warn">The history is intact, but this browser cannot check signatures.</div>`
            : `<div class="banner warn">The history is intact, but the passport is not signed, so anyone could have made it.</div>`;
      const st = v.plot;
      out.innerHTML = head + `
        ${v.problems.length ? `<div class="card small">${v.problems.map(esc).join('<br>')}</div>` : ''}
        ${v.signature === 'valid' ? `<div class="card"><b>Key code <span class="code">${esc(v.keyId)}</span></b><p class="small">A signature proves the file was not changed since this key signed it. To know the key really belongs to ${esc(v.issuer && v.issuer.name || 'the issuer')}, ask them to read you their key code (Settings, on their phone) and compare.</p></div>` : ''}
        <h2>${esc(st.name)}</h2>
        ${mapSVG(st.geometry, { h: 300 })}
        <div class="card"><dl class="kv">
          <dt>Plot ID</dt><dd class="code">${esc(st.id)}</dd>
          <dt>Producer</dt><dd>${esc(st.producer.name)} (${esc(countryName(st.producer.country))})</dd>
          <dt>Crop</dt><dd>${esc(st.commodity)}</dd>
          <dt>Area</dt><dd>${st.geometry && st.geometry.type !== 'Point' ? esc(Geo.fmtArea(st.areaHa)) : st.declaredArea != null ? esc(Geo.fmtArea(st.declaredArea)) + ' declared' : ''}</dd>
          <dt>Issued</dt><dd>${esc(fmtTime(v.issuedAt))}</dd>
          <dt>History code</dt><dd class="code">${esc(PP.fingerprint(st.head))} (${st.count} entries)</dd>
        </dl></div>
        <div class="card"><h3>Evidence</h3><ul class="chk">${PP.evidenceSummary(st).items.map(i => `<li class="${i.ok ? 'y' : ''}">${esc(i.label)}</li>`).join('')}</ul>
        <h3>Problems</h3>${issueList(v.issues, false)}</div>
        ${v.ok ? '<div class="row"><button class="btn" id="vadd">Add to my register</button></div>' : ''}`;
      const add = $('#vadd'); if (add) add.onclick = () => { const r = PP.mergeInto(reg, v.doc); saveReg(); toast(r.added.length ? 'Added' : r.updated.length ? 'Brought up to date' : r.conflicts.length ? 'Kept as a separate copy: the histories differ' : 'Already in your register'); };
    };
    $('#vf').onchange = async () => { try { const f = await readFile($('#vf')); await run(f.text); } catch (e) { toast(e.message); } };
    $('#vgo').onclick = () => run($('#vp').value);
  }

  /* ------------------------------------------------------------------ */
  /* Settings                                                           */
  /* ------------------------------------------------------------------ */
  function settingsView() {
    app.innerHTML = `
      <h1>Settings</h1>
      <div class="card">
        <h3>Your name</h3>
        <p class="small muted">Written on each entry you record, so the history shows who did what.</p>
        <input type="text" id="recorder" value="${esc(settings.recorder)}" placeholder="For example: Kofi Mensah, field officer">
        <label class="f" for="accSet">GPS accuracy to aim for (metres)</label>
        <input type="number" id="accSet" min="2" max="50" value="${esc(settings.accuracy)}">
        <div class="row" style="margin-top:8px"><button class="btn small" id="saveSet">Save</button></div>
      </div>
      <div class="card">
        <h3>Signing key</h3>
        ${identity ? `<p>Passports you export are signed as <b>${esc(identity.name)}</b>${identity.organisation ? ', ' + esc(identity.organisation) : ''}.</p>
          <p>Your key code: <span class="code" style="font-size:20px"><b>${esc(identity.keyId)}</b></span></p>
          <p class="small muted">Read this code to anyone who wants to check your passports. The private key never leaves this device; if you lose the device, create a new key and tell people the new code.</p>
          <div class="row"><button class="btn small ghost" id="pubKey">Download public key</button><button class="btn small danger" id="delKey">Delete key</button></div>`
        : `<p class="small">A signing key lets others check that a passport really comes from you and was not changed. It is created on this device and stays here.</p>
          <div class="two"><div><label class="f" for="idName">Name</label><input type="text" id="idName" value="${esc(settings.recorder)}"></div><div><label class="f" for="idOrg">Organisation (optional)</label><input type="text" id="idOrg" placeholder="Cooperative, NGO, farmer group"></div></div>
          <div class="row" style="margin-top:8px"><button class="btn small" id="mkKey">Create signing key</button></div>`}
      </div>
      <div class="card">
        <h3>Your data</h3>
        <p class="small">${reg.plots.length} plot(s) stored on this device${store.ok ? '' : ' (this browser does not allow storage: export before closing the page)'}.</p>
        <div class="row"><button class="btn small ghost" id="bk">Back up everything</button><a class="btn small ghost" href="#/import">Restore or merge a backup</a><button class="btn small danger" id="wipe">Erase all plots</button></div>
      </div>
      <div class="card small">
        <h3>About</h3>
        <p>Plot Passport ${'1.0.1'}, free and open source under the MIT licence. It makes no network requests. Records use SHA-256 hash chains and ECDSA P-256 signatures through the browser's WebCrypto.</p>
        <p>Checks follow the GeoJSON rules published for the EU Information System under the EU Deforestation Regulation (EU) 2023/1115, as amended by Regulation (EU) 2025/2650. Plot Passport is not affiliated with the European Union or FAO.</p>
      </div>`;
    $('#saveSet').onclick = () => {
      settings.recorder = $('#recorder').value.trim();
      const a = Number($('#accSet').value); settings.accuracy = Number.isFinite(a) ? Math.min(50, Math.max(2, a)) : 10;
      saveSettings(); toast('Saved');
    };
    const mk = $('#mkKey');
    if (mk) mk.onclick = async () => {
      try {
        const name = $('#idName').value.trim();
        if (!name) { toast('Write the name to sign with.'); return; }
        identity = await PP.generateIdentity(name, $('#idOrg').value);
        store.set(KEY_ID, JSON.stringify(identity));
        if (!settings.recorder) { settings.recorder = name; saveSettings(); }
        toast('Signing key created'); settingsView();
      } catch (e) { toast(e.message); }
    };
    const pk = $('#pubKey'); if (pk) pk.onclick = () => download('plot-passport-public-key.json', JSON.stringify({ name: identity.name, organisation: identity.organisation, keyId: identity.keyId, publicKey: identity.publicJwk }, null, 1));
    const dk = $('#delKey');
    if (dk) dk.onclick = () => {
      if (dk.dataset.armed !== '1') { dk.dataset.armed = '1'; dk.textContent = 'Tap again: passports already sent stay valid'; return; }
      identity = null; store.del(KEY_ID); toast('Key deleted'); settingsView();
    };
    $('#bk').onclick = () => download('plot-register-backup-' + stamp() + '.json', JSON.stringify(PP.exportRegister(reg), null, 1));
    const w = $('#wipe');
    w.onclick = () => {
      if (w.dataset.armed !== '1') { w.dataset.armed = '1'; w.textContent = 'Tap again to erase ' + reg.plots.length + ' plot(s)'; return; }
      reg = PP.emptyRegister(); saveReg(); toast('All plots erased'); settingsView();
    };
  }

  /* ------------------------------------------------------------------ */
  /* Start                                                              */
  /* ------------------------------------------------------------------ */
  window.addEventListener('hashchange', route);
  if (DEMO && !reg.plots.length) {
    const s = window.PlotSamples.buildRegister(PP, 'Demo field officer');
    PP.mergeInto(reg, PP.exportRegister(s));
    saveReg();
    if (!location.hash) location.hash = '#/plots';
  }
  route();
  if ('serviceWorker' in navigator && location.protocol === 'https:' && document.documentElement.dataset.pwa === '1') {
    try { navigator.serviceWorker.register('sw.js').catch(() => { }); } catch (e) { }
  }
  window.__pp = { get reg() { return reg; }, get identity() { return identity; }, route, certificateHTML: (k) => certificateHTML(findPlot(k)) };
})();

