import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/index.js';

test('export writes the EU property names, numbers for areas and counter-clockwise rings', () => {
  const plots = E.messyGeoJSON().features.map((f, i) => E.parseGeoJSON(f).plots[0]);
  const fixed = plots.map(p => E.repairPlot(p, ['safe']).plot);
  const fc = E.toEudrGeoJSON(fixed);
  for (const f of fc.features) {
    assert.deepEqual(Object.keys(f.properties).filter(k => !E.EUDR.properties.includes(k)), []);
    if ('Area' in f.properties) assert.equal(typeof f.properties.Area, 'number');
    const crossed = E.checkGeometry(f.geometry).some(i => i.code === 'self-intersection');
    if (f.geometry.type === 'Polygon' && !crossed) assert.ok(E.signedArea(f.geometry.coordinates[0]) > 0, f.properties.ProductionPlace);
    for (const p of E.allPositions(f.geometry)) assert.ok(E.decimalsOf(p[0]) <= 6 && E.decimalsOf(p[1]) <= 6);
  }
  const single = E.toEudrGeoJSON(fixed, { layout: 'single' });
  assert.ok(single.features.every(f => !('ProducerName' in f.properties) && !('ProducerCountry' in f.properties)));
  const anon = E.toEudrGeoJSON(fixed, { producerNames: false });
  assert.ok(anon.features.every(f => !('ProducerName' in f.properties) && 'ProducerCountry' in f.properties));
});

test('holes are split on export so the EU file has none', () => {
  const ring = E.rect(-5.95, 6.13, 150, 120, 0);
  const hole = E.rect(-5.9493, 6.1305, 30, 25, 0, true);
  const fc = E.toEudrGeoJSON([{ name: 'h', producer: { country: 'CI' }, geometry: { type: 'Polygon', coordinates: [ring, hole] } }]);
  const g = fc.features[0].geometry;
  assert.equal(g.type, 'MultiPolygon');
  assert.ok(g.coordinates.every(p => p.length === 1));
  assert.ok(Math.abs(E.areaHa(g) - (1.8 - 0.075)) < 0.002, String(E.areaHa(g)));
});

test('the file report counts errors, size and producers', () => {
  const reg = E.sampleRegister();
  const plots = reg.plots.map(p => E.asGeoPlot(E.derivePlot(p, reg.people)));
  const r = E.fileReport(plots);
  assert.equal(r.featureCount, 13);
  assert.ok(r.errors >= 2);
  assert.equal(r.producers, 11);
  assert.equal(r.tooBig, false);
});

test('statements are split by country, commodity, size and producers, keeping each producer whole', () => {
  const plots = [];
  for (let i = 0; i < 120; i++) {
    plots.push({ id: 'p' + i, name: 'Plot ' + i, commodity: i % 3 ? 'cocoa' : 'coffee', producer: { name: 'Farmer ' + Math.floor(i / 2), country: i < 100 ? 'CI' : 'GH' }, geometry: { type: 'Polygon', coordinates: [E.rect(-5.95 + i * 0.002, 6.13, 60, 60, 0)] } });
  }
  const st = E.planStatements(plots, { maxBytes: 4000, maxProducers: 10 });
  assert.equal(st.reduce((s, x) => s + x.plots.length, 0), 120);
  for (const s of st) {
    assert.ok(s.bytes <= 4000 || s.producers === 1, s.name + ' ' + s.bytes);
    assert.ok(s.producers <= 10);
    assert.ok(s.plots.every(p => p.producer.country === s.country && p.commodity === s.commodity));
  }
  const owners = new Map();
  st.forEach((s, i) => s.plots.forEach(p => { const k = p.producer.name + '|' + p.commodity; if (owners.has(k)) assert.equal(owners.get(k), i, 'producer split across statements'); owners.set(k, i); }));
  assert.ok(st.some(s => /part\d+of\d+/.test(s.name)));
  const real = E.planStatements(plots);
  assert.deepEqual(real.map(s => s.name).sort(), ['eudr-ci-cocoa', 'eudr-ci-coffee', 'eudr-gh-cocoa', 'eudr-gh-coffee']);
});

test('producer limits are reported per commodity and per statement', () => {
  const plots = Array.from({ length: 1001 }, (_, i) => ({ name: 'p' + i, commodity: 'cocoa', producer: { name: 'F' + i, country: 'CI' }, geometry: { type: 'Point', coordinates: [-5.95, 6.13 + i * 0.0001] }, declaredArea: 1 }));
  const r = E.fileReport(plots);
  assert.ok(r.issues.some(i => i.code === 'producer-limit' && i.params.max === 1000));
});

test('evidence pack: ZIP with GeoJSON, CSV, passports and a manifest of hashes', async () => {
  const reg = E.sampleRegister();
  const id = await E.generateIdentity({ name: 'Coop' });
  const plots = reg.plots.slice(0, 4);
  const { bytes, manifest } = await E.evidencePack({ name: 'eudr-ci-cocoa', plots, people: reg.people, identity: id, generatedAt: '2026-12-12T10:00:00.000Z' });
  const files = E.readStoredZip(bytes);
  assert.deepEqual(files.map(f => f.name).filter(n => !n.startsWith('passports/')), ['geolocation.geojson', 'plots.csv', 'README.txt', 'manifest.json']);
  assert.equal(files.filter(f => f.name.startsWith('passports/')).length, 4);
  for (const f of files) {
    assert.equal(E.crc32(f.data), f.crc);
    const m = manifest.files.find(x => x.name === f.name);
    if (m) assert.equal(E.sha256(f.data), m.sha256);
  }
  const passport = JSON.parse(new TextDecoder().decode(files.find(f => f.name.startsWith('passports/')).data));
  assert.equal((await E.verifyPassport(passport)).ok, true);
});
