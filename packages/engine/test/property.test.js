import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import * as E from '../src/index.js';

// Random convex-ish plots: corners on a circle with random radii and angles, around a real place.
const plotArb = fc.record({
  lon: fc.double({ min: -10, max: 40, noNaN: true }),
  lat: fc.double({ min: -10, max: 12, noNaN: true }),
  n: fc.integer({ min: 4, max: 14 }),
  r: fc.double({ min: 20, max: 400, noNaN: true }),
  jitter: fc.array(fc.double({ min: 0.85, max: 1.0, noNaN: true }), { minLength: 14, maxLength: 14 })
}).map(({ lon, lat, n, r, jitter }) => {
  const P = E.projector([lon, lat]);
  const ring = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI;
    const ll = P.inv([Math.cos(a) * r * jitter[i], Math.sin(a) * r * jitter[i]]);
    ring.push([E.round6(ll[0]), E.round6(ll[1])]);
  }
  return E.closeRing(ring);
});

test('area does not depend on where the ring starts or which way it turns', () => {
  fc.assert(fc.property(plotArb, fc.integer({ min: 0, max: 13 }), (ring, k) => {
    const open = E.openRing(ring);
    const rotated = E.closeRing(open.slice(k % open.length).concat(open.slice(0, k % open.length)));
    const reversed = E.closeRing(open.slice().reverse());
    const a = E.areaHa({ type: 'Polygon', coordinates: [ring] });
    return Math.abs(a - E.areaHa({ type: 'Polygon', coordinates: [rotated] })) < 1e-9 && Math.abs(a - E.areaHa({ type: 'Polygon', coordinates: [reversed] })) < 1e-9;
  }), { numRuns: 200 });
});

test('rewinding is idempotent and always gives a counter-clockwise outer ring', () => {
  fc.assert(fc.property(plotArb, fc.boolean(), (ring, flip) => {
    const g = { type: 'Polygon', coordinates: [flip ? E.closeRing(E.openRing(ring).reverse()) : ring] };
    const once = E.rewind(g), twice = E.rewind(once);
    return JSON.stringify(once) === JSON.stringify(twice) && E.signedArea(once.coordinates[0]) > 0;
  }), { numRuns: 200 });
});

test('safe repairs never add an error', () => {
  fc.assert(fc.property(plotArb, fc.double({ min: -1e-7, max: 1e-7, noNaN: true }), fc.boolean(), (ring, noise, open) => {
    let r = ring.map(p => [p[0] + noise, p[1] - noise]);
    if (open) r = r.slice(0, -1);
    const plot = { name: 'p', producer: { name: 'f', country: 'CI' }, geometry: { type: 'Polygon', coordinates: [r] } };
    const before = new Set(E.checkGeometry(plot.geometry).filter(i => i.level === 'error').map(i => i.code));
    const after = E.checkGeometry(E.repairPlot(plot, ['safe']).plot.geometry).filter(i => i.level === 'error').map(i => i.code);
    return after.every(c => before.has(c)) && !after.includes('open-ring') && !after.includes('duplicate-points');
  }), { numRuns: 200 });
});

test('export then parse gives back the same plots', () => {
  fc.assert(fc.property(fc.array(plotArb, { minLength: 1, maxLength: 5 }), (rings) => {
    const plots = rings.map((r, i) => ({ name: 'Plot ' + i, producer: { name: 'F' + i, country: 'CI' }, geometry: E.rewind({ type: 'Polygon', coordinates: [r] }) }));
    const text = JSON.stringify(E.toEudrGeoJSON(plots));
    const back = E.parseAny(text, 'x.geojson').plots;
    return back.length === plots.length && back.every((p, i) => JSON.stringify(p.geometry.coordinates) === JSON.stringify(plots[i].geometry.coordinates) && p.name === plots[i].name && p.producer.name === plots[i].producer.name);
  }), { numRuns: 100 });
});

test('exact overlap agrees with grid sampling within the sampling error', () => {
  fc.assert(fc.property(plotArb, fc.double({ min: -60, max: 60, noNaN: true }), fc.double({ min: -60, max: 60, noNaN: true }), (ring, dx, dy) => {
    const c = E.openRing(ring)[0];
    const P = E.projector(c);
    const moved = ring.map(p => { const m = P.fwd(p); return P.inv([m[0] + dx, m[1] + dy]); });
    const A = { type: 'Polygon', coordinates: [ring] }, B = { type: 'Polygon', coordinates: [moved] };
    const exact = E.overlapAreaExact(A, B), sampled = E.overlapAreaSampled(A, B, 160);
    const area = E.areaHa(A) * 10000;
    return Math.abs(exact - sampled) <= Math.max(40, 0.03 * area);
  }), { numRuns: 80 });
});

test('overlap of a plot with itself is its own area', () => {
  fc.assert(fc.property(plotArb, (ring) => {
    const g = { type: 'Polygon', coordinates: [ring] };
    const a = E.areaHa(g) * 10000;
    return Math.abs(E.overlapAreaExact(g, g) - a) / a < 0.005;
  }), { numRuns: 100 });
});

test('canonical JSON does not depend on key order', () => {
  fc.assert(fc.property(fc.dictionary(fc.string({ maxLength: 6 }), fc.oneof(fc.integer(), fc.string(), fc.boolean(), fc.constant(null))), (obj) => {
    const reversed = Object.fromEntries(Object.entries(obj).reverse());
    return E.canonical(obj) === E.canonical(reversed) && E.sha256(E.canonical(obj)) === E.sha256(E.canonical(reversed));
  }), { numRuns: 200 });
});

test('the plain JavaScript SHA-256 matches the platform one', async () => {
  const { createHash } = await import('node:crypto');
  fc.assert(fc.property(fc.string({ maxLength: 300 }), (s) => E.sha256(s) === createHash('sha256').update(s, 'utf8').digest('hex')), { numRuns: 300 });
});

test('parsers never crash on garbage: they return plots or throw a readable Error', () => {
  fc.assert(fc.property(fc.oneof(fc.string({ maxLength: 400 }), fc.json({ maxDepth: 4 })), (text) => {
    try { const r = E.parseAny(text, 'x'); return Array.isArray(r.plots); } catch (e) { return e instanceof Error && typeof e.message === 'string'; }
  }), { numRuns: 400 });
});
