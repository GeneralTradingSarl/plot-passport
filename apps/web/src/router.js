/* Hash routes, so the app works from any static host (GitHub Pages included)
 * and nothing in the address (a QR payload, say) is ever sent to a server. */
import { useEffect, useState } from 'preact/hooks';

export function parse(hash = location.hash) {
  const raw = hash.replace(/^#\/?/, '');
  const [path, qs = ''] = raw.split('?');
  const query = {};
  for (const part of qs.split('&')) {
    if (!part) continue;
    const i = part.indexOf('=');
    const k = decodeURIComponent(i < 0 ? part : part.slice(0, i));
    query[k] = i < 0 ? '' : decodeURIComponent(part.slice(i + 1));
  }
  return { path: path.replace(/\/+$/, ''), parts: path.split('/').filter(Boolean).map(p => { try { return decodeURIComponent(p); } catch { return p; } }), query };
}

export function useRoute() {
  const [route, setRoute] = useState(parse());
  useEffect(() => {
    const on = () => { setRoute(parse()); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function go(path, { replace = false } = {}) {
  const h = '#/' + path.replace(/^\/+/, '');
  if (replace) history.replaceState(null, '', h); else location.hash = h;
  if (replace) window.dispatchEvent(new HashChangeEvent('hashchange'));
  window.scrollTo({ top: 0 });
}
export const href = (path) => '#/' + path.replace(/^\/+/, '');
