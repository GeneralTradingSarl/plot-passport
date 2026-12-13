/* Build-time entry: writes each public page as HTML, so it can be read without running code. */
import { renderToString } from 'preact-render-to-string';
import { state } from './state.js';
import { setServerRoute, PAGES, LANGS } from './router.js';
import { SiteShell, pageFor, preload } from './App.jsx';
import { headTags, absolute, SITE } from './seo.js';

export { PAGES, LANGS, headTags, absolute, SITE };

export async function renderPage(path, lang) {
  state.lang = lang;
  const route = { path: path === '404' ? '404/' : path, parts: path && path !== '404' ? [path] : [], query: {}, hash: false, lang };
  await preload(route);
  const View = pageFor(route);
  setServerRoute(route);
  try { return renderToString(<SiteShell route={route}><View route={route} /></SiteShell>); }
  finally { setServerRoute(null); }
}
