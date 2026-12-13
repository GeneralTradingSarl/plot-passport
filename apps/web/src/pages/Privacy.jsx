/* Privacy, security and credits. Plain words, no tracking. */
import { useEffect } from 'preact/hooks';
import { L, useApp } from '../state.js';
import * as I from '../ui/icons.jsx';

const CREDITS = [
  ['MapLibre GL JS', 'BSD-3-Clause', 'https://maplibre.org', () => L('Interactive maps.', 'Cartes interactives.')],
  ['OpenFreeMap', L('free public tiles', 'tuiles publiques gratuites'), 'https://openfreemap.org', () => L('Map tiles and the Liberty style.', 'Tuiles de carte et style Liberty.')],
  ['OpenStreetMap', 'ODbL', 'https://www.openstreetmap.org/copyright', () => L('Map data © OpenStreetMap contributors, also in the home page map near Soubré.', 'Données cartographiques © contributeurs OpenStreetMap, y compris la carte de l’accueil près de Soubré.')],
  ['OpenMapTiles', 'BSD-3-Clause / CC-BY 4.0', 'https://openmaptiles.org', () => L('Vector tile schema used by the map style.', 'Schéma de tuiles vectorielles utilisé par le style de carte.')],
  ['Natural Earth', L('public domain', 'domaine public'), 'https://www.naturalearthdata.com', () => L('Country borders used for the “outside the country” check, through world-atlas (ISC).', 'Frontières des pays pour le contrôle « hors du pays », via world-atlas (ISC).')],
  ['Preact', 'MIT', 'https://preactjs.com', () => L('User interface.', 'Interface.')],
  ['polygon-clipping', 'MIT', 'https://github.com/mfogel/polygon-clipping', () => L('Exact overlap areas between plots.', 'Surfaces exactes de chevauchement entre parcelles.')],
  ['qrcode-generator', 'MIT', 'https://github.com/kazuhikoarase/qrcode-generator', () => L('QR codes.', 'Codes QR.')],
  ['jsQR', 'Apache-2.0', 'https://github.com/cozmo/jsQR', () => L('QR scanning where the browser has no built-in scanner.', 'Lecture des QR quand le navigateur n’a pas de lecteur intégré.')],
  ['Inter', 'SIL OFL 1.1', 'https://rsms.me/inter/', () => L('Interface typeface, by Rasmus Andersson.', 'Police de l’interface, par Rasmus Andersson.')],
  ['Fraunces', 'SIL OFL 1.1', 'https://github.com/undercasetype/Fraunces', () => L('Display typeface, by Undercase Type.', 'Police des titres, par Undercase Type.')],
  ['i18n-iso-countries', 'MIT', 'https://github.com/michaelwittig/node-i18n-iso-countries', () => L('Country names in English and French (at build time).', 'Noms des pays en anglais et en français (à la construction).')],
  ['Vite', 'MIT', 'https://vite.dev', () => L('Build tool.', 'Outil de construction.')]
];

export default function Privacy({ route }) {
  useApp();
  useEffect(() => { if (route && route.query.s) setTimeout(() => document.getElementById(route.query.s)?.scrollIntoView({ block: 'start' }), 60); }, [route && route.query.s]);
  return (
    <div class="wrap fade-in" style="padding-top:40px;padding-bottom:80px;max-width:820px">
      <article class="prose">
        <div class="eyebrow">{L('Privacy and security', 'Confidentialité et sécurité')}</div>
        <h1>{L('Your data stays yours', 'Vos données restent à vous')}</h1>
        <p class="lead">{L('Plot Passport has no account, no server of ours, no analytics and no advertising. This page is the whole story.', 'Plot Passport n’a pas de compte, pas de serveur à nous, pas de statistiques et pas de publicité. Cette page dit tout.')}</p>

        <h2>{L('Where data lives', 'Où vivent les données')}</h2>
        <ul>
          <li>{L('Plots, histories and names are stored in your browser’s storage on this device (IndexedDB). They do not leave it unless you export, share or sync them.', 'Les parcelles, historiques et noms sont stockés dans le stockage du navigateur de cet appareil (IndexedDB). Ils n’en sortent pas, sauf si vous les exportez, partagez ou synchronisez.')}</li>
          <li>{L('Checking a file or a passport runs on your device. Nothing is uploaded.', 'Vérifier un fichier ou un passeport se fait sur votre appareil. Rien n’est envoyé.')}</li>
          <li>{L('The map loads tiles from OpenFreeMap when you are online. Like any web request, their servers see your IP address and which map area is shown. With no connection, the app draws the plot without a background map.', 'La carte charge des tuiles depuis OpenFreeMap quand vous êtes en ligne. Comme toute requête web, leurs serveurs voient votre adresse IP et la zone affichée. Sans connexion, l’appli dessine la parcelle sans fond de carte.')}</li>
          <li>{L('If you connect a sync server, it is one your organisation runs. Histories go there as they are; names go there encrypted with a passphrase it never receives.', 'Si vous connectez un serveur de synchronisation, c’est celui que votre organisation fait tourner. Les historiques y vont tels quels ; les noms y vont chiffrés avec une phrase secrète qu’il ne reçoit jamais.')}</li>
        </ul>

        <h2>{L('Names and the right to erasure', 'Noms et droit à l’effacement')}</h2>
        <p>{L('Histories hold a code per person, never a name. Names live in a separate list that you control. Erasing a person deletes their name everywhere you sync, and the histories stay valid. Passports already handed out keep the names they were issued with, so issue them without names when you can: the file proves everything else.', 'Les historiques contiennent un code par personne, jamais un nom. Les noms vivent dans une liste à part que vous contrôlez. Effacer une personne supprime son nom partout où vous synchronisez, et les historiques restent valables. Les passeports déjà remis gardent les noms avec lesquels ils ont été émis : émettez-les sans noms quand vous le pouvez, le fichier prouve tout le reste.')}</p>
        <p>{L('Record the farmer’s consent before sharing their plot. The app has a place for it, with whom, why and until when.', 'Notez l’accord du paysan avant de partager sa parcelle. L’appli a une place pour cela, avec qui, pourquoi et jusqu’à quand.')}</p>

        <h2>{L('Security', 'Sécurité')}</h2>
        <ul>
          <li>{L('Each device has an ECDSA P-256 signing key created by the browser and marked non-extractable: it cannot be copied out, even by this app. Losing the device loses the key; revoke it in your directory and create a new one.', 'Chaque appareil a une clé de signature ECDSA P-256 créée par le navigateur et marquée non extractible : elle ne peut pas être copiée, même par cette appli. Perdre l’appareil fait perdre la clé ; révoquez-la dans votre annuaire et créez-en une autre.')}</li>
          <li>{L('Histories are hash chains (SHA-256): any change after the fact is visible. A signature proves which key signed, not that what it signed is true.', 'Les historiques sont des chaînes de hash (SHA-256) : toute modification après coup se voit. Une signature prouve quelle clé a signé, pas que ce qui a été signé est vrai.')}</li>
          <li>{L('Names sent to a sync server are encrypted with AES-GCM 256, the key derived from the team passphrase with PBKDF2 (210,000 rounds).', 'Les noms envoyés à un serveur de synchronisation sont chiffrés en AES-GCM 256, la clé étant dérivée de la phrase secrète d’équipe avec PBKDF2 (210 000 tours).')}</li>
          <li>{L('Found a weakness? Open an issue on GitHub, or a private security advisory for anything sensitive.', 'Une faille ? Ouvrez un ticket sur GitHub, ou un avis de sécurité privé pour tout ce qui est sensible.')}</li>
        </ul>

        <h2>{L('Not legal advice', 'Pas un conseil juridique')}</h2>
        <p>{L('Plot Passport helps you prepare geolocation and evidence for Regulation (EU) 2023/1115. It does not file for you, judge deforestation, or replace your due diligence. A plot record is not a land title.', 'Plot Passport aide à préparer la géolocalisation et les preuves pour le règlement (UE) 2023/1115. Il ne dépose pas à votre place, ne juge pas la déforestation et ne remplace pas votre diligence raisonnée. Un dossier de parcelle n’est pas un titre foncier.')}</p>

        <h2 id="credits">{L('Credits', 'Crédits')}</h2>
        <p>{L('Plot Passport is free and open source under the MIT licence, built by Ismael LADJOHOUNLOU and contributors. It stands on the work of these projects, each under its own licence:', 'Plot Passport est libre et open source sous licence MIT, construit par Ismael LADJOHOUNLOU et ses contributeurs. Il repose sur le travail de ces projets, chacun sous sa propre licence :')}</p>
        <div class="table-wrap"><table class="t"><tbody>{CREDITS.map(([n, lic, url, what]) => <tr><td><a href={url} target="_blank" rel="noopener"><b>{n}</b></a></td><td class="small nowrap">{lic}</td><td class="small">{what()}</td></tr>)}</tbody></table></div>
        <p class="small muted">{L('The EU Information System and its GeoJSON rules belong to the European Commission. Plot Passport is not affiliated with it.', 'Le système d’information de l’UE et ses règles GeoJSON appartiennent à la Commission européenne. Plot Passport n’y est pas affilié.')}</p>
        <p><a class="btn" href="https://github.com/GeneralTradingSarl/plot-passport" target="_blank" rel="noopener"><I.IconGithub />GitHub</a></p>
      </article>
    </div>
  );
}
