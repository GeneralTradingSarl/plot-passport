/* Two kinds of address.
 * - The public pages have real addresses (/check/, /fr/check/…). Each one is written out as
 *   HTML at build time, so search engines and link previews can read it without running code.
 * - The app, and every link that carries something (a QR code, a co-signature request), stay
 *   after a #: nothing in them is ever sent to a server, and printed QR codes keep working. */
import { useEffect, useState } from 'preact/hooks';
import { state, setLang } from './state.js';

export const BASE = import.meta.env.BASE_URL || '/';
/** Public pages, in both languages. '' is the home page. */
export const PAGES = ['', 'check', 'verify', 'docs', 'privacy'];
export const LANGS = ['en', 'fr'];

function parseQuery(qs) {
  const query = {};
  for (const part of (qs || '').split('&')) {
    if (!part) continue;
    const i = part.indexOf('=');
    const k = decodeURIComponent(i < 0 ? part : part.slice(0, i));
    query[k] = i < 0 ? '' : decodeURIComponent(part.slice(i + 1));
  }
  return query;
}
const split = (path) => path.split('/').filter(Boolean).map(p => { try { return decodeURIComponent(p); } catch { return p; } });

let fixed = null;
/** Used while writing the pages at build time, where there is no address bar. */
export function setServerRoute(route) { fixed = route; }

/** The route in the address: { path, parts, query, hash, lang }. `lang` is set only for real addresses. */
export function parse(loc = typeof location === 'undefined' ? null : location) {
  if (fixed || !loc) return fixed || { path: '', parts: [], query: {}, hash: false, lang: 'en' };
  if ((loc.hash || '').startsWith('#/')) {
    const [path, qs = ''] = loc.hash.slice(2).split('?');
    const clean = path.replace(/\/+$/, '');
    return { path: clean, parts: split(clean), query: parseQuery(qs), hash: true, lang: null };
  }
  let rest = loc.pathname.startsWith(BASE) ? loc.pathname.slice(BASE.length) : loc.pathname.replace(/^\/+/, '');
  rest = rest.replace(/(^|\/)index\.html$/, '').replace(/^\/+|\/+$/g, '');
  let lang = 'en';
  if (rest === 'fr' || rest.startsWith('fr/')) { lang = 'fr'; rest = rest.slice(3); }
  return { path: rest, parts: split(rest), query: parseQuery(loc.search.slice(1)), hash: false, lang };
}

/** The real address of a public page. */
export function pageUrl(path, lang = state.lang, extra = '') {
  return BASE + (lang === 'fr' ? 'fr/' : '') + (path ? path.replace(/^\/+|\/+$/g, '') + '/' : '') + extra;
}

/** A link: public pages get their real address, everything else stays after the #. */
export function href(path) {
  const p = path.replace(/^\/+/, '');
  const m = p.match(/^([^?#]*)(.*)$/);
  const page = m[1].replace(/\/+$/, '');
  if (PAGES.includes(page) && !/[?&]q=/.test(m[2])) return pageUrl(page, state.lang, m[2]);
  return BASE + '#/' + p;
}

const listeners = new Set();
function changed() { listeners.forEach(f => f()); }

export function useRoute() {
  const [route, setRoute] = useState(() => parse());
  useEffect(() => {
    const on = () => setRoute(parse());
    listeners.add(on);
    window.addEventListener('hashchange', on);
    window.addEventListener('popstate', on);
    return () => { listeners.delete(on); window.removeEventListener('hashchange', on); window.removeEventListener('popstate', on); };
  }, []);
  return route;
}

export function go(path, { replace = false } = {}) {
  history[replace ? 'replaceState' : 'pushState'](null, '', href(path));
  changed();
  window.scrollTo({ top: 0 });
}

/** Changes the language; on a public page, moves to the same page in that language. */
export function switchLang(lang) {
  setLang(lang);
  const r = parse();
  if (!r.hash && PAGES.includes(r.path)) { history.replaceState(null, '', pageUrl(r.path, lang, location.search + location.hash)); changed(); }
}

const isPage = (url) => {
  if (!url.pathname.startsWith(BASE)) return false;
  if (url.hash.startsWith('#/')) return true;
  let rest = url.pathname.slice(BASE.length).replace(/^\/+|\/+$/g, '');
  if (rest === 'fr' || rest.startsWith('fr/')) rest = rest.slice(3);
  return PAGES.includes(rest);
};

/** Follows links between pages without reloading, and keeps the browser's own behaviour for the rest. */
export function handleLinks() {
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !isPage(url)) return;
    const samePage = url.pathname === location.pathname && url.search === location.search;
    if (samePage && !url.hash.startsWith('#/')) return; // an anchor on this page
    e.preventDefault();
    if (url.href !== location.href) history.pushState(null, '', url.pathname + url.search + url.hash);
    changed();
    const anchor = !url.hash.startsWith('#/') && decodeURIComponent(url.hash.slice(1));
    window.scrollTo({ top: 0 });
    if (anchor) {
      // The page may still be loading: wait for the section to exist, for up to three seconds.
      let tries = 0;
      const find = () => { const el = document.getElementById(anchor); if (el) el.scrollIntoView({ block: 'start' }); else if (tries++ < 60) setTimeout(find, 50); };
      setTimeout(find, 30);
    }
  });
}

/** Run once at start: moves old #/ links of public pages to their real address and settles the language. */
export function settle() {
  let r = parse();
  const top = r.parts[0] || '';
  if (r.hash && r.parts.length <= 1 && PAGES.includes(top) && !r.query.q) {
    const rest = Object.keys(r.query).length ? '?' + location.hash.split('?')[1] : '';
    history.replaceState(null, '', pageUrl(top, state.lang, rest));
    r = parse();
  }
  if (!r.hash && (top === 'app' || top === 'cosign')) { location.replace(BASE + '#/' + r.path + location.search); return { route: r, leaving: true }; }
  if (!r.hash) {
    // The address decides the language, unless the person chose the other one before.
    let saved = null;
    try { saved = localStorage.getItem('pp.lang'); } catch {}
    const wanted = saved === 'en' || saved === 'fr' ? saved : (navigator.language || '').toLowerCase().startsWith('fr') ? 'fr' : null;
    if (wanted && wanted !== r.lang && PAGES.includes(r.path)) {
      history.replaceState(null, '', pageUrl(r.path, wanted, location.search + location.hash));
      r = parse();
    }
    state.lang = r.lang;
  }
  return { route: r, leaving: false };
}
