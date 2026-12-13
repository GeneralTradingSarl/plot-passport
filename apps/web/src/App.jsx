import { Suspense } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import { useApp, L, setTheme, createIdentity, loadDemo, batchIssues, view } from './state.js';
import { useRoute, href, go, switchLang, PAGES } from './router.js';
import { applyHead } from './seo.js';
import { Toasts, toast } from './ui/kit.jsx';
import * as I from './ui/icons.jsx';

/* Pages load when first shown. `load` lets the start-up fetch the page already written in the
 * HTML before drawing it, so it never blinks through a loading state. */
function lazy(loader) {
  let C = null, err = null, p = null;
  const load = () => p || (p = loader().then(m => { C = m.default; }, e => { err = e; }));
  function Page(props) { if (err) throw err; if (C) return <C {...props} />; throw load(); }
  Page.load = load;
  return Page;
}
const Home = lazy(() => import('./pages/Home.jsx'));
const Check = lazy(() => import('./pages/Check.jsx'));
const Verify = lazy(() => import('./pages/Verify.jsx'));
const Cosign = lazy(() => import('./pages/Cosign.jsx'));
const Docs = lazy(() => import('./pages/Docs.jsx'));
const Privacy = lazy(() => import('./pages/Privacy.jsx'));
const Plots = lazy(() => import('./pages/Plots.jsx'));
const NewPlot = lazy(() => import('./pages/NewPlot.jsx'));
const Capture = lazy(() => import('./pages/Capture.jsx'));
const PlotDetail = lazy(() => import('./pages/PlotDetail.jsx'));
const Certificate = lazy(() => import('./pages/Certificate.jsx'));
const Review = lazy(() => import('./pages/Review.jsx'));
const Export = lazy(() => import('./pages/Export.jsx'));
const Team = lazy(() => import('./pages/Team.jsx'));
const Settings = lazy(() => import('./pages/Settings.jsx'));

const Loading = () => <div class="container" style="padding:80px 20px"><div class="skeleton" style="height:28px;width:40%;margin-bottom:18px" /><div class="skeleton" style="height:180px" /></div>;

const SITE_PAGES = { '': Home, check: Check, verify: Verify, cosign: Cosign, docs: Docs, privacy: Privacy };
export function pageFor(route) {
  const top = route.parts[0] || '';
  if (route.hash) return top === 'app' ? null : SITE_PAGES[top] || Home;
  return PAGES.includes(route.path) ? SITE_PAGES[route.path] : NotFound;
}
/** Fetches the code of the page in the address, so the first drawing is the finished page. */
export const preload = (route) => { const P = pageFor(route); return P && P.load ? P.load() : Promise.resolve(); };

export function App() {
  const s = useApp();
  const route = useRoute();
  const [top] = route.parts;
  useEffect(() => { if (route.hash) document.title = titleFor(top); else applyHead(route.path, s.lang); }, [route.path, route.hash, s.lang]);
  const Page = pageFor(route);
  const page = Page ? <SiteShell route={route}><Page route={route} /></SiteShell> : <AppShell route={route} />;
  return <><Suspense fallback={<Loading />}>{page}</Suspense><Toasts /></>;
}

export function NotFound() {
  return (
    <div class="container narrow section tight fade-in" style="min-height:50vh">
      <p class="eyebrow">404</p>
      <h1 class="display h-lg" style="margin:12px 0 14px">{L('This page does not exist.', 'Cette page n’existe pas.')}</h1>
      <p class="lede">{L('The address may be mistyped, or the page has moved.', 'L’adresse est peut-être mal tapée, ou la page a changé de place.')}</p>
      <div class="row wrap" style="margin-top:24px"><a class="btn primary" href={href('')}>{L('Home page', 'Accueil')}</a><a class="btn" href={href('check')}>{L('File checker', 'Vérificateur')}</a><a class="btn" href={href('app')}>{L('Open the app', 'Ouvrir l’appli')}</a></div>
    </div>
  );
}

function titleFor(top) {
  const t = { check: L('EUDR file checker', 'Vérificateur de fichier EUDR'), verify: L('Verify a passport', 'Vérifier un passeport'), cosign: L('Co-sign a boundary', 'Co-signer une limite'), docs: L('Developers', 'Développeurs'), privacy: L('Privacy and security', 'Confidentialité et sécurité'), app: L('Field app', 'Appli terrain') }[top];
  return (t ? t + ' · ' : '') + 'Plot Passport';
}

/* ---------------- Site ---------------- */
export function LangTheme({ compact }) {
  const s = useApp();
  return (
    <div class="row" style="gap:6px">
      <div class="seg" role="group" aria-label={L('Language', 'Langue')}>
        <button aria-pressed={s.lang === 'en'} onClick={() => switchLang('en')}>EN</button>
        <button aria-pressed={s.lang === 'fr'} onClick={() => switchLang('fr')}>FR</button>
      </div>
      {!compact && <button class="btn ghost icon sm" aria-label={L('Switch theme', 'Changer de thème')} onClick={() => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark')}>
        {typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? <I.IconSun /> : <I.IconMoon />}
      </button>}
    </div>
  );
}

export function SiteShell({ route, children }) {
  const top = route.hash ? route.parts[0] : route.path;
  const link = (path, label) => <a href={href(path)} aria-current={(top || '') === path ? 'page' : undefined}>{label}</a>;
  return (
    <div class="site">
      <header class="topbar">
        <div class="topbar-in">
          <a class="brand" href={href('')}><I.Logo /><b>Plot Passport</b></a>
          <nav class="nav" aria-label={L('Main', 'Principal')}>
            {link('', L('Product', 'Produit'))}
            {link('check', L('File checker', 'Vérificateur'))}
            {link('verify', L('Verify', 'Vérifier'))}
            {link('docs', L('Developers', 'Développeurs'))}
          </nav>
          <div class="grow" />
          <LangTheme />
          <a class="btn primary sm" href={href('app')}>{L('Open the app', 'Ouvrir l’appli')}</a>
        </div>
      </header>
      <main>{children}</main>
      <Footer />
    </div>
  );
}

export function Footer() {
  return (
    <footer class="footer">
      <div class="container footer-grid">
        <div class="stack s2">
          <a class="brand" href={href('')}><I.Logo /><b>Plot Passport</b></a>
          <p style="max-width:42ch">{L('The farm plot record farmers keep and the EU accepts. Free and open source under the MIT licence.', 'Le dossier de parcelle que le paysan garde et que l’UE accepte. Libre et gratuit, sous licence MIT.')}</p>
          <p class="tiny">{L('Built by', 'Conçu par')} Ismael LADJOHOUNLOU · v{__APP_VERSION__}</p>
        </div>
        <div><h4>{L('Product', 'Produit')}</h4><ul>
          <li><a href={href('app')}>{L('Field app', 'Appli terrain')}</a></li>
          <li><a href={href('check')}>{L('EUDR file checker', 'Vérificateur EUDR')}</a></li>
          <li><a href={href('verify')}>{L('Verify a passport', 'Vérifier un passeport')}</a></li>
          <li><a href={href('cosign')}>{L('Co-sign as a neighbour', 'Co-signer en voisin')}</a></li>
        </ul></div>
        <div><h4>{L('Open source', 'Code ouvert')}</h4><ul>
          <li><a href="https://github.com/GeneralTradingSarl/plot-passport">GitHub</a></li>
          <li><a href={href('docs')}>{L('Format and API', 'Format et API')}</a></li>
          <li><a href={href('docs#cli')}>{L('Command line', 'Ligne de commande')}</a></li>
          <li><a href={href('docs#server')}>{L('Self-hosted server', 'Serveur auto-hébergé')}</a></li>
        </ul></div>
        <div><h4>{L('Trust', 'Confiance')}</h4><ul>
          <li><a href={href('privacy')}>{L('Privacy and security', 'Confidentialité et sécurité')}</a></li>
          <li><a href={href('docs#rules')}>{L('Every rule we check', 'Toutes les règles vérifiées')}</a></li>
          <li><a href={href('privacy#credits')}>{L('Credits and licences', 'Crédits et licences')}</a></li>
        </ul></div>
      </div>
      <div class="container tiny" style="margin-top:28px">
        {L('Plot Passport is not affiliated with the European Union. A plot passport records who confirmed a boundary; it is not a land title.', 'Plot Passport n’est pas lié à l’Union européenne. Un passeport de parcelle dit qui a confirmé une limite ; ce n’est pas un titre foncier.')}
      </div>
    </footer>
  );
}

/* ---------------- App ---------------- */
function AppShell({ route }) {
  const s = useApp();
  const [, sub, arg, extra] = route.parts;
  if (!s.ready) return <Loading />;
  if (!s.identity) return <Welcome />;
  const reviewCount = s.plots.filter(p => p.conflictOf).length + s.plots.filter(p => !p.conflictOf && view(p).st.neighbours.some(n => n.status === 'disputed')).length;
  let page;
  if (!sub) page = <Plots route={route} />;
  else if (sub === 'new') page = <NewPlot route={route} />;
  else if (sub === 'plot' && extra === 'capture') page = <Capture plotKey={arg} route={route} />;
  else if (sub === 'plot' && extra === 'certificate') page = <Certificate plotKey={arg} route={route} />;
  else if (sub === 'plot') page = <PlotDetail plotKey={arg} route={route} />;
  else page = { review: <Review />, export: <Export />, team: <Team />, settings: <Settings route={route} /> }[sub] || <Plots route={route} />;
  const items = [
    ['', L('Plots', 'Parcelles'), I.IconPlots, s.plots.length, L('Plots', 'Parcelles')],
    ['review', L('Review', 'À revoir'), I.IconReview, reviewCount, L('Review', 'Revoir')],
    ['export', L('EU export', 'Export UE'), I.IconExport, 0, L('Export', 'Export')],
    ['team', L('Keys and team', 'Clés et équipe'), I.IconKey, 0, L('Keys', 'Clés')],
    ['settings', L('Settings', 'Réglages'), I.IconSettings, 0, L('Settings', 'Réglages')]
  ];
  const cur = sub === 'plot' || sub === 'new' ? '' : sub || '';
  return (
    <div class="app">
      <aside class="side">
        <a class="brand" href={href('')}><I.Logo /><b>Plot Passport</b></a>
        {items.map(([p, label, Icon, count]) => (
          <a class="item" href={href('app/' + p)} aria-current={cur === p ? 'page' : undefined}><Icon />{label}{count ? <span class="count" style={p === '' ? 'background:var(--paper-2);color:var(--ink-3)' : ''}>{count}</span> : null}</a>
        ))}
        <a class="item" href={href('app/new')} style="margin-top:10px;background:var(--brand);color:var(--brand-ink)"><I.IconPlus />{L('New plot', 'Nouvelle parcelle')}</a>
        <div class="who">
          <div style="font-weight:620">{s.identity.name || L('Unnamed', 'Sans nom')}</div>
          <div class="muted">{s.identity.organisation || L('No organisation', 'Sans organisation')}</div>
          <div class="mono tiny muted" style="margin-top:6px">{L('Key', 'Clé')} {s.identity.keyId}</div>
          <div class="row" style="margin-top:10px;justify-content:space-between">
            <span class={'chip ' + (s.online ? 'ok' : 'warn')}><span class="dot" />{s.online ? L('Online', 'En ligne') : L('Offline', 'Hors ligne')}</span>
            <LangTheme compact />
          </div>
        </div>
      </aside>
      <div class="main">
        <div class="mobile-top no-print">
          <a class="brand" href={href('')}><I.Logo /><b>Plot Passport</b></a>
          <div class="row" style="gap:6px">{!s.online && <span class="chip warn"><I.IconOffline style="width:14px;height:14px" />{L('Offline', 'Hors ligne')}</span>}<LangTheme compact /></div>
        </div>
        <Suspense fallback={<Loading />}>{page}</Suspense>
      </div>
      <nav class="tabbar no-print" aria-label={L('App', 'Appli')}>
        {items.map(([p, label, Icon, count, shortLabel]) => <a href={href('app/' + p)} aria-current={cur === p ? 'page' : undefined} aria-label={label}><Icon /><span>{shortLabel}</span>{count && p ? <span class="count">{count}</span> : null}</a>)}
      </nav>
    </div>
  );
}

function Welcome() {
  const s = useApp();
  const [name, setName] = useState('');
  const [org, setOrg] = useState('');
  const [role, setRole] = useState('agent');
  const [busy, setBusy] = useState(false);
  const start = async (demo) => {
    setBusy(true);
    try {
      await createIdentity({ name: name.trim() || (demo ? L('Demo field officer', 'Agent de démonstration') : ''), organisation: org.trim(), role });
      if (demo) { const n = await loadDemo(); toast(L(`${n} demo plots loaded`, `${n} parcelles de démonstration chargées`)); }
      go('app');
    } catch (e) { toast(e.message); setBusy(false); }
  };
  const roles = [
    ['farmer', L('I farm', 'Je cultive'), L('Map your own plots and keep the record.', 'Cartographiez vos parcelles et gardez le dossier.')],
    ['agent', L('Field agent', 'Agent de terrain'), L('Map plots for many farmers.', 'Cartographiez pour beaucoup de producteurs.')],
    ['organisation', L('Organisation', 'Organisation'), L('Cooperative, exporter or buyer.', 'Coopérative, exportateur ou acheteur.')]
  ];
  return (
    <div class="site">
      <header class="topbar"><div class="topbar-in"><a class="brand" href={href('')}><I.Logo /><b>Plot Passport</b></a><div class="grow" /><LangTheme /></div></header>
      <div class="container narrow section tight fade-in">
        <p class="eyebrow">{L('Set up this device', 'Préparer cet appareil')}</p>
        <h1 class="display h-lg" style="margin:10px 0 12px">{L('Your records stay on this phone.', 'Vos dossiers restent sur ce téléphone.')}</h1>
        <p class="lede">{L('We create a signing key that never leaves this device. Every plot you record is signed with it, so anyone can check later that nothing was changed.', 'Nous créons une clé de signature qui ne quitte jamais cet appareil. Chaque parcelle enregistrée est signée avec elle : chacun pourra vérifier plus tard que rien n’a été modifié.')}</p>
        <div class="card pad-lg stack s4" style="margin-top:28px">
          <div class="grid three">
            {roles.map(([k, t, d]) => (
              <button class="card flat tight" style={'text-align:left;cursor:pointer;' + (role === k ? 'border-color:var(--brand);box-shadow:0 0 0 3px color-mix(in srgb,var(--brand) 18%,transparent)' : '')} onClick={() => setRole(k)} aria-pressed={role === k}>
                <b>{t}</b><div class="small muted" style="margin-top:4px">{d}</div>
              </button>
            ))}
          </div>
          <div class="grid two">
            <label class="field"><span>{L('Your name', 'Votre nom')}</span><input class="input" value={name} onInput={(e) => setName(e.target.value)} placeholder={L('As people know you', 'Comme on vous connaît')} autocomplete="name" /></label>
            <label class="field"><span>{L('Organisation (optional)', 'Organisation (facultatif)')}</span><input class="input" value={org} onInput={(e) => setOrg(e.target.value)} placeholder={L('Cooperative, company…', 'Coopérative, société…')} autocomplete="organization" /></label>
          </div>
          <div class="note info"><I.IconLock />{L('Your name is written on the passports you sign. It is never sent anywhere unless you share a file.', 'Votre nom figure sur les passeports que vous signez. Il n’est envoyé nulle part, sauf si vous partagez un fichier.')}</div>
          <div class="row wrap">
            <button class="btn primary lg" disabled={busy || !name.trim()} onClick={() => start(false)}>{L('Create my key and start', 'Créer ma clé et commencer')}</button>
            <button class="btn lg" disabled={busy} onClick={() => start(true)}>{L('Try it with demo data', 'Essayer avec des données de démo')}</button>
          </div>
          {!s.online && <p class="small muted">{L('You are offline. That is fine: everything here works without a network.', 'Vous êtes hors ligne. Aucun souci : tout ici marche sans réseau.')}</p>}
        </div>
      </div>
    </div>
  );
}
