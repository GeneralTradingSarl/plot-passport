/* App state, kept on the device in IndexedDB.
 * Plots are stored as their full histories; the people book (names) is stored apart,
 * so a person can be erased without touching any history. The signing key is a
 * non-extractable WebCrypto key: the browser can sign with it but never reveal it. */
import { useEffect, useReducer } from 'preact/hooks';
import * as E from '@plot-passport/engine';

const DB_NAME = 'plot-passport';
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('plots')) d.createObjectStore('plots', { keyPath: 'key' });
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
    };
    req.onsuccess = () => {
      const d = req.result;
      // Another tab is wiping or upgrading the database: let go of it and start again.
      d.onversionchange = () => { d.close(); dbp = null; location.reload(); };
      resolve(d);
    };
    req.onerror = () => reject(req.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then(r => { out = r; });
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}
const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
export const kvGet = (k) => tx('kv', 'readonly', s => reqP(s.get(k)));
export const kvSet = (k, v) => tx('kv', 'readwrite', s => { s.put(v, k); });
const plotsAll = () => tx('plots', 'readonly', s => reqP(s.getAll()));
const plotsPut = (list) => tx('plots', 'readwrite', s => { list.forEach(p => s.put({ key: E.plotKey(p), id: p.id, events: p.events, ...(p.conflictOf ? { conflictOf: p.conflictOf, localId: p.localId } : {}) })); });
const plotsDel = (keys) => tx('plots', 'readwrite', s => { keys.forEach(k => s.delete(k)); });

/* ------------------------------------------------------------------ */
/* Store                                                              */
/* ------------------------------------------------------------------ */

function detectLang() {
  try { const saved = localStorage.getItem('pp.lang'); if (saved === 'en' || saved === 'fr') return saved; } catch {}
  return (navigator.language || 'en').toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

export const state = {
  ready: false,
  lang: detectLang(),
  theme: (() => { try { return localStorage.getItem('pp.theme') || 'system'; } catch { return 'system'; } })(),
  identity: null,
  people: {},
  peopleVersion: 0,
  plots: [],
  version: 0,
  sync: null,
  directory: null,
  trusted: [],
  erased: [],
  persisted: null,
  online: typeof navigator !== 'undefined' ? navigator.onLine : true
};
const listeners = new Set();
function emit() { state.version++; listeners.forEach(f => f()); }
export function set(patch) { Object.assign(state, patch); emit(); }
export function useApp() {
  const [, force] = useReducer(x => x + 1, 0);
  const seen = state.version;
  useEffect(() => {
    listeners.add(force);
    // A change may have landed between this render and the subscription.
    if (state.version !== seen) force();
    return () => listeners.delete(force);
  }, []);
  return state;
}

export function L(en, fr) { return state.lang === 'fr' ? fr : en; }
export function setLang(lang) {
  try { localStorage.setItem('pp.lang', lang); } catch {}
  document.documentElement.lang = lang;
  set({ lang });
}
export function applyTheme(theme) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0d1411' : '#1F5D45');
}
export function setTheme(theme) {
  try { localStorage.setItem('pp.theme', theme); } catch {}
  applyTheme(theme);
  set({ theme });
}

export async function boot() {
  document.documentElement.lang = state.lang;
  applyTheme(state.theme);
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme(state.theme));
  window.addEventListener('online', () => set({ online: true }));
  window.addEventListener('offline', () => set({ online: false }));
  try {
    const [plots, people, identity, sync, directory, trusted, erased] = await Promise.all([plotsAll(), kvGet('people'), kvGet('identity'), kvGet('sync'), kvGet('directory'), kvGet('trusted'), kvGet('erased')]);
    set({ plots: plots.map(stripKey), people: people || {}, identity: identity || null, sync: sync || null, directory: directory || null, trusted: trusted || [], erased: erased || [], ready: true });
  } catch (e) {
    console.error(e);
    set({ ready: true, storageError: String(e && e.message || e) });
  }
  if (navigator.storage && navigator.storage.persisted) navigator.storage.persisted().then(p => set({ persisted: p })).catch(() => {});
  loadBorders();
}
const stripKey = ({ key, ...p }) => p;

let bordersPromise = null;
export function loadBorders() {
  if (!bordersPromise) {
    bordersPromise = import('@plot-passport/engine/borders.json?url')
      .then(m => fetch(m.default)).then(r => r.json()).then(data => { E.setBorders(data); views.clear(); emit(); })
      .catch(() => { bordersPromise = null; });
  }
  return bordersPromise;
}

export async function askPersistence() {
  if (!navigator.storage || !navigator.storage.persist) return false;
  const p = await navigator.storage.persist();
  set({ persisted: p });
  return p;
}

/* ------------------------------------------------------------------ */
/* Derived views, cached by history head                              */
/* ------------------------------------------------------------------ */

const views = new Map();
export function view(plot) {
  const head = plot.events.length ? plot.events[plot.events.length - 1].hash : '';
  const cacheKey = E.plotKey(plot) + ':' + head + ':' + state.peopleVersion + ':' + state.lang;
  let v = views.get(cacheKey);
  if (!v) {
    const st = E.derivePlot(plot, state.people);
    const issues = E.checkRecord(st);
    v = { key: E.plotKey(plot), plot, st, issues, ready: E.isReady(st, issues), errors: issues.filter(i => i.level === 'error').length, warnings: issues.filter(i => i.level === 'warning').length, evidence: E.evidenceSummary(st), conflict: !!plot.conflictOf };
    views.set(cacheKey, v);
    if (views.size > 5000) views.clear();
  }
  return v;
}
export const findPlot = (key) => state.plots.find(p => E.plotKey(p) === key);

let batchCache = { version: -1, issues: [] };
export function batchIssues() {
  const sig = state.plots.length + ':' + state.plots.map(p => p.events.length ? p.events[p.events.length - 1].hash.slice(0, 8) : '').join('');
  if (batchCache.sig === sig) return batchCache.issues;
  const live = state.plots.filter(p => !p.conflictOf);
  const geo = live.map(p => E.asGeoPlot(view(p).st)).filter(g => g.geometry);
  const keys = live.filter(p => view(p).st.geometry).map(p => E.plotKey(p));
  const issues = E.checkBatch(geo).map(i => ({ ...i, keys: (i.plots || []).map(n => keys[n]) }));
  batchCache = { sig, issues };
  return issues;
}

/* ------------------------------------------------------------------ */
/* Actions                                                            */
/* ------------------------------------------------------------------ */

async function savePeople(people) {
  await kvSet('people', people);
  set({ people, peopleVersion: state.peopleVersion + 1 });
}

export async function createIdentity({ name, organisation, role }) {
  const id = await E.generateIdentity({ name, organisation, extractable: false });
  const identity = { ...id, role: role || 'agent' };
  await kvSet('identity', identity);
  set({ identity });
  askPersistence().catch(() => {});
  return identity;
}
export async function updateIdentityMeta(patch) {
  const identity = { ...state.identity, ...patch };
  await kvSet('identity', identity);
  set({ identity });
}

const by = () => (state.identity ? state.identity.name || '' : '');

/** Adds or replaces plots (as histories) and saves them. */
export async function putPlots(list) {
  await plotsPut(list);
  const keys = new Set(list.map(E.plotKey));
  set({ plots: state.plots.filter(p => !keys.has(E.plotKey(p))).concat(list) });
}

export async function newPlot(data) {
  const people = { ...state.people };
  const plot = E.createPlot(data, { by: by(), people });
  await savePeople(people);
  await putPlots([plot]);
  return plot;
}

/** Records one event on a plot and saves it. Returns the event. */
export async function addEvent(key, type, data) {
  const plot = findPlot(key);
  if (!plot) throw new Error('No such plot.');
  const copy = { ...plot, events: plot.events.slice() };
  const people = { ...state.people };
  const ev = E.record(copy, type, data, { by: by(), people });
  if (Object.keys(people).length !== Object.keys(state.people).length) await savePeople(people);
  await putPlots([copy]);
  return ev;
}

export async function acceptCosignAnswer(key, text) {
  const plot = findPlot(key);
  const copy = { ...plot, events: plot.events.slice() };
  const people = { ...state.people };
  const ev = await E.acceptCosign(copy, text, { by: by(), people });
  await savePeople(people);
  await putPlots([copy]);
  return ev;
}

export async function deletePlots(keys) {
  await plotsDel(keys);
  const k = new Set(keys);
  set({ plots: state.plots.filter(p => !k.has(E.plotKey(p))) });
}

/** Merges a register or passport file. v1 plots are migrated to v2 first. */
export async function mergeFile(obj) {
  const reg = { format: E.REGISTER_FORMAT, version: 2, plots: state.plots.map(p => ({ ...p, events: p.events.slice() })), people: { ...state.people } };
  let incoming = obj;
  if (obj && obj.format === E.REGISTER_FORMAT && obj.version === 1) {
    const people = {};
    incoming = { ...obj, version: 2, plots: obj.plots.map(p => { try { return E.migratePlot(p, people); } catch { return p; } }), people };
  }
  const result = E.mergeInto(reg, incoming);
  for (const r of state.erased) delete reg.people[r];
  const changed = reg.plots.filter(p => {
    const old = state.plots.find(x => E.plotKey(x) === E.plotKey(p));
    return !old || old.events.length !== p.events.length || old.events[old.events.length - 1].hash !== p.events[p.events.length - 1].hash;
  });
  if (result.people) await savePeople(reg.people);
  if (changed.length) await putPlots(changed);
  return result;
}

export async function resolveConflict(localId, choice, decision) {
  const reg = { format: E.REGISTER_FORMAT, version: 2, plots: state.plots.map(p => ({ ...p, events: p.events.slice() })), people: { ...state.people } };
  const kept = E.resolveConflict(reg, localId, choice, { by: by(), people: reg.people, decision });
  await plotsDel([localId]);
  await plotsPut([kept]);
  await savePeople(reg.people);
  set({ plots: state.plots.filter(p => E.plotKey(p) !== localId && E.plotKey(p) !== kept.id).concat([kept]) });
  return kept;
}

/** Imports plots from a parsed file as new records (method import). */
export async function importPlots(parsed, source) {
  const people = { ...state.people };
  const made = [];
  for (const p of parsed.plots) {
    if (!p.geometry) continue;
    const declared = p.declaredArea === undefined || p.declaredArea === '' ? undefined : Number(String(p.declaredArea).replace(',', '.'));
    made.push(E.createPlot({
      name: p.name || 'Imported plot', producer: { name: p.producer && p.producer.name, country: p.producer && p.producer.country },
      commodity: p.commodity || '', place: '', declaredArea: Number.isFinite(declared) ? declared : undefined,
      geometry: p.geometry, method: 'import', source: source || 'Imported file',
      fixes: p.evidence && p.evidence.accuracies && p.geometry.type === 'Polygon' ? E.openRing(p.geometry.coordinates[0]).map((c, i) => ({ lon: c[0], lat: c[1], acc: p.evidence.accuracies[i] })).filter(f => Number.isFinite(f.acc)) : undefined
    }, { by: by(), people }));
  }
  await savePeople(people);
  await putPlots(made);
  return made;
}

export async function loadDemo() {
  const reg = E.sampleRegister(by() || 'Demo field officer');
  const people = { ...state.people, ...reg.people };
  // One neighbour co-signs with a key of their own, as they would from their phone.
  try {
    const plot = reg.plots.find(p => E.derivePlot(p, people).name === 'Zahia cocoa block A');
    const n = plot && E.derivePlot(plot, people).neighbours.find(x => x.status === 'agreed' && x.ref);
    if (n) {
      const phone = await E.generateIdentity({ name: n.name });
      const answer = await E.signCosign(phone, E.cosignRequest(plot, { person: n.ref, people }), { name: n.name });
      await E.acceptCosign(plot, answer, { by: by() || 'Demo field officer', people });
    }
  } catch (e) { console.warn('Demo co-signature skipped:', e); }
  await savePeople(people);
  await putPlots(reg.plots);
  return reg.plots.length;
}

export async function erase(ref) {
  const people = { ...state.people };
  E.erasePerson(people, ref);
  const erased = state.erased.includes(ref) ? state.erased : state.erased.concat([ref]);
  await kvSet('erased', erased);
  state.erased = erased;
  await savePeople(people);
}

/** Replaces the people book (after a sync), keeping erasures. */
export async function replacePeople(people, erased) {
  for (const r of erased) delete people[r];
  await kvSet('erased', erased);
  state.erased = erased;
  await savePeople(people);
}

export async function saveSync(sync) { await kvSet('sync', sync); set({ sync }); }
export async function saveDirectory(directory) { await kvSet('directory', directory); set({ directory }); }
export async function saveTrusted(trusted) { await kvSet('trusted', trusted); set({ trusted }); }

export async function wipeEverything() {
  const d = await db();
  d.close();
  dbp = null;
  await new Promise((res) => { const r = indexedDB.deleteDatabase(DB_NAME); r.onsuccess = r.onerror = r.onblocked = () => res(); });
  views.clear();
  set({ plots: [], people: {}, identity: null, sync: null, directory: null, trusted: [], erased: [] });
}

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

export function download(name, data, type = 'application/json') {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
export const PUBLIC_URL = 'https://generaltradingsarl.github.io/plot-passport/';
export function appUrl() {
  const local = /^(localhost|127\.|\[::1\]|192\.168\.|10\.)/.test(location.hostname);
  return local ? PUBLIC_URL : location.origin + (import.meta.env.BASE_URL || '/');
}
const COMMODITIES = { cattle: ['Cattle', 'Bovins'], cocoa: ['Cocoa', 'Cacao'], coffee: ['Coffee', 'Café'], 'oil palm': ['Oil palm', 'Palmier à huile'], rubber: ['Rubber', 'Caoutchouc'], soya: ['Soya', 'Soja'], wood: ['Wood', 'Bois'] };
export const commodityLabel = (c) => (COMMODITIES[c] ? COMMODITIES[c][state.lang === 'fr' ? 1 : 0] : c || '');
export const countryName = (code) => (state.lang === 'fr' ? E.COUNTRY_NAMES_FR : E.COUNTRY_NAMES)[code] || code || '';
export const fmtDate = (ts) => { try { return new Date(ts).toLocaleDateString(state.lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };
export const fmtDateTime = (ts) => { try { return new Date(ts).toLocaleString(state.lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
export const area = (ha) => E.fmtArea(ha, state.lang);
export const describe = (issue) => E.describe(issue, state.lang);
