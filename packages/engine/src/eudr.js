/* EUDR Information System files: GeoJSON export, size and producer limits,
 * and automatic splitting into statements that each pass the EU checks. */

import { EUDR, round6, mapPositions, rewind, checkPlot, issue } from './geo.js';
import { splitAroundHoles } from './clip.js';
import { fmtBytes } from './messages.js';
import { utf8 } from './crypto.js';

const areaOf = (v) => (typeof v === 'number' ? v : Number(String(v).replace(',', '.')));

/** One plot as an EU GeoJSON feature. */
export function toEudrFeature(p, opts = {}) {
  let g = mapPositions(p.geometry, q => [round6(q[0]), round6(q[1])]);
  if (opts.splitHoles !== false && (g.type === 'Polygon' || g.type === 'MultiPolygon') && (g.type === 'Polygon' ? g.coordinates.length > 1 : g.coordinates.some(x => x.length > 1))) {
    const s = splitAroundHoles(g);
    if (s) g = s;
  }
  if (g.type === 'Polygon' || g.type === 'MultiPolygon') g = rewind(g);
  const props = {};
  if (p.name && opts.placeNames !== false) props.ProductionPlace = String(p.name);
  if (opts.layout !== 'single') {
    if (opts.producerNames !== false && p.producer && p.producer.name) props.ProducerName = String(p.producer.name);
    if (p.producer && p.producer.country) props.ProducerCountry = String(p.producer.country).toUpperCase();
  }
  if ((g.type === 'Point' || g.type === 'MultiPoint') && p.declaredArea !== undefined && p.declaredArea !== null && p.declaredArea !== '') {
    const n = areaOf(p.declaredArea);
    if (Number.isFinite(n)) props.Area = Math.round(n * 10000) / 10000;
  }
  return { type: 'Feature', properties: props, geometry: { type: g.type, coordinates: g.coordinates } };
}

/**
 * GeoJSON FeatureCollection for the EUDR Information System.
 * opts: layout 'multi' (several producers, ProducerCountry on each feature) or 'single';
 *       producerNames (default true); placeNames (default true); splitHoles (default true).
 */
export function toEudrGeoJSON(plots, opts = {}) {
  return { type: 'FeatureCollection', features: plots.map(p => toEudrFeature(p, opts)) };
}

function producerKey(p) {
  return ((p.producer && (p.producer.ref || p.producer.name)) || '').toLowerCase() || 'plot:' + (p.id || p.name);
}

/** Size, errors and limits of the file these plots would make. */
export function fileReport(plots, opts = {}) {
  const fc = toEudrGeoJSON(plots, opts);
  const text = JSON.stringify(fc);
  const bytes = utf8(text).length;
  const perPlot = plots.map(p => checkPlot(p, { multiProducer: opts.layout !== 'single', splitHolesOnExport: opts.splitHoles !== false }));
  const errors = perPlot.reduce((s, l) => s + l.filter(i => i.level === 'error').length, 0);
  const producers = new Set(plots.map(producerKey)).size;
  const issues = [];
  if (bytes > EUDR.maxFileBytes) issues.push(issue('error', 'file-too-big', { size: fmtBytes(bytes) }));
  if (producers > EUDR.maxProducersPerStatement) issues.push(issue('warning', 'producer-limit', { n: producers, max: EUDR.maxProducersPerStatement }));
  const byCommodity = new Map();
  plots.forEach(p => { const c = p.commodity || ''; if (!byCommodity.has(c)) byCommodity.set(c, new Set()); byCommodity.get(c).add(producerKey(p)); });
  for (const [c, set] of byCommodity) if (set.size > EUDR.maxProducersPerCommodity) issues.push(issue('warning', 'producer-limit', { n: set.size, max: EUDR.maxProducersPerCommodity, commodity: c }));
  return { text, bytes, tooBig: bytes > EUDR.maxFileBytes, errors, issues, producers, ready: errors === 0 && !issues.some(i => i.level === 'error'), featureCount: fc.features.length, perPlot };
}

/**
 * Groups plots into statements: one per country and commodity, then cut so each
 * stays under 25 MB and under the producer limits. Plots of one producer stay together.
 * opts.maxBytes and opts.maxProducers can lower the limits (for tests or safety margins).
 */
export function planStatements(plots, opts = {}) {
  const maxBytes = opts.maxBytes || EUDR.maxFileBytes - 64 * 1024; // keep a margin for the wrapper
  const maxProducers = Math.min(opts.maxProducers || EUDR.maxProducersPerCommodity, EUDR.maxProducersPerCommodity);
  const groups = new Map();
  for (const p of plots) {
    const key = ((p.producer && p.producer.country) || 'XX').toUpperCase() + '|' + (p.commodity || 'unknown');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const statements = [];
  for (const [key, list] of groups) {
    const [country, commodity] = key.split('|');
    const byProducer = new Map();
    for (const p of list) { const k = producerKey(p); if (!byProducer.has(k)) byProducer.set(k, []); byProducer.get(k).push(p); }
    let cur = null;
    const start = () => { cur = { country, commodity, plots: [], bytes: 40, producers: 0 }; statements.push(cur); };
    start();
    for (const group of byProducer.values()) {
      const size = group.reduce((s, p) => s + utf8(JSON.stringify(toEudrFeature(p, opts))).length + 1, 0);
      if (cur.plots.length && (cur.bytes + size > maxBytes || cur.producers + 1 > maxProducers)) start();
      cur.plots.push(...group);
      cur.bytes += size;
      cur.producers += 1;
    }
  }
  const counts = {};
  statements.forEach(s => { const k = s.country + '-' + s.commodity; counts[k] = (counts[k] || 0) + 1; s.part = counts[k]; });
  statements.forEach(s => {
    const k = s.country + '-' + s.commodity;
    s.name = ('eudr-' + s.country + '-' + s.commodity.replace(/\s+/g, '-') + (counts[k] > 1 ? '-part' + s.part + 'of' + counts[k] : '')).toLowerCase();
    s.tooBig = s.bytes > EUDR.maxFileBytes;
  });
  return statements;
}
