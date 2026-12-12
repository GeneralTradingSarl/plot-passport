import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as E from '../src/index.js';

const golden = new URL('./golden/', import.meta.url);
const expected = JSON.parse(readFileSync(new URL('expected.json', golden), 'utf8'));
const codes = (issues, level) => [...new Set(issues.filter(i => i.level === level).map(i => i.code))].sort();

test('golden files give exactly the expected errors and warnings', () => {
  const files = readdirSync(golden).filter(f => f.endsWith('.geojson'));
  assert.equal(files.length, Object.keys(expected).length);
  for (const file of files) {
    const name = file.replace('.geojson', '');
    const { plots } = E.parseAny(readFileSync(new URL(file, golden), 'utf8'), file);
    const issues = plots.flatMap(p => E.checkPlot(p, { multiProducer: true }));
    assert.deepEqual(codes(issues, 'error'), [...expected[name].errors].sort(), name + ' errors');
    for (const w of expected[name].warnings) assert.ok(codes(issues, 'warning').includes(w), name + ' should warn ' + w);
    if (name.startsWith('valid')) assert.deepEqual(codes(issues, 'warning'), [], name + ' warnings');
  }
});

test('every issue code has a message in English and French', () => {
  for (const r of E.RULES) {
    const it = { code: r.code, params: { n: 2, ha: 3, m: 20, km: 4, value: 'x', keys: 'area', countryName: 'Ghana', sample: '1, 2', type: 'X', pct: 30, a: 'A', b: 'B', m2: 120, size: '30 MB', max: 1000, names: 'Yao' } };
    const en = E.describe(it, 'en'), fr = E.describe(it, 'fr');
    assert.ok(en && en !== r.code, 'en ' + r.code);
    assert.ok(fr && fr !== r.code && fr !== en, 'fr ' + r.code);
  }
});

test('area of a 100 m square is 1 ha within 0.5%', () => {
  const ring = E.rect(-5.95, 6.13, 100, 100, 0);
  const ha = E.areaHa({ type: 'Polygon', coordinates: [ring] });
  assert.ok(Math.abs(ha - 1) < 0.005, String(ha));
  const ug = E.areaHa({ type: 'Polygon', coordinates: [E.rect(34.17, 1.08, 250, 40, 33)] });
  assert.ok(Math.abs(ug - 1) < 0.005, String(ug));
});

test('reads typed coordinates in decimal, decimal comma and degrees-minutes-seconds', () => {
  assert.equal(E.parseCoordinate('6.8201'), 6.8201);
  assert.equal(E.parseCoordinate('-5,2741'), -5.2741);
  assert.ok(Math.abs(E.parseCoordinate('6°49\'12"N') - 6.82) < 1e-9);
  assert.ok(Math.abs(E.parseCoordinate('5 16 27 W') + 5.274167) < 1e-6);
  assert.ok(Math.abs(E.parseCoordinate('5°16\'27" O') + 5.274167) < 1e-6, 'O for ouest');
  assert.ok(Number.isNaN(E.parseCoordinate('6 75 00')));
});

test('reads KML, GPX, WKT and CSV with ODK geoshapes', () => {
  const kml = `<kml><Document><Placemark><name>Plot 1</name><ExtendedData><Data name="Area"><value>2,5</value></Data></ExtendedData>
    <Polygon><outerBoundaryIs><LinearRing><coordinates>-5.95,6.13 -5.949,6.13 -5.949,6.131 -5.95,6.13</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></Document></kml>`;
  const k = E.parseAny(kml, 'a.kml');
  assert.equal(k.format, 'KML'); assert.equal(k.plots[0].geometry.type, 'Polygon'); assert.equal(k.plots[0].declaredArea, 2.5);
  const gpx = '<gpx><trk><name>Walk</name><trkseg><trkpt lat="6.13" lon="-5.95"/><trkpt lat="6.131" lon="-5.95"/><trkpt lat="6.131" lon="-5.949"/></trkseg></trk></gpx>';
  const g = E.parseAny(gpx, 'w.gpx');
  assert.equal(g.plots[0].geometry.type, 'LineString');
  const w = E.parseAny('POLYGON ((-5.95 6.13, -5.949 6.13, -5.949 6.131, -5.95 6.13))\nPOINT (-5.9 6.1)');
  assert.equal(w.format, 'WKT'); assert.equal(w.plots.length, 2);
  const csv = 'name,farmer,country,boundary\nA,Ama,CI,6.13 -5.95 200 4;6.13 -5.949 200 5;6.131 -5.949 200 6;6.13 -5.95 200 4\nB,Yao,CI,';
  const semi = E.parseAny('name;farmer;country;boundary\nA;Ama;CI;"6.13 -5.95 200 4;6.13 -5.949 200 5;6.131 -5.949 200 6;6.13 -5.95 200 4"', 'excel-fr.csv');
  assert.equal(semi.plots[0].geometry.type, 'Polygon', 'semicolon CSV from a French Excel, shape in quotes');
  const c = E.parseAny(csv, 'kobo.csv');
  assert.equal(c.plots.length, 1); assert.deepEqual(c.plots[0].evidence.accuracies, [4, 5, 6, 4]);
  assert.equal(c.problems[0].code, 'skipped-row');
  const pts = E.parseAny('Name,Latitude,Longitude,Area\nP1,"6,13","-5,95",1.2', 'pts.csv');
  assert.deepEqual(pts.plots[0].geometry.coordinates, [-5.95, 6.13]);
});

test('refuses PDFs and zipped shapefiles with a clear message', () => {
  assert.throws(() => E.parseAny('%PDF-1.4 ...', 'a.pdf'), /PDF/);
  assert.throws(() => E.parseAny('PK\u0003\u0004...', 'a.zip'), /ZIP/);
});

test('safe repairs fix the EU format problems without moving the boundary', () => {
  const ring = E.rect(-5.95, 6.13, 120, 90, 10, true);
  const messy = { name: 'x', producer: { name: 'a', country: 'ci' }, geometry: { type: 'MultiPolygon', coordinates: [[ring.slice(0, -1).map(p => [p[0] + 1e-8, p[1] - 1e-8])]] } };
  const before = E.checkPlot(messy).map(i => i.code);
  assert.ok(before.includes('open-ring') && before.includes('precision') && before.includes('single-multipolygon') && before.includes('country-case'));
  const { plot, changes } = E.repairPlot(messy, ['safe']);
  assert.deepEqual(E.checkPlot(plot).filter(i => i.level !== 'warning'), []);
  assert.ok(changes.length >= 4);
  assert.ok(Math.abs(E.areaHa(plot.geometry) - E.areaHa({ type: 'Polygon', coordinates: [ring] })) < 1e-4);
  assert.ok(changes.every(c => E.describeChange(c, 'fr') !== c.fix));
});

test('reviewed repairs: swap, reorder corners, despike, split holes, UTM', () => {
  const ring = E.rect(-5.95, 6.13, 120, 90, 0);
  const swapped = { name: 'x', producer: { country: 'CI' }, geometry: { type: 'Polygon', coordinates: [ring.map(p => [p[1], p[0]])] } };
  const w = E.checkPlot(swapped).find(i => i.code === 'outside-country');
  assert.equal(w.fix, 'swap');
  assert.ok(!E.checkPlot(E.repairPlot(swapped, ['swap']).plot).some(i => i.code === 'outside-country'));
  const bow = { type: 'Polygon', coordinates: [[ring[0], ring[2], ring[1], ring[3], ring[0]]] };
  const si = E.checkGeometry(bow).find(i => i.code === 'self-intersection');
  assert.equal(si.fix, 'reorder-corners');
  const re = E.repairPlot({ geometry: bow }, ['reorder-corners']).plot.geometry;
  assert.equal(E.checkGeometry(re).filter(i => i.level === 'error').length, 0);
  assert.ok(Math.abs(E.areaHa(re) - 1.08) < 0.01);
  const hole = E.rect(-5.9495, 6.1302, 30, 30, 0, true);
  const holed = { type: 'Polygon', coordinates: [ring, hole] };
  const split = E.repairPlot({ geometry: holed }, ['split-holes']).plot.geometry;
  assert.equal(split.type, 'MultiPolygon');
  assert.ok(Math.abs(E.areaHa(split) - E.areaHa(holed)) < 0.001);
  assert.equal(E.checkGeometry(split).filter(i => i.level === 'error').length, 0);
  const utm = { type: 'Polygon', coordinates: [[[392000, 678000], [392120, 678000], [392120, 678090], [392000, 678090], [392000, 678000]]] };
  assert.equal(E.checkGeometry(utm)[0].code, 'projected-coordinates');
  const conv = E.repairPlot({ geometry: utm }, ['from-utm'], { utm: { zone: 30 } }).plot.geometry;
  assert.ok(Math.abs(conv.coordinates[0][0][0] + 3.98) < 0.02 && Math.abs(conv.coordinates[0][0][1] - 6.133) < 0.01, JSON.stringify(conv.coordinates[0][0]));
  assert.ok(Math.abs(E.areaHa(conv) - 1.08) < 0.01, String(E.areaHa(conv)));
});

test('GPS spikes are found and removed', () => {
  const gp = E.walked(-5.947, 6.1339, 110, 95, -5);
  const spike = gp.slice(0, 4).concat([[gp[3][0] + 0.0031, gp[3][1] + 0.0004]], gp.slice(4));
  const iss = E.checkGeometry({ type: 'Polygon', coordinates: [spike] });
  assert.ok(iss.some(i => i.code === 'gps-spike'));
  const fixed = E.repairPlot({ geometry: { type: 'Polygon', coordinates: [spike] } }, ['despike']).plot;
  assert.ok(!E.checkGeometry(fixed.geometry).some(i => i.code === 'gps-spike'));
});

test('cross-plot checks find shared points, exact overlaps and duplicates', () => {
  const reg = E.sampleRegister();
  const plots = reg.plots.map(p => E.asGeoPlot(E.derivePlot(p, reg.people)));
  const batch = E.checkBatch(plots);
  assert.equal(batch.filter(i => i.code === 'shared-point').length, 1);
  assert.equal(batch.filter(i => i.code === 'duplicate-plot').length, 1);
  const ov = batch.filter(i => i.code === 'overlap');
  assert.ok(ov.length >= 1);
  // A's north edge and Yao's plot overlap by a strip about 12 m wide: between 1,000 and 2,500 m².
  assert.ok(ov.some(o => o.overlapM2 > 1000 && o.overlapM2 < 2500), JSON.stringify(ov.map(o => o.overlapM2)));
});

test('candidate pairs from the sweep match a brute force search', () => {
  const boxes = Array.from({ length: 300 }, (_, i) => { const x = (i * 37) % 100, y = (i * 53) % 100, w = (i % 7) + 1, h = (i % 5) + 1; return [x, y, x + w, y + h]; });
  const sweep = new Set(E.candidatePairs(boxes).map(p => p.join(',')));
  const brute = new Set();
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]) brute.add(i + ',' + j);
  }
  assert.deepEqual([...sweep].sort(), [...brute].sort());
});

test('real borders: inside, outside with a distance, and the swap hint', async () => {
  const data = JSON.parse(readFileSync(new URL('../data/borders.json', import.meta.url), 'utf8'));
  E.setBorders(data);
  try {
    assert.equal(E.borderDistanceKm('CI', [-5.95, 6.13]), 0);
    const kumasi = [-1.62, 6.69];
    assert.ok(E.borderDistanceKm('CI', kumasi) > 100);
    const p = { name: 'x', producer: { country: 'CI' }, geometry: { type: 'Polygon', coordinates: [E.rect(-1.62, 6.69, 100, 100, 0)] } };
    const w = E.checkPlot(p).find(i => i.code === 'outside-country');
    assert.ok(w && w.params.km > 100);
    // Abidjan is on the coast: a plot a few hundred metres off the simplified border is still accepted.
    assert.ok(!E.checkPlot({ ...p, geometry: { type: 'Point', coordinates: [-4.02, 5.33] }, declaredArea: 1 }).some(i => i.code === 'outside-country'));
  } finally {
    E.setBorders({ countries: {} });
  }
});

test('UTM conversion matches a known point', () => {
  // Zone 30N, central meridian -3: easting 500,000 is on the meridian.
  const [lon, lat] = E.utmToLonLat(500000, 678000, 30, false);
  assert.equal(lon, -3);
  assert.ok(Math.abs(lat - 6.1338) < 0.001);
  const [lon2, lat2] = E.utmToLonLat(500000, 9878000, 36, true); // southern hemisphere, Uganda/Kenya area
  assert.equal(lon2, 33);
  assert.ok(Math.abs(lat2 + 1.1035) < 0.01, String(lat2));
});
