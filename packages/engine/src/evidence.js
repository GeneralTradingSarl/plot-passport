/* Evidence pack for one due diligence statement: the GeoJSON filed, a spreadsheet,
 * one passport per plot and a manifest of SHA-256 hashes, in one ZIP file that
 * can be kept for the five years the EUDR asks for. */

import { derivePlot, asGeoPlot, issuePassport, registerCSV } from './passport.js';
import { toEudrGeoJSON } from './eudr.js';
import { RULES_VERSION } from './geo.js';
import { sha256, utf8 } from './crypto.js';
import { makeZip } from './zip.js';

export const EVIDENCE_FORMAT = 'plot-passport-evidence-pack';

/**
 * opts: { name, plots (records), people, identity (signs passports), layout, producerNames, disclose, generatedAt }
 * Returns { bytes, manifest }.
 */
export async function evidencePack(opts) {
  const { plots, people } = opts;
  const name = opts.name || 'statement';
  const generatedAt = opts.generatedAt || new Date().toISOString();
  const geoPlots = plots.map(p => asGeoPlot(derivePlot(p, people)));
  const geojson = JSON.stringify(toEudrGeoJSON(geoPlots, { layout: opts.layout, producerNames: opts.producerNames }));
  const files = [
    { name: 'geolocation.geojson', data: geojson },
    { name: 'plots.csv', data: registerCSV(plots, people) }
  ];
  for (const p of plots) {
    const doc = await issuePassport(p, { identity: opts.identity, people, disclose: opts.disclose, issuedAt: generatedAt });
    files.push({ name: 'passports/' + p.id + '.json', data: JSON.stringify(doc, null, 1) });
  }
  files.push({
    name: 'README.txt', data: [
      'Plot Passport evidence pack: ' + name,
      'Generated ' + generatedAt + ' with rules version ' + RULES_VERSION + '.',
      '',
      'geolocation.geojson  the file for the EU Information System (WGS 84, 6 decimals).',
      'plots.csv            one row per plot, with its evidence and history code.',
      'passports/           one signed passport per plot; check them offline with Plot Passport.',
      'manifest.json        the SHA-256 hash of every file above.',
      '',
      'Keep this pack for at least five years (Regulation (EU) 2023/1115, Article 12).',
      'A plot passport records who confirmed a boundary. It is not a land title.'
    ].join('\n')
  });
  const manifest = {
    format: EVIDENCE_FORMAT, version: 1, name, generatedAt, rulesVersion: RULES_VERSION,
    plots: plots.map(p => ({ id: p.id, head: p.events[p.events.length - 1].hash, count: p.events.length })),
    files: files.map(f => ({ name: f.name, bytes: utf8(f.data).length, sha256: sha256(f.data) }))
  };
  files.push({ name: 'manifest.json', data: JSON.stringify(manifest, null, 1) });
  return { bytes: makeZip(files, new Date(generatedAt)), manifest };
}
