/* What search engines and link previews read for each public page, in both languages.
 * Used to write the pages at build time and to keep the tab title right in the browser. */
import { RULES as RULE_LIST } from '@plot-passport/engine';
import { PAGES, LANGS, pageUrl, BASE } from './router.js';

/** The public address of the site. Forks set VITE_SITE_URL when they build. */
export const SITE = (import.meta.env.VITE_SITE_URL || 'https://generaltradingsarl.github.io/plot-passport/').replace(/\/?$/, '/');
const RULES = RULE_LIST.length;

export const META = {
  en: {
    '': {
      title: 'Plot Passport · Free offline plot mapping for the EUDR',
      description: 'Map farm plots offline, have neighbours confirm the boundary, keep a signed record and export the EUDR geolocation file. Free and open source.'
    },
    check: {
      title: 'EUDR GeoJSON file checker · Plot Passport',
      description: `Check a GeoJSON, KML, GPX, CSV or KoboToolbox file against the ${RULES} EU Information System rules before filing. Safe one-click repairs. Nothing is uploaded.`
    },
    verify: {
      title: 'Verify a plot passport · Plot Passport',
      description: 'Scan a plot certificate QR code or drop a passport file to check every signature and see who confirmed the boundary. Checked on your device.'
    },
    docs: {
      title: 'Developers: open format, engine, CLI, server · Plot Passport',
      description: 'The open plot history format, the signed passport file, QR codes, the JavaScript engine, the command line and the self-hosted sync server. MIT licence.'
    },
    privacy: {
      title: 'Privacy and security · Plot Passport',
      description: 'No account, no server of ours, no analytics. What stays on the phone, what a passport reveals, how names can be erased, and the credits.'
    },
    404: { title: 'Page not found · Plot Passport', description: 'This page does not exist.' }
  },
  fr: {
    '': {
      title: 'Plot Passport · Parcelles EUDR hors ligne, gratuit',
      description: 'Cartographiez les parcelles sans réseau, faites confirmer les limites par les voisins et exportez le fichier de géolocalisation EUDR (RDUE). Libre et gratuit.'
    },
    check: {
      title: 'Vérificateur de fichier GeoJSON EUDR · Plot Passport',
      description: `Vérifiez un fichier GeoJSON, KML, GPX, CSV ou KoboToolbox avec les ${RULES} règles du système de l’UE avant le dépôt. Réparations sûres en un clic. Rien n’est envoyé.`
    },
    verify: {
      title: 'Vérifier un passeport de parcelle · Plot Passport',
      description: 'Scannez le QR d’un certificat de parcelle ou déposez un passeport pour vérifier chaque signature et voir qui a confirmé la limite. Sans compte.'
    },
    docs: {
      title: 'Développeurs : format, moteur, CLI, serveur · Plot Passport',
      description: 'Le format ouvert d’historique de parcelle, le passeport signé, les codes QR, le moteur JavaScript, la ligne de commande et le serveur auto-hébergé. Licence MIT.'
    },
    privacy: {
      title: 'Confidentialité et sécurité · Plot Passport',
      description: 'Pas de compte, pas de serveur à nous, pas de statistiques. Ce qui reste sur le téléphone, ce qu’un passeport révèle, comment effacer un nom, et les crédits.'
    },
    404: { title: 'Page introuvable · Plot Passport', description: 'Cette page n’existe pas.' }
  }
};

export const absolute = (path, lang) => SITE + pageUrl(path, lang).slice(BASE.length);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function structured(path, lang) {
  const m = META[lang][path];
  const url = absolute(path, lang);
  const graph = [{ '@type': 'WebPage', '@id': url, url, name: m.title, description: m.description, inLanguage: lang, isPartOf: { '@id': SITE + '#site' } }];
  if (path === '') {
    graph.push(
      { '@type': 'WebSite', '@id': SITE + '#site', url: SITE, name: 'Plot Passport', inLanguage: LANGS },
      {
        '@type': 'SoftwareApplication', '@id': SITE + '#app', name: 'Plot Passport', url: SITE,
        description: META[lang][''].description,
        applicationCategory: 'BusinessApplication', operatingSystem: 'Web browser, Android, iOS, Windows, macOS, Linux',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' }, isAccessibleForFree: true,
        license: 'https://opensource.org/licenses/MIT', inLanguage: LANGS,
        image: SITE + `og-${lang}.jpg`,
        author: { '@type': 'Person', name: 'Ismael LADJOHOUNLOU' },
        sameAs: ['https://github.com/GeneralTradingSarl/plot-passport']
      }
    );
  }
  if (path === 'check') {
    graph.push({ '@type': 'WebApplication', name: lang === 'fr' ? 'Vérificateur de fichier EUDR' : 'EUDR file checker', url, applicationCategory: 'BusinessApplication', operatingSystem: 'Web browser', offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' }, isAccessibleForFree: true, inLanguage: lang });
  }
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
}

/** The <head> tags of one page, as HTML. */
export function headTags(path, lang, { verification } = {}) {
  const m = META[lang][path];
  const notFound = path === '404';
  const url = notFound ? null : absolute(path, lang);
  const image = SITE + `og-${lang}.jpg`;
  const tags = [
    `<title>${esc(m.title)}</title>`,
    `<meta name="description" content="${esc(m.description)}" />`
  ];
  if (notFound) tags.push('<meta name="robots" content="noindex" />');
  else {
    tags.push(`<link rel="canonical" href="${url}" />`);
    for (const l of LANGS) tags.push(`<link rel="alternate" hreflang="${l}" href="${absolute(path, l)}" />`);
    tags.push(`<link rel="alternate" hreflang="x-default" href="${absolute(path, 'en')}" />`);
  }
  tags.push(
    '<meta property="og:site_name" content="Plot Passport" />',
    '<meta property="og:type" content="website" />',
    `<meta property="og:title" content="${esc(m.title)}" />`,
    `<meta property="og:description" content="${esc(m.description)}" />`,
    ...(url ? [`<meta property="og:url" content="${url}" />`] : []),
    `<meta property="og:image" content="${image}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    `<meta property="og:image:alt" content="${esc(lang === 'fr' ? 'Plot Passport : une parcelle de cacao tracée sur une vraie carte près de Soubré' : 'Plot Passport: a cocoa plot outlined on a real map near Soubré')}" />`,
    `<meta property="og:locale" content="${lang === 'fr' ? 'fr_FR' : 'en_GB'}" />`,
    `<meta property="og:locale:alternate" content="${lang === 'fr' ? 'en_GB' : 'fr_FR'}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${esc(m.title)}" />`,
    `<meta name="twitter:description" content="${esc(m.description)}" />`,
    `<meta name="twitter:image" content="${image}" />`
  );
  if (verification) tags.push(`<meta name="google-site-verification" content="${esc(verification)}" />`);
  if (!notFound) tags.push(`<script type="application/ld+json">${structured(path, lang)}</script>`);
  return tags.join('\n    ');
}

/** Keeps the title, description and canonical address right after moving between pages in the browser. */
export function applyHead(path, lang) {
  const m = (META[lang] || META.en)[PAGES.includes(path) ? path : '404'];
  document.title = m.title;
  document.documentElement.lang = lang;
  const set = (sel, attr, value) => { const el = document.head.querySelector(sel); if (el) el.setAttribute(attr, value); };
  set('meta[name="description"]', 'content', m.description);
  if (PAGES.includes(path)) {
    set('link[rel="canonical"]', 'href', absolute(path, lang));
    set('meta[property="og:url"]', 'content', absolute(path, lang));
  }
}
