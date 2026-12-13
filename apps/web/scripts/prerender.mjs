// After `vite build`: writes every public page in both languages as its own HTML file,
// with its title, description, share tags and structured data, plus 404.html and sitemap.xml.
// Run by `npm run build`; needs the server build made by `vite build --ssr src/prerender.jsx`.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const ssrDir = join(root, '.ssr');
const { renderPage, headTags, absolute, PAGES, LANGS } = await import(pathToFileURL(join(ssrDir, 'prerender.js')).href);

const template = readFileSync(join(dist, 'index.html'), 'utf8');
if (!template.includes('<!--app-->') || !template.includes('<!--seo-->')) throw new Error('index.html has lost its <!--seo--> or <!--app--> marker');
// The Search Console ownership code, if any: an environment variable, or a one-line file next to package.json.
let verification = process.env.GOOGLE_SITE_VERIFICATION || '';
try { verification ||= readFileSync(join(root, 'google-site-verification.txt'), 'utf8').trim(); } catch {}

async function page(path, lang) {
  const body = await renderPage(path, lang);
  return template
    .replace(/<html lang="[^"]*"/, `<html lang="${lang}"`)
    .replace(/<!--seo-->[\s\S]*?<!--\/seo-->/, () => headTags(path, lang, { verification }))
    .replace('<!--app-->', () => body);
}

let count = 0;
for (const lang of LANGS) {
  for (const path of PAGES) {
    const dir = join(dist, lang === 'fr' ? 'fr' : '', path);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), await page(path, lang));
    count++;
  }
}
writeFileSync(join(dist, '404.html'), await page('404', 'en'));

const today = new Date().toISOString().slice(0, 10);
const urls = LANGS.flatMap(lang => PAGES.map(path => [
  '  <url>',
  `    <loc>${absolute(path, lang)}</loc>`,
  ...LANGS.map(l => `    <xhtml:link rel="alternate" hreflang="${l}" href="${absolute(path, l)}"/>`),
  `    <xhtml:link rel="alternate" hreflang="x-default" href="${absolute(path, 'en')}"/>`,
  `    <lastmod>${today}</lastmod>`,
  '  </url>'
].join('\n')));
writeFileSync(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`);

// Every file the service worker stores must exist, or the browser refuses the whole offline copy.
const base = (template.match(/src="([^"]*)assets\//) || [, '/'])[1];
const listed = JSON.parse(readFileSync(join(dist, 'sw.js'), 'utf8').match(/const FILES = (\[[^\]]*\])/)[1]);
const missing = listed.filter(u => !existsSync(join(dist, u.slice(base.length), u.endsWith('/') ? 'index.html' : '')));
if (missing.length) throw new Error('sw.js lists files that are not in dist: ' + missing.join(', '));

rmSync(ssrDir, { recursive: true, force: true });
console.log(`prerender: ${count} pages, 404.html and sitemap.xml written; ${listed.length} offline files checked`);
