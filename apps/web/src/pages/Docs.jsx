/* Documentation: the format, the checks, the command line and the server, written to be implemented by others. */
import * as E from '@plot-passport/engine';
import { L, useApp } from '../state.js';
import { href } from '../router.js';
import * as I from '../ui/icons.jsx';

const EXAMPLES = {
  'projected-coordinates': { sample: '612345, 689012' }, 'missing-decimal': { sample: '5612345' }, 'geometry-type': { type: 'LineString' }, holes: { n: 1 },
  'area-type': { value: '2,5 ha' }, 'point-over-4ha': { ha: 6.2 }, 'property-case': { keys: 'area, producercountry' }, 'bad-country': { value: 'CIV' },
  'file-too-big': { size: '31 MB' }, 'producer-limit': { n: 1240, max: 1000, commodity: 'cocoa' }, tiny: { ha: 0.004 }, huge: { ha: 820 }, 'gps-spike': { n: 2 },
  dense: { n: 4800 }, 'outside-country': { countryName: 'Ghana', hint: '', km: 12 }, 'far-parts': { km: 38 }, 'low-accuracy': { m: 24 }, commodity: { value: 'cashew' },
  'boundary-disputed': { n: 1, names: '' }, 'area-changed': { pct: 35 }, 'shared-point': { n: 14 }, 'duplicate-plot': { a: 'Plot A', b: 'Plot B' }, overlap: { a: 'Plot A', b: 'Plot B', m: 1718 }
};

const EVENTS = () => [
  ['plot.create', L('Name, producer (person code), country, commodity, place, declared area.', 'Nom, producteur (code de personne), pays, produit, lieu, surface déclarée.')],
  ['plot.geometry', L('A location: GeoJSON geometry, method, GPS fixes with accuracy, and the repairs applied.', 'Une position : géométrie GeoJSON, méthode, relevés GPS avec précision, et les réparations appliquées.')],
  ['plot.update', L('A change of name, producer, commodity, place or declared area.', 'Un changement de nom, producteur, produit, lieu ou surface déclarée.')],
  ['plot.neighbour', L('A neighbour (person code) and side, agreed, disputed or not asked; or a natural boundary.', 'Un voisin (code de personne) et un côté, d’accord, contestant ou pas demandé ; ou une limite naturelle.')],
  ['plot.cosign', L('A neighbour’s signature, made on their own phone with their own key, over a given entry.', 'La signature d’un voisin, faite sur son propre téléphone avec sa propre clé, sur une entrée donnée.')],
  ['plot.witness', L('A witness (person code), role and statement.', 'Un témoin (code de personne), rôle et déclaration.')],
  ['plot.consent', L('Consent to share: with whom, why, until when, granted or withdrawn.', 'Accord de partage : avec qui, pourquoi, jusqu’à quand, accordé ou retiré.')],
  ['plot.note', L('Free text.', 'Texte libre.')],
  ['plot.risk', L('A deforestation-check result from an outside service, with the SHA-256 of its raw answer.', 'Un résultat de contrôle déforestation d’un service extérieur, avec le SHA-256 de sa réponse brute.')],
  ['plot.filing', L('The reference of a due diligence statement or simplified declaration.', 'La référence d’une déclaration de diligence ou d’une déclaration simplifiée.')],
  ['plot.dispute-resolve', L('How a dispute ended, with whom, and the decision’s reference.', 'Comment une contestation s’est terminée, avec qui, et la référence de la décision.')],
  ['plot.merge', L('Which of two diverging versions was kept, with the other one’s head hash.', 'Laquelle de deux versions divergentes a été gardée, avec le hash de tête de l’autre.')]
];

const ROUTES = [
  ['GET', '/health', '—', L('Liveness.', 'Vivacité.')],
  ['GET', '/api/rules', '—', L('The checks and their version.', 'Les contrôles et leur version.')],
  ['POST', '/api/check?lang=fr&filename=x.geojson', '—', L('Checks a file (raw body) and returns every issue, translated.', 'Vérifie un fichier (corps brut) et renvoie chaque problème, traduit.')],
  ['POST', '/api/verify', '—', L('Verifies a passport (JSON body).', 'Vérifie un passeport (corps JSON).')],
  ['GET', '/api/sync/state', L('device', 'appareil'), L('Organisation, plot count, cursor.', 'Organisation, nombre de parcelles, curseur.')],
  ['POST', '/api/sync/push', L('device', 'appareil'), L('{ plots: [{ id, events }] }. Diverging histories are kept apart, never overwritten.', '{ plots: [{ id, events }] }. Les historiques divergents sont gardés à part, jamais écrasés.')],
  ['GET', '/api/sync/pull?since=0&limit=500', L('device', 'appareil'), L('Histories changed since a cursor.', 'Historiques modifiés depuis un curseur.')],
  ['GET / PUT', '/api/sync/people', L('device', 'appareil'), L('The names, as one AES-GCM box { salt, iv, ct } the server cannot read. PUT carries the version it replaces.', 'Les noms, en une boîte AES-GCM { salt, iv, ct } que le serveur ne peut pas lire. Le PUT porte la version qu’il remplace.')],
  ['POST', '/api/sync/resolve', 'admin', L('Deletes a conflict copy once decided.', 'Supprime une copie en conflit une fois décidée.')],
  ['GET / POST', '/api/org/tokens', 'admin', L('Lists or creates device tokens.', 'Liste ou crée des jetons d’appareil.')],
  ['POST', '/api/org/tokens/revoke', 'admin', L('Revokes a token.', 'Révoque un jeton.')]
];

export default function Docs() {
  const s = useApp();
  const toc = [['start', L('In one minute', 'En une minute')], ['history', L('The plot history', 'L’historique de parcelle')], ['passport', L('The passport file', 'Le fichier passeport')], ['qr', L('QR codes', 'Codes QR')], ['people', L('Names and erasure', 'Noms et effacement')], ['keys', L('Keys and directories', 'Clés et annuaires')], ['rules', L('EU checks', 'Contrôles UE')], ['cli', L('Command line', 'Ligne de commande')], ['server', L('Sync server', 'Serveur de synchronisation')], ['limits', L('What it does not do', 'Ce qu’il ne fait pas')]];
  const go = (id) => (e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  return (
    <div class="wrap docs-grid fade-in" style="padding-top:40px;padding-bottom:80px">
      <nav class="toc">{toc.map(([id, t]) => <a href={'#' + id} onClick={go(id)}>{t}</a>)}</nav>
      <article class="prose">
        <div class="eyebrow">{L('Documentation', 'Documentation')}</div>
        <h1>{L('How Plot Passport works', 'Comment marche Plot Passport')}</h1>
        <p class="lead">{L('Everything here is open: the format, the checks and the code. Another tool can read and write the same files without asking anyone.', 'Tout ici est ouvert : le format, les contrôles et le code. Un autre outil peut lire et écrire les mêmes fichiers sans rien demander à personne.')}</p>

        <h2 id="start">{L('In one minute', 'En une minute')}</h2>
        <p>{L('A plot is a list of entries. Each entry says one thing that happened (created, measured, a neighbour agreed…) and carries the SHA-256 hash of the entry before it. Change one entry and every later hash breaks. A passport is that list, plus a summary, signed with the key of whoever issued it. Anyone can check it offline, on any device, with only this page or the command line.', 'Une parcelle est une liste d’entrées. Chaque entrée dit une chose qui s’est passée (créée, mesurée, un voisin d’accord…) et porte le hash SHA-256 de l’entrée précédente. Changez une entrée et tous les hash suivants cassent. Un passeport est cette liste, plus un résumé, signée avec la clé de qui l’a émis. Chacun peut le vérifier hors ligne, sur n’importe quel appareil, avec cette seule page ou la ligne de commande.')}</p>

        <h2 id="history">{L('The plot history (format v2)', 'L’historique de parcelle (format v2)')}</h2>
        <pre><code>{`{
  "v": 2,
  "plot": "PP-CI-7KQ2-MX4P",       ${L('// country + random code', '// pays + code aléatoire')}
  "seq": 3,                         ${L('// 1, 2, 3… no gaps', '// 1, 2, 3… sans trou')}
  "ts": 1765540800000,
  "type": "plot.neighbour",
  "by": "p_3f1c…",                  ${L('// person code of the recorder', '// code de personne de l’agent')}
  "data": { "person": "p_9a07…", "side": "east", "status": "agreed" },
  "prev": "<hash of entry 2>",
  "hash": "sha256(canonical(entry without hash))"
}`}</code></pre>
        <p>{L('Canonical JSON: keys sorted, no spaces, numbers as JavaScript prints them. The first entry’s prev is 64 zeros.', 'JSON canonique : clés triées, sans espaces, nombres tels que JavaScript les écrit. Le prev de la première entrée vaut 64 zéros.')}</p>
        <div class="table-wrap"><table class="t"><thead><tr><th>{L('Entry', 'Entrée')}</th><th>{L('Meaning', 'Sens')}</th></tr></thead><tbody>{EVENTS().map(([t, d]) => <tr><td class="mono nowrap">{t}</td><td>{d}</td></tr>)}</tbody></table></div>
        <p>{L('Format v1 files (Plot Passport 1.0) still verify. When merged into a v2 register they are moved to v2 with a reference to the v1 head hash.', 'Les fichiers au format v1 (Plot Passport 1.0) se vérifient toujours. Fusionnés dans un registre v2, ils passent en v2 avec une référence au hash de tête v1.')}</p>

        <h2 id="passport">{L('The passport file', 'Le fichier passeport')}</h2>
        <pre><code>{`{
  "format": "${E.FORMAT}",
  "version": 2,
  "plot": { "id": "PP-CI-7KQ2-MX4P", ${L('area, centroid, evidence, neighbours…', 'surface, centre, preuves, voisins…')} },
  "events": [ … ],
  "head": "<hash of the last entry>",
  "people": { "p_9a07…": { "name": "Kouassi Yao", "salt": "…" } },  ${L('// optional', '// facultatif')}
  "issuer": { "name": "…", "organisation": "…", "keyId": "…" },
  "issuedAt": "2026-12-12T10:00:00Z",
  "signature": { "alg": "${E.SIG_ALG}", "keyId": "…", "publicKey": { JWK }, "value": "…" }
}`}</code></pre>
        <p>{L('The signature covers canonical({ format, version, plot: plot.id, head, count, summary: sha256(canonical(plot)), issuedAt, issuer }). The people block is outside the signature on purpose: names can be removed from a file without breaking it, and each name can be checked against its code.', 'La signature couvre canonical({ format, version, plot: plot.id, head, count, summary: sha256(canonical(plot)), issuedAt, issuer }). Le bloc people est hors signature exprès : on peut retirer des noms d’un fichier sans le casser, et chaque nom se vérifie contre son code.')}</p>

        <h2 id="qr">{L('QR codes', 'Codes QR')}</h2>
        <div class="table-wrap"><table class="t"><tbody>
          <tr><td class="mono">PQ1.…</td><td>{L('A signed summary of a passport: plot, area, centroid, head hash, evidence. Opens', 'Un résumé signé d’un passeport : parcelle, surface, centre, hash de tête, preuves. Ouvre')} <span class="mono">#/verify?q=</span></td></tr>
          <tr><td class="mono">PCR1.…</td><td>{L('A co-signature request: the plot, the entry to sign, the neighbour’s code. Opens', 'Une demande de co-signature : la parcelle, l’entrée à signer, le code du voisin. Ouvre')} <span class="mono">#/cosign?q=</span></td></tr>
          <tr><td class="mono">PCS1.…</td><td>{L('The neighbour’s answer: their public key and signature, scanned back by the agent.', 'La réponse du voisin : sa clé publique et sa signature, scannées en retour par l’agent.')}</td></tr>
          <tr><td class="mono">PK1.…</td><td>{L('A key card: a holder name and a public key, scanned into a directory.', 'Une carte de clé : un titulaire et une clé publique, scannés dans un annuaire.')}</td></tr>
        </tbody></table></div>
        <p>{L('All are base64url JSON with a version prefix. A QR code alone never proves the full history: it proves what was signed, and the history code tells you which history to ask for.', 'Tous sont du JSON en base64url avec un préfixe de version. Un code QR seul ne prouve jamais l’historique entier : il prouve ce qui a été signé, et le code d’historique dit quel historique demander.')}</p>

        <h2 id="people">{L('Names and erasure', 'Noms et effacement')}</h2>
        <p>{L('Histories never hold a name. A person is a code: p_ + the first 32 hex of sha256(canonical({ name, salt })), with a random salt. The name and salt live in a separate people book. Deleting a person from the book erases them for good, while every hash and signature stays valid: the GDPR right to erasure and a tamper-evident history do not fight.', 'Les historiques ne contiennent jamais de nom. Une personne est un code : p_ + les 32 premiers hex de sha256(canonical({ name, salt })), avec un sel aléatoire. Le nom et le sel vivent dans un carnet de personnes à part. Retirer une personne du carnet l’efface pour de bon, et chaque hash et signature reste valable : le droit à l’effacement du RGPD et un historique infalsifiable ne s’opposent plus.')}</p>

        <h2 id="keys">{L('Keys and directories', 'Clés et annuaires')}</h2>
        <p>{L('Each device creates an ECDSA P-256 key with WebCrypto. The private half is marked non-extractable and stays in the browser’s storage. A key code is the first 16 hex digits of the SHA-256 of its canonical public JWK, in groups of four.', 'Chaque appareil crée une clé ECDSA P-256 avec WebCrypto. La partie privée est marquée non extractible et reste dans le stockage du navigateur. Le code d’une clé est les 16 premiers chiffres hex du SHA-256 de son JWK public canonique, par groupes de quatre.')}</p>
        <p>{L('An organisation lists its agents’ keys in a signed directory (format', 'Une organisation liste les clés de ses agents dans un annuaire signé (format')} <span class="mono">plot-passport-key-directory</span>{L('). Revocation has a date: passports signed before it stay valid and say so.', '). La révocation a une date : les passeports signés avant restent valables et le disent.')}</p>

        <h2 id="rules">{L('EU checks', 'Contrôles UE')} <span class="chip">{E.RULES.length} · {E.RULES_VERSION}</span></h2>
        <p>{L('Rules marked EU come from the EU Information System’s published GeoJSON requirements. Field rules catch what usually goes wrong on the ground. Every message below is the one users see.', 'Les règles marquées UE viennent des exigences GeoJSON publiées du système d’information de l’UE. Les règles terrain attrapent ce qui se passe mal en général sur le terrain. Chaque message ci-dessous est celui que voient les utilisateurs.')}</p>
        <div class="table-wrap"><table class="t">
          <thead><tr><th>{L('Code', 'Code')}</th><th>{L('Level', 'Niveau')}</th><th>{L('Source', 'Source')}</th><th>{L('Message (example)', 'Message (exemple)')}</th><th>{L('Repair', 'Réparation')}</th></tr></thead>
          <tbody>{E.RULES.map(r => <tr><td class="mono nowrap">{r.code}</td><td><span class={'chip ' + (r.level === 'error' ? 'danger' : r.level === 'warning' ? 'warn' : '')}>{r.level}</span></td><td class="small">{{ eu: L('EU', 'UE'), field: L('field', 'terrain'), batch: L('between plots', 'entre parcelles'), file: L('file', 'fichier') }[r.kind]}</td><td class="small">{E.describe({ code: r.code, params: EXAMPLES[r.code] || {} }, s.lang)}</td><td class="mono small">{r.fix || ''}</td></tr>)}</tbody>
        </table></div>

        <h2 id="cli">{L('Command line', 'Ligne de commande')}</h2>
        <pre><code>{`git clone https://github.com/GeneralTradingSarl/plot-passport
cd plot-passport && npm install
node packages/cli/bin/plot-passport.js check plots.geojson --lang fr
node packages/cli/bin/plot-passport.js fix plots.geojson -o fixed.geojson
node packages/cli/bin/plot-passport.js export register.json --out statements/
node packages/cli/bin/plot-passport.js verify passport.json --directory coop-keys.json
node packages/cli/bin/plot-passport.js merge a.json b.json -o merged.json
node packages/cli/bin/plot-passport.js rules --json`}</code></pre>
        <p>{L('check exits with 1 when a file has errors, so it fits in a pipeline. --json prints machine-readable results.', 'check sort avec 1 quand un fichier a des erreurs : il s’insère dans une chaîne d’outils. --json donne des résultats lisibles par une machine.')}</p>

        <h2 id="server">{L('Sync server', 'Serveur de synchronisation')}</h2>
        <p>{L('Optional, self-hosted, one process and one SQLite file. Node 22.5 or later.', 'Facultatif, auto-hébergé, un processus et un fichier SQLite. Node 22.5 ou plus.')}</p>
        <pre><code>{`npm run server                       # http://localhost:8787
node apps/server/src/admin.js create-org "Coop Gagnoa"
node apps/server/src/admin.js token <org-id> "Agent phone 1" device
docker build -t plot-passport-server apps/server`}</code></pre>
        <div class="table-wrap"><table class="t"><thead><tr><th></th><th>{L('Route', 'Route')}</th><th>{L('Token', 'Jeton')}</th><th></th></tr></thead><tbody>{ROUTES.map(([m, p, a, d]) => <tr><td class="mono small nowrap">{m}</td><td class="mono small">{p}</td><td class="small">{a}</td><td class="small">{d}</td></tr>)}</tbody></table></div>

        <h2 id="limits">{L('What it does not do', 'Ce qu’il ne fait pas')}</h2>
        <ul>
          <li>{L('It does not file statements in the EU Information System for you. It prepares files that pass its checks; you upload them.', 'Il ne dépose pas les déclarations dans le système d’information de l’UE à votre place. Il prépare des fichiers qui passent ses contrôles ; vous les envoyez.')}</li>
          <li>{L('It does not judge deforestation. It keeps the results of tools built for that, such as Whisp.', 'Il ne juge pas la déforestation. Il garde les résultats d’outils faits pour cela, comme Whisp.')}</li>
          <li>{L('It is not a land title and does not decide who owns land. It records who confirmed a boundary, and who disputed it.', 'Ce n’est pas un titre foncier et il ne décide pas à qui appartient la terre. Il note qui a confirmé une limite, et qui l’a contestée.')}</li>
          <li>{L('A signature proves which key signed, not that the person behind it told the truth. Directories, co-signatures and witnesses make lying harder, not impossible.', 'Une signature prouve quelle clé a signé, pas que la personne derrière a dit vrai. Les annuaires, co-signatures et témoins rendent le mensonge plus difficile, pas impossible.')}</li>
          <li>{L('Timestamps come from the device clock. There is no trusted timestamping yet.', 'Les horodatages viennent de l’horloge de l’appareil. Il n’y a pas encore d’horodatage de confiance.')}</li>
        </ul>
        <p><a class="btn" href="https://github.com/GeneralTradingSarl/plot-passport" target="_blank" rel="noopener"><I.IconGithub />{L('Source code on GitHub', 'Code source sur GitHub')}</a> <a class="btn ghost" href={href('privacy')}>{L('Privacy and security', 'Confidentialité et sécurité')}</a></p>
      </article>
    </div>
  );
}
