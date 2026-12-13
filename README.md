<div align="center">

<img src="apps/web/public/favicon.svg" width="72" height="72" alt="">

# Plot Passport

**The plot record farmers keep, and the EU accepts.**

Map a farm plot with no network. Have the neighbours confirm the boundary from their own phones.
Keep a signed history that cannot be changed in secret. Export files for the EU deforestation
regulation (EUDR) that pass its published checks.

[**Open the app**](https://generaltradingsarl.github.io/plot-passport/) ·
[Check an EUDR file](https://generaltradingsarl.github.io/plot-passport/#/check) ·
[Verify a passport](https://generaltradingsarl.github.io/plot-passport/#/verify) ·
[Format and API](https://generaltradingsarl.github.io/plot-passport/#/docs) ·
[Français](#en-français)

Free, open source (MIT), offline first, English and French. No account, no tracking.

<img src="docs/screenshots/home.png" alt="Plot Passport home page" width="900">

</div>

## Why it exists

From 30 December 2026, anyone placing cocoa, coffee, palm oil, rubber, soya, cattle or wood on
the EU market must show where it was grown, plot by plot, and that the land was not deforested
after 31 December 2020 (Regulation (EU) 2023/1115). Small and micro operators follow on
30 June 2027.

In practice the plot coordinates are collected by cooperatives and field agents, in places with
no network, on cheap phones. The files that reach the EU system are full of swapped latitudes,
open rings, GPS spikes and overlapping plots. The farmer, whose land it is, usually keeps
nothing.

Plot Passport turns the plot into a record the farmer holds:

- **Measured on the ground.** Walk the boundary, stand at each corner, or record one point for
  small plots. GPS readings are averaged, warm-up fixes and spikes are dropped.
- **Confirmed by neighbours.** A neighbour scans a QR code and co-signs the shared boundary
  with a key that lives on their own phone. Disputes are recorded, not hidden.
- **Tamper evident.** Every change is an event in a hash chain, signed with a key that never
  leaves the device. Anyone can check a passport file or the QR code on a printed certificate,
  offline.
- **Ready for the EU system.** 43 checks taken from the EU's published GeoJSON rules, safe
  repairs, statements split by country, commodity, size and producer limits.

## What is in this repository

| Part | Path | What it does |
|---|---|---|
| Field app and website | [`apps/web`](apps/web) | Installable offline web app (Preact, MapLibre). Plot capture, register, neighbours, passports, certificates, EU export, key directory, sync. Also the public file checker and verifier. |
| Engine | [`packages/engine`](packages/engine) | Plain JavaScript library with types. Geometry, the 43 EU checks and repairs, overlaps, the event format, signatures, passports, QR payloads, key directories, merging. Runs in browsers and Node. |
| Command line | [`packages/cli`](packages/cli) | `check`, `fix`, `export`, `verify`, `merge`, `qr`, `keygen`, `sample`, `rules`. For people who receive files in bulk. |
| Sync server | [`apps/server`](apps/server) | Small self-hosted server (Node and SQLite, no other dependency). Stores plot histories, which hold no names, and an encrypted box of names the server cannot read. |
| Version 1 | [`legacy`](legacy) | The 1.0.1 code and the original specification, kept so that version 1 passports still verify. |

<table>
<tr>
<td width="62%"><img src="docs/screenshots/plot.png" alt="A plot with its evidence, neighbours and EU checks"></td>
<td width="38%"><img src="docs/screenshots/mobile.png" alt="The same plot on a phone"></td>
</tr>
</table>

<img src="docs/screenshots/checker.png" alt="The EUDR file checker with repairs" width="900">

## Quick start

Requires Node 22.13 or later.

```sh
git clone https://github.com/GeneralTradingSarl/plot-passport.git
cd plot-passport
npm install
npm run dev        # the app on http://localhost:5207
npm test           # engine, command line and server tests
npm run build      # static site in apps/web/dist
```

The build also writes each public page (home, file checker, verify, developers, privacy) as its
own HTML file in English and French, with share tags, structured data and `sitemap.xml`, so search
engines and link previews read them without running code. The app itself, and the links carried by
QR codes, stay after a `#`: nothing in them is ever sent to a server. To publish a fork elsewhere,
set `BASE_PATH` and `VITE_SITE_URL` when you build.

In the app, **Try it with demo data** loads a cooperative register with real mistakes, a
dispute and a neighbour co-signature, so every screen has something to show.

### Command line

```sh
node packages/cli/bin/plot-passport.js sample -o coop.geojson
node packages/cli/bin/plot-passport.js check coop.geojson
node packages/cli/bin/plot-passport.js fix coop.geojson -o fixed.geojson
node packages/cli/bin/plot-passport.js export fixed.geojson --out statements/
node packages/cli/bin/plot-passport.js verify passport.json
```

Add `--lang fr` for French messages and `--json` for machine-readable output.

### Sync server

```sh
npm run server                                        # port 8787, data in ./data
npm run admin -w apps/server -- create-org "Coop Zahia"
npm run admin -w apps/server -- token <org-id> "Field phone 1" device
```

Or with Docker, from the repository root:

```sh
docker build -f apps/server/Dockerfile -t plot-passport-server .
docker run -p 8787:8787 -v pp-data:/data plot-passport-server
```

Settings: `PORT`, `HOST`, `DATA_DIR`, `CORS_ORIGIN`, `MAX_BODY_MB`, `RATE_PER_MIN`.
Phones connect from **Settings, Sync** with the server address, a device token and a
passphrase. The passphrase encrypts the names on the phone before they leave it.

## How trust works

- Each device makes an ECDSA P-256 key with WebCrypto. The private part is created
  non-extractable and stays in the browser's storage.
- A plot is a chain of events. Each event carries the hash of the one before it, so changing
  or removing any entry breaks the chain from that point.
- A passport is the chain plus a signed summary. The QR code on a certificate carries a
  shorter signed summary (plot, area, place, history code), so a buyer can check a paper
  certificate with a phone camera and no network.
- An organisation can publish a signed directory of its keys, with revocations and dates.
  A verifier that trusts the directory sees who signed and whether the key was still valid.
- People appear in the history only as salted references. Their names live in a separate
  book, so a person can be erased without breaking any signature.

The full format, with examples and every rule, is on the
[developers page](https://generaltradingsarl.github.io/plot-passport/#/docs).

## Honest limits

- **A co-signed boundary is not a land title.** It records that the neighbours agreed on a
  given day. It can help a later land process; it does not replace one.
- **Phone GPS is accurate to about 3 to 10 metres** under open sky, worse under cocoa canopy.
  The app shows the accuracy it got and keeps it in the history.
- **Deforestation risk is not computed here.** The app reads results from tools such as
  Whisp (FAO) and records them with a fingerprint of the response.
- **No direct filing to the EU system yet.** The app exports the GeoJSON files; an operator
  uploads them in TRACES. A filing connector is on the roadmap.
- **The checks follow the EU's published rules as read in December 2026** (rule set
  `2026.12.2`). When the EU changes them, the rule set changes here; its version is written
  into every report, so an old report says which rules it used.
- Plot Passport is not affiliated with the European Union.

## Contributing

Issues and pull requests are welcome. Please keep:

- every user-facing text in both English and French;
- the engine free of dependencies that do not run in a browser;
- `npm test` green, and add a test with any new rule or repair.

## Credits

Built by Ismael LADJOHOUNLOU.

Maps: [MapLibre GL JS](https://maplibre.org) (BSD-3-Clause), tiles by
[OpenFreeMap](https://openfreemap.org) and [OpenMapTiles](https://openmaptiles.org), data
© [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL). Country
borders from [Natural Earth](https://www.naturalearthdata.com) (public domain).
The home page map is a picture drawn from the same tiles near Soubré, Côte d'Ivoire
(`apps/web/scripts/hero-map.py`); forest, track and houses are real, the plots on it are invented.
Code: [Preact](https://preactjs.com) (MIT), [polygon-clipping](https://github.com/mfogel/polygon-clipping) (MIT),
[qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT),
[jsQR](https://github.com/cozmo/jsQR) (Apache-2.0),
[i18n-iso-countries](https://github.com/michaelwittig/node-i18n-iso-countries) (MIT),
[Vite](https://vite.dev) (MIT). Fonts: Inter and Fraunces (SIL Open Font License).
The full list is in the app under **Privacy and security, Credits**.

## Licence

[MIT](LICENSE) for the code in this repository. Third-party parts keep their own licences,
listed above.

---

## En français

**Le dossier de parcelle que le paysan garde, et que l'UE accepte.**

Relever une parcelle sans réseau. Faire confirmer la limite par les voisins, depuis leur propre
téléphone. Garder un historique signé qu'on ne peut pas modifier en cachette. Exporter des
fichiers pour le règlement européen contre la déforestation (RDUE) qui passent les contrôles
publiés.

Gratuit, libre (MIT), fonctionne hors ligne, en français et en anglais. Sans compte, sans pistage.

- **L'appli :** https://generaltradingsarl.github.io/plot-passport/
- **Vérifier un fichier RDUE :** https://generaltradingsarl.github.io/plot-passport/#/check
- **Vérifier un passeport ou un certificat :** https://generaltradingsarl.github.io/plot-passport/#/verify

Ce que fait l'outil :

- **Relevé sur le terrain :** marcher la limite, se placer à chaque coin, ou un seul point pour
  les petites parcelles. Les mesures GPS sont moyennées, les sauts sont écartés.
- **Confirmé par les voisins :** le voisin scanne un code QR et co-signe la limite commune avec
  une clé qui reste sur son téléphone. Les contestations sont gardées, pas effacées.
- **Infalsifiable en silence :** chaque modification est une entrée d'une chaîne d'empreintes,
  signée par une clé qui ne quitte jamais l'appareil. N'importe qui peut vérifier un passeport
  ou le code QR d'un certificat imprimé, sans réseau.
- **Prêt pour le système de l'UE :** 43 contrôles tirés des règles GeoJSON publiées par l'UE,
  réparations sûres, déclarations découpées par pays, produit, taille et nombre de producteurs.

Limites, dites franchement : une limite co-signée n'est pas un titre foncier ; le GPS d'un
téléphone est précis à 3 à 10 mètres environ ; le risque de déforestation n'est pas calculé ici
(l'appli lit les résultats d'outils comme Whisp) ; le dépôt dans TRACES se fait encore à la
main. Plot Passport n'est pas affilié à l'Union européenne.

Pour lancer le projet : `npm install`, puis `npm run dev` (Node 22.13 ou plus récent).
