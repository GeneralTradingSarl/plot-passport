import { useMemo } from 'preact/hooks';
import * as E from '@plot-passport/engine';
import { L, useApp } from '../state.js';
import { href } from '../router.js';
import * as I from '../ui/icons.jsx';

/* A village of farm plots, drawn as a cadastral sketch: shared corners, irregular edges, one plot in focus. */
function HeroArt() {
  const { cells, main } = useMemo(() => {
    const rnd = (k) => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
    const cols = 6, rows = 7, x0 = -70, y0 = -60, dx = 140, dy = 128;
    const v = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const edge = r === 0 || c === 0 || r === rows - 1 || c === cols - 1;
      const jx = edge ? 0 : (rnd(r * 17 + c) - 0.5) * 58, jy = edge ? 0 : (rnd(r * 31 + c * 7 + 3) - 0.5) * 50;
      v.push([x0 + c * dx + r * 14 + jx, y0 + r * dy - c * 9 + jy]);
    }
    const at = (r, c) => v[r * cols + c];
    const cells = [];
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const ring = [at(r, c), at(r, c + 1), at(r + 1, c + 1), at(r + 1, c)];
      if (rnd(r * 5 + c * 11) > 0.62 && !(r === 2 && c === 2)) {
        // Some fields are split along a diagonal, as inherited plots often are.
        cells.push({ ring: [ring[0], ring[1], ring[2]], r, c, t: 0 }, { ring: [ring[0], ring[2], ring[3]], r, c, t: 1 });
      } else cells.push({ ring, r, c, t: 0 });
    }
    const d = (ring) => 'M' + ring.map(q => q.map(n => n.toFixed(1)).join(',')).join('L') + 'Z';
    return { cells: cells.map((x, k) => ({ ...x, k, d: d(x.ring) })), main: cells.map(x => ({ ...x, d: d(x.ring) })).find(x => x.r === 2 && x.c === 2) };
  }, []);
  const tints = ['#cfe3d7', '#b9d6c4', '#e6ddc8', '#d9e8de', '#c8dccd', '#ecdfca', '#d6e3c9'];
  return (
    <div class="hero-art" aria-hidden="true">
      <svg class="terrain" viewBox="0 0 600 620" preserveAspectRatio="xMidYMid slice">
        <defs>
          <pattern id="rows" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><path d="M0 4.5h9" stroke="#1f5d45" stroke-opacity=".13" stroke-width="1.2" /></pattern>
          <pattern id="rows2" width="11" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)"><circle cx="5.5" cy="5.5" r="1.3" fill="#1f5d45" fill-opacity=".16" /></pattern>
        </defs>
        {cells.map((x) => <g><path d={x.d} fill={tints[(x.k * 3 + x.r) % tints.length]} stroke="#1f5d45" stroke-opacity=".38" stroke-width="1.3" stroke-linejoin="round" /><path d={x.d} fill={x.k % 3 ? 'url(#rows)' : 'url(#rows2)'} /></g>)}
        <path d="M-10 548 C 120 500, 210 590, 330 530 S 520 470, 620 500" fill="none" stroke="#2c5a86" stroke-opacity=".45" stroke-width="7" stroke-linecap="round" />
        <path d="M120 -10 C 150 120, 110 260, 175 400 S 230 560, 210 640" fill="none" stroke="#a88a5a" stroke-opacity=".45" stroke-width="3" stroke-dasharray="2 7" stroke-linecap="round" />
        {main && <g>
          <path d={main.d} fill="#1f5d45" fill-opacity=".22" stroke="#1f5d45" stroke-width="3.2" stroke-linejoin="round" />
          {main.ring.map(q => <circle cx={q[0]} cy={q[1]} r="7" fill="#e07a4f" stroke="#fff" stroke-width="2.6" />)}
        </g>}
      </svg>
      <div class="float-card" style="left:6%;top:6%;max-width:62%">
        <div class="row" style="gap:10px"><span class="chip ok"><span class="dot" />{L('Signature valid', 'Signature valide')}</span></div>
        <div style="margin-top:8px;font-weight:650">Zahia cocoa block A</div>
        <div class="mono tiny muted">PP-CI-7KQ4-M2XD · 1.95 ha</div>
      </div>
      <div class="float-card" style="right:5%;top:63%">
        <div class="row" style="gap:8px"><I.IconUsers style="width:18px;height:18px;color:var(--brand)" /><b>{L('Neighbour co-signed', 'Voisin a co-signé')}</b></div>
        <div class="tiny muted">{L('East boundary · from their own phone', 'Limite est · depuis son propre téléphone')}</div>
      </div>
      <div class="float-card" style="left:6%;bottom:6%">
        <div class="tiny muted">{L('EU geolocation file', 'Fichier de géolocalisation UE')}</div>
        <div class="row" style="gap:8px;margin-top:2px"><I.IconCheck style="width:18px;height:18px;color:var(--ok)" /><b>{L(`0 errors · ${E.RULES.length} rules`, `0 erreur · ${E.RULES.length} règles`)}</b></div>
      </div>
    </div>
  );
}

function Chain() {
  const items = [
    ['plot.create', L('Plot created', 'Parcelle créée')],
    ['plot.geometry', L('Boundary walked, GPS 3 to 6 m', 'Limite marchée, GPS 3 à 6 m')],
    ['plot.neighbour', L('Neighbour agrees: east side', 'Voisin d’accord : côté est')],
    ['plot.cosign', L('Signed from the neighbour’s phone', 'Signé depuis le téléphone du voisin')]
  ];
  return (
    <div class="stack s2">
      {items.map(([type, label], i) => (
        <div class="row" style="gap:14px">
          <div class="mono tiny" style="width:64px;color:var(--ink-3)">#{i + 1}</div>
          <div class="card flat tight grow" style="padding:12px 14px">
            <div class="row between"><b class="small">{label}</b><span class="mono tiny muted">{type}</span></div>
            <div class="mono tiny muted" style="margin-top:4px">prev {['0000…0000', '9f2c…41ab', '3e07…c95d', 'b81a…07f2'][i]} → {['9f2c…41ab', '3e07…c95d', 'b81a…07f2', '5d4e…a913'][i]}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Home() {
  const s = useApp();
  const pillars = [
    [I.IconWalk, L('In the field', 'Sur le terrain'), L('Works with no network, on any phone.', 'Marche sans réseau, sur tout téléphone.'), [
      L('Walk the boundary, stand at each corner, or take one point', 'Marcher la limite, se poster à chaque coin, ou prendre un point'),
      L('GPS fixes averaged and graded, warm-up jumps removed', 'Relevés GPS moyennés et notés, sauts de démarrage retirés'),
      L('French and English, large buttons, readable in the sun', 'Français et anglais, gros boutons, lisible au soleil')
    ]],
    [I.IconShield, L('Trust you can check', 'Une confiance vérifiable'), L('Every entry is chained and signed.', 'Chaque entrée est chaînée et signée.')],
    [I.IconExport, L('Ready to file', 'Prêt à déposer'), L('Files that pass the EU system’s published checks.', 'Des fichiers qui passent les contrôles publiés du système de l’UE.')]
  ];
  pillars[1].push([
    L('Neighbours confirm the boundary and co-sign from their own phone', 'Les voisins confirment la limite et co-signent depuis leur téléphone'),
    L('Any change after the fact breaks the history, and shows where', 'Toute modification après coup casse l’historique, et montre où'),
    L('A QR code on the paper certificate checks offline', 'Un code QR sur le certificat papier se vérifie hors ligne')
  ]);
  pillars[2].push([
    L(`${E.RULES.length} checks against the EU rules, with one-tap repairs`, `${E.RULES.length} contrôles selon les règles de l’UE, réparations en un geste`),
    L('Overlaps, duplicates and points over 4 ha found before filing', 'Chevauchements, doublons et points de plus de 4 ha trouvés avant le dépôt'),
    L('Split by country and commodity, under 25 MB, with an evidence pack', 'Découpé par pays et produit, sous 25 Mo, avec un dossier de preuves')
  ]);
  return (
    <>
      <section class="hero">
        <div class="container hero-grid">
          <div class="fade-in">
            <p class="eyebrow">{L('EU deforestation rules · free and open source', 'Règlement européen sur la déforestation · libre et gratuit')}</p>
            <h1 class="display h-xl" style="margin:16px 0 20px">{L('The plot record farmers keep, and the EU accepts.', 'Le dossier de parcelle que le paysan garde, et que l’UE accepte.')}</h1>
            <p class="lede">{L('Map a farm plot with no network. Have the neighbours confirm the boundary. Keep a signed record that cannot be changed in secret, and file it without a single rejected decimal.', 'Cartographiez une parcelle sans réseau. Faites confirmer la limite par les voisins. Gardez un dossier signé qu’on ne peut pas modifier en cachette, et déposez-le sans une seule décimale refusée.')}</p>
            <div class="ctas">
              <a class="btn primary lg" href={href('app')}>{s.identity ? L('Open my plots', 'Ouvrir mes parcelles') : L('Start mapping, free', 'Commencer, gratuitement')}</a>
              <a class="btn lg" href={href('check')}><I.IconFile />{L('Check an EUDR file', 'Vérifier un fichier EUDR')}</a>
            </div>
            <div class="trust-row">
              <span><I.IconOffline />{L('Works offline', 'Hors ligne')}</span>
              <span><I.IconLock />{L('Nothing uploaded', 'Rien n’est envoyé')}</span>
              <span><I.IconCode />{L('MIT licence', 'Licence MIT')}</span>
              <span><I.IconGlobe />{L('English and French', 'Français et anglais')}</span>
            </div>
          </div>
          <HeroArt />
        </div>
      </section>

      <section class="section tight">
        <div class="container">
          <div class="deadline">
            <div><div class="eyebrow" style="color:var(--ink-3)">{L('Applies from', 'S’applique dès le')}</div><div class="d">{L('30 December 2026', '30 décembre 2026')}</div><p class="small muted">{L('Large and medium operators and traders placing cattle, cocoa, coffee, oil palm, rubber, soya or wood on the EU market.', 'Grands et moyens opérateurs et négociants qui mettent sur le marché de l’UE bovins, cacao, café, palmier à huile, caoutchouc, soja ou bois.')}</p></div>
            <div><div class="eyebrow" style="color:var(--ink-3)">{L('Then', 'Puis')}</div><div class="d">{L('30 June 2027', '30 juin 2027')}</div><p class="small muted">{L('Micro and small enterprises.', 'Micro et petites entreprises.')}</p></div>
            <div><div class="eyebrow" style="color:var(--ink-3)">{L('Cut-off date', 'Date butoir')}</div><div class="d">{L('31 December 2020', '31 décembre 2020')}</div><p class="small muted">{L('Land must not have been deforested after this date. Each plot needs its location to prove it.', 'Aucune déforestation après cette date. Chaque parcelle doit avoir sa position pour le prouver.')}</p></div>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="container">
          <div style="max-width:760px;margin-bottom:40px">
            <p class="eyebrow">{L('Why this exists', 'Pourquoi ce projet')}</p>
            <h2 class="display h-lg" style="margin-top:12px">{L('Today the farmer is mapped, filed and forgotten.', 'Aujourd’hui le paysan est cartographié, déclaré, puis oublié.')}</h2>
            <p class="lede" style="margin-top:16px;max-width:60ch">{L('Plots are traced by people who never meet the neighbours, files bounce for a reversed coordinate, and the farmer never sees the record that decides whether their cocoa can be sold. Plot Passport puts the record in the farmer’s hands, makes it checkable by anyone, and makes it right for the EU system.', 'Les parcelles sont relevées par des gens qui ne rencontrent jamais les voisins, les fichiers sont refusés pour une coordonnée inversée, et le paysan ne voit jamais le dossier qui décide si son cacao peut être vendu. Plot Passport met le dossier entre les mains du paysan, le rend vérifiable par tous, et le rend juste pour le système de l’UE.')}</p>
          </div>
          <div class="grid three">
            {pillars.map(([Icon, title, sub, list]) => (
              <div class="pillar">
                <div class="ico"><Icon /></div>
                <h3>{title}</h3>
                <p class="muted">{sub}</p>
                <ul>{list.map(x => <li>{x}</li>)}</ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section class="section" style="background:var(--paper-2);border-top:1px solid var(--line);border-bottom:1px solid var(--line)">
        <div class="container">
          <p class="eyebrow">{L('How it works', 'Comment ça marche')}</p>
          <h2 class="display h-lg" style="margin:12px 0 36px">{L('Four steps, one passport.', 'Quatre étapes, un passeport.')}</h2>
          <div class="steps">
            <div class="step"><h4>{L('Map', 'Cartographier')}</h4><p>{L('Walk the boundary with the farmer. The app averages the GPS, flags jumps and warns if you are in a vehicle.', 'Marchez la limite avec le paysan. L’appli moyenne le GPS, signale les sauts et prévient si vous êtes en véhicule.')}</p></div>
            <div class="step"><h4>{L('Confirm', 'Confirmer')}</h4><p>{L('Each neighbour agrees or disputes their side. A dispute is recorded, never hidden, and can be resolved later.', 'Chaque voisin approuve ou conteste son côté. Une contestation est enregistrée, jamais cachée, et peut être réglée plus tard.')}</p></div>
            <div class="step"><h4>{L('Sign', 'Signer')}</h4><p>{L('The record is chained entry by entry and signed. Neighbours co-sign by scanning a QR code: no network, no account.', 'Le dossier est chaîné entrée par entrée et signé. Les voisins co-signent en scannant un code QR : sans réseau, sans compte.')}</p></div>
            <div class="step"><h4>{L('File', 'Déposer')}</h4><p>{L('Export the GeoJSON the EU Information System expects, split as it requires, with an evidence pack to keep five years.', 'Exportez le GeoJSON attendu par le système d’information de l’UE, découpé comme il l’exige, avec un dossier de preuves à garder cinq ans.')}</p></div>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="container grid two" style="gap:56px;align-items:center">
          <div>
            <p class="eyebrow">{L('Tamper-evident by design', 'Infalsifiable par construction')}</p>
            <h2 class="display h-lg" style="margin:12px 0 16px">{L('Change one entry, and everyone can see it.', 'Modifiez une entrée, et tout le monde le voit.')}</h2>
            <p class="lede" style="max-width:52ch">{L('Each entry carries the fingerprint of the one before. A passport is signed over the last fingerprint, so it vouches for the whole history. Checking takes a second and needs no server, no account and no trust in us.', 'Chaque entrée porte l’empreinte de la précédente. Le passeport est signé sur la dernière empreinte : il garantit tout l’historique. La vérification prend une seconde et ne demande ni serveur, ni compte, ni confiance en nous.')}</p>
            <div class="stack s2" style="margin-top:22px">
              <div class="row"><I.IconCheck style="width:20px;color:var(--ok)" /><span>{L('Names are kept apart from the history: a person can be erased and the signatures still hold.', 'Les noms sont gardés à part de l’historique : on peut effacer une personne, les signatures tiennent toujours.')}</span></div>
              <div class="row"><I.IconCheck style="width:20px;color:var(--ok)" /><span>{L('Signing keys never leave the phone, not even to us.', 'Les clés de signature ne quittent jamais le téléphone, même pas vers nous.')}</span></div>
              <div class="row"><I.IconCheck style="width:20px;color:var(--ok)" /><span>{L('Organisations publish a signed list of their agents’ keys, with revocations.', 'Les organisations publient la liste signée des clés de leurs agents, avec les révocations.')}</span></div>
            </div>
          </div>
          <Chain />
        </div>
      </section>

      <section class="section tight">
        <div class="container">
          <div class="band">
            <div class="grid two" style="gap:40px;align-items:center">
              <div>
                <p class="eyebrow" style="color:var(--accent-2)">{L('Free tool · runs in your browser', 'Outil gratuit · tourne dans votre navigateur')}</p>
                <h2 class="display h-lg" style="margin:12px 0 14px">{L('Already have a GeoJSON? Check it now.', 'Vous avez déjà un GeoJSON ? Vérifiez-le maintenant.')}</h2>
                <p class="muted" style="max-width:52ch">{L('Drop a GeoJSON, KML, GPX, CSV or KoboToolbox export. See every problem in plain words, repair what is safe in one tap, and download files split the way the EU system wants. The file never leaves your computer.', 'Déposez un GeoJSON, KML, GPX, CSV ou un export KoboToolbox. Voyez chaque problème en mots simples, réparez ce qui est sûr en un geste, et téléchargez des fichiers découpés comme le veut le système de l’UE. Le fichier ne quitte jamais votre ordinateur.')}</p>
                <div class="row wrap" style="margin-top:22px"><a class="btn primary lg" href={href('check')}>{L('Open the file checker', 'Ouvrir le vérificateur')}</a><a class="btn lg" href={href('verify')}>{L('Verify a passport', 'Vérifier un passeport')}</a></div>
              </div>
              <pre class="code" style="margin:0;background:rgba(255,255,255,.06)">{L(`$ plot-passport check coop.geojson
GeoJSON: 13 plot(s), 3.5 KB as an EU file,
11 producer(s)

4. Dignago east cocoa
   x The boundary crosses itself. …
     [Put the corners in order]

7. Galebre big cocoa
   x This plot is 7.5 ha but is given
     as a single point. …

Between plots:
   ! Plots "Zahia cocoa block A" and "Zahia north cocoa"
     overlap by about 1,718 m². …

9/13 plots ready for the EU file; 4 error(s).`, `$ plot-passport check coop.geojson --lang fr
GeoJSON: 13 parcelle(s), 3.5 KB au format UE,
11 producteur(s)

4. Dignago east cocoa
   x La limite se croise elle-même. …
     [Remettre les coins dans l’ordre]

7. Galebre big cocoa
   x Cette parcelle fait 7,5 ha mais elle est donnée
     par un seul point. …

Entre parcelles :
   ! Les parcelles « Zahia cocoa block A » et « Zahia north
     cocoa » se chevauchent sur environ 1 718 m². …

9/13 parcelles prêtes pour le fichier UE; 4 erreur(s).`)}</pre>
            </div>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="container grid three">
          <div class="pillar"><div class="ico"><I.IconCode /></div><h3>{L('Open format', 'Format ouvert')}</h3><p class="muted">{L('A documented JSON format, an engine you can embed, and a command line for scripts and pipelines.', 'Un format JSON documenté, un moteur à intégrer, et une ligne de commande pour vos scripts.')}</p><a href={href('docs')}>{L('Read the format', 'Lire le format')} →</a></div>
          <div class="pillar"><div class="ico"><I.IconSync /></div><h3>{L('Your own server', 'Votre propre serveur')}</h3><p class="muted">{L('Sync your agents’ phones through a server you host. It stores histories without names, and the names only encrypted.', 'Synchronisez les téléphones de vos agents via un serveur que vous hébergez. Il garde les historiques sans noms, et les noms seulement chiffrés.')}</p><a href={href('docs') + '?s=server'}>{L('Self-host it', 'L’héberger')} →</a></div>
          <div class="pillar"><div class="ico"><I.IconLeaf /></div><h3>{L('Honest about limits', 'Honnête sur ses limites')}</h3><p class="muted">{L('A passport records who confirmed a boundary. It is not a land title, and it does not judge deforestation: it carries the results of the tools that do.', 'Un passeport dit qui a confirmé une limite. Ce n’est pas un titre foncier, et il ne juge pas la déforestation : il porte les résultats des outils qui le font.')}</p><a href={href('privacy')}>{L('Privacy and security', 'Confidentialité et sécurité')} →</a></div>
        </div>
      </section>
    </>
  );
}
