// Writes the golden files: one valid and one invalid file per EU rule, with the
// exact error and warning codes each must produce. Run once; the files are committed.
import { writeFileSync } from 'node:fs';
import { rect, walked } from '../src/samples.js';

const X = -5.9512, Y = 6.1318; // Gagnoa, Côte d'Ivoire
const ring = rect(X, Y, 120, 90, 10);
const f = (geometry, props = {}) => ({ type: 'Feature', properties: { ProductionPlace: 'Test plot', ProducerName: 'Test producer', ProducerCountry: 'CI', ...props }, geometry });
const fc = (...features) => ({ type: 'FeatureCollection', features });
const cases = {
  'valid-polygon': [fc(f({ type: 'Polygon', coordinates: [ring] })), []],
  'valid-walked-polygon': [fc(f({ type: 'Polygon', coordinates: [walked(X, Y, 150, 120, 8)] })), []],
  'valid-point': [fc(f({ type: 'Point', coordinates: [X, Y] }, { Area: 1.5 })), []],
  'valid-multipolygon': [fc(f({ type: 'MultiPolygon', coordinates: [[ring], [rect(X + 0.01, Y, 80, 60, 0)]] })), []],
  'valid-multipoint': [fc(f({ type: 'MultiPoint', coordinates: [[X, Y], [X + 0.001, Y + 0.001]] }, { Area: 2 })), []],
  'invalid-open-ring': [fc(f({ type: 'Polygon', coordinates: [ring.slice(0, -1)] })), ['open-ring']],
  'invalid-holes': [fc(f({ type: 'Polygon', coordinates: [ring, rect(X + 0.0003, Y + 0.0002, 20, 20, 10, true)] })), ['holes']],
  'invalid-self-intersection': [fc(f({ type: 'Polygon', coordinates: [[ring[0], ring[2], ring[1], ring[3], ring[0]]] })), ['self-intersection']],
  'invalid-line': [fc(f({ type: 'LineString', coordinates: ring })), ['line-geometry']],
  'invalid-geometry-type': [fc(f({ type: 'GeometryCollectionX', coordinates: [] })), ['geometry-type']],
  'invalid-area-text': [fc(f({ type: 'Point', coordinates: [X, Y] }, { Area: '3' })), ['area-type']],
  'invalid-point-over-4ha': [fc(f({ type: 'Point', coordinates: [X, Y] }, { Area: 7.5 })), ['point-over-4ha']],
  'invalid-area-too-small': [fc(f({ type: 'Point', coordinates: [X, Y] }, { Area: 0.00001 })), ['area-too-small']],
  'invalid-out-of-range': [fc(f({ type: 'Polygon', coordinates: [ring.map(p => [p[1] * 30, p[0] * 30])] })), ['out-of-range']],
  'invalid-swapped': [fc(f({ type: 'Polygon', coordinates: [ring.map(p => [p[1], p[0]])] })), [], ['outside-country']],
  'invalid-duplicate-points': [fc(f({ type: 'Polygon', coordinates: [[ring[0], ring[1], [ring[1][0] + 0.0000001, ring[1][1]], ring[2], ring[3], ring[0]]] })), ['duplicate-points']],
  'invalid-too-few-points': [fc(f({ type: 'Polygon', coordinates: [[ring[0], ring[1], ring[0]]] })), ['too-few-points']],
  'invalid-degenerate': [fc(f({ type: 'Polygon', coordinates: [[[X, Y], [X + 0.001, Y], [X + 0.002, Y], [X, Y]]] })), ['degenerate']],
  'invalid-null-island': [fc(f({ type: 'Point', coordinates: [0, 0] }, { Area: 1 })), ['null-island'], ['outside-country']],
  'invalid-bad-country': [fc(f({ type: 'Polygon', coordinates: [ring] }, { ProducerCountry: 'CIV' })), ['bad-country']],
  'invalid-utm': [fc(f({ type: 'Polygon', coordinates: [[[392000, 678000], [392120, 678000], [392120, 678090], [392000, 678090], [392000, 678000]]] })), ['projected-coordinates']]
};
const manifest = {};
for (const [name, [data, errors, warnings]] of Object.entries(cases)) {
  writeFileSync(new URL('../test/golden/' + name + '.geojson', import.meta.url), JSON.stringify(data, null, 1));
  manifest[name] = { errors, warnings: warnings || [] };
}
writeFileSync(new URL('../test/golden/expected.json', import.meta.url), JSON.stringify(manifest, null, 2));
console.log(Object.keys(cases).length, 'golden files');
