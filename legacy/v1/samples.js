/* Plot Passport sample data.
 * A made-up cocoa cooperative near Gagnoa (Côte d'Ivoire) and a coffee group
 * near Mbale (Uganda), with the mistakes that really happen in field data:
 * corners in the wrong order, swapped coordinates, area typed as text, big
 * plots given as a point, a village centre used for every farm, the same plot
 * mapped twice, a GPS jump and too many decimals.
 * All names and places in this file are invented for the demo.
 */
(function (root) {
  'use strict';
  const Geo = (typeof module !== 'undefined' && module.exports) ? require('./geo.js') : root.PlotGeo;

  /** Rectangle of w by h metres whose south-west corner is at [lon, lat], turned by deg. Clockwise if cw. */
  function rect(lon, lat, w, h, deg, cw) {
    const P = Geo.projector([lon, lat]);
    const a = (deg || 0) * Math.PI / 180;
    const pts = [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
    let ring = pts.map(P.inv).map(p => [Geo.round6(p[0]), Geo.round6(p[1])]);
    if (cw) ring = ring.reverse();
    ring.push(ring[0].slice());
    return ring;
  }

  /** Same, with a few extra corners so it looks like a walked boundary. */
  function walked(lon, lat, w, h, deg) {
    const P = Geo.projector([lon, lat]);
    const a = (deg || 0) * Math.PI / 180;
    const pts = [[0, 0], [w * 0.45, -6], [w, 0], [w + 5, h * 0.5], [w, h], [w * 0.5, h + 7], [0, h], [-4, h * 0.4]]
      .map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
    const ring = pts.map(P.inv).map(p => [Geo.round6(p[0]), Geo.round6(p[1])]);
    ring.push(ring[0].slice());
    return ring;
  }

  const GX = -5.9512, GY = 6.1318; // near Gagnoa, Côte d'Ivoire
  const UX = 34.1752, UY = 1.0821; // near Mbale, Uganda

  function plots() {
    const blockA = walked(GX, GY, 150, 120, 8);
    const out = [];
    out.push({ key: 'a', name: 'Ama Kouassi, cocoa block A', producer: { name: 'Ama Kouassi', country: 'CI' }, commodity: 'cocoa', place: 'Zahia village, Gagnoa',
      geometry: { type: 'Polygon', coordinates: [blockA] }, method: 'walk', acc: [4, 5, 3, 6, 4, 5, 4, 3] });
    // Block B: east of A, a point under 4 ha with its area as a number.
    out.push({ key: 'b', name: 'Ama Kouassi, cocoa block B', producer: { name: 'Ama Kouassi', country: 'CI' }, commodity: 'cocoa', place: 'Zahia village, Gagnoa',
      geometry: { type: 'Point', coordinates: [Geo.round6(GX + 0.0024), Geo.round6(GY + 0.0006)] }, declaredArea: 0.9, method: 'point', acc: [5] });
    // Yao: north of A, its southern edge runs 12 m into block A.
    out.push({ key: 'c', name: 'Yao Koffi, cocoa', producer: { name: 'Yao Koffi', country: 'CI' }, commodity: 'cocoa', place: 'Zahia village, Gagnoa',
      geometry: { type: 'Polygon', coordinates: [rect(GX - 0.0002, GY + 0.00098, 140, 110, 8)] }, method: 'corners', acc: [6, 7, 5, 8] });
    // Corners recorded out of order: the boundary crosses itself.
    const k = rect(GX + 0.0008, GY - 0.0025, 120, 90, 0);
    out.push({ key: 'd', name: 'Konan Brou, cocoa', producer: { name: 'Konan Brou', country: 'CI' }, commodity: 'cocoa', place: 'Dignago, Gagnoa',
      geometry: { type: 'Polygon', coordinates: [[k[0], k[2], k[1], k[3], k[0]]] }, method: 'corners', acc: [5, 9, 6, 7] });
    // Latitude and longitude swapped when typed into a spreadsheet.
    const s = rect(GX - 0.0032, GY - 0.0012, 100, 100, 20);
    out.push({ key: 'e', name: "Adjoua N'Guessan, cocoa", producer: { name: "Adjoua N'Guessan", country: 'CI' }, commodity: 'cocoa', place: 'Dignago, Gagnoa',
      geometry: { type: 'Polygon', coordinates: [s.map(p => [p[1], p[0]])] }, method: 'import' });
    // Area typed as text: the EU system would read 0 hectares.
    out.push({ key: 'f', name: 'Kouame Didier, cocoa', producer: { name: 'Kouame Didier', country: 'CI' }, commodity: 'cocoa', place: 'Dignago, Gagnoa',
      geometry: { type: 'Point', coordinates: [Geo.round6(GX + 0.0051), Geo.round6(GY - 0.0041)] }, declaredArea: '3', method: 'import' });
    // A 7.5 ha plot given as a point: it needs a polygon.
    out.push({ key: 'g', name: 'Bamba Seydou, cocoa', producer: { name: 'Bamba Seydou', country: 'CI' }, commodity: 'cocoa', place: 'Galebre, Gagnoa',
      geometry: { type: 'Point', coordinates: [Geo.round6(GX - 0.0061), Geo.round6(GY + 0.0049)] }, declaredArea: 7.5, method: 'import' });
    // Two farms recorded at the village centre.
    const centre = [Geo.round6(GX + 0.0091), Geo.round6(GY + 0.0083)];
    out.push({ key: 'h', name: 'Traore Awa, cocoa', producer: { name: 'Traore Awa', country: 'CI' }, commodity: 'cocoa', place: 'Galebre, Gagnoa', geometry: { type: 'Point', coordinates: centre.slice() }, declaredArea: 1.2, method: 'import' });
    out.push({ key: 'i', name: 'Diallo Fanta, cocoa', producer: { name: 'Diallo Fanta', country: 'CI' }, commodity: 'cocoa', place: 'Galebre, Gagnoa', geometry: { type: 'Point', coordinates: centre.slice() }, declaredArea: 2.1, method: 'import' });
    // The same block A mapped again by a buyer's team, shifted by about 2 m.
    out.push({ key: 'j', name: 'Plot ZAH-0193 (buyer survey)', producer: { name: 'Ama Kouassi', country: 'CI' }, commodity: 'cocoa', place: 'Zahia',
      geometry: { type: 'Polygon', coordinates: [blockA.map(p => [Geo.round6(p[0] + 0.000018), Geo.round6(p[1] + 0.000012)])] }, method: 'import' });
    // A GPS jump while walking under trees.
    const gp = walked(GX + 0.0042, GY + 0.0021, 110, 95, -5);
    const spike = gp.slice(0, 4).concat([[Geo.round6(gp[3][0] + 0.0031), Geo.round6(gp[3][1] + 0.0004)]], gp.slice(4));
    out.push({ key: 'k', name: 'Gnahore Pierre, cocoa', producer: { name: 'Gnahore Pierre', country: 'CI' }, commodity: 'cocoa', place: 'Zahia village, Gagnoa',
      geometry: { type: 'Polygon', coordinates: [spike] }, method: 'walk', acc: [6, 7, 9, 22, 31, 8, 6, 7, 6] });
    // Uganda coffee: one clean plot, one exported with too many decimals, clockwise, not closed.
    out.push({ key: 'l', name: 'Nabwire Sarah, coffee', producer: { name: 'Nabwire Sarah', country: 'UG' }, commodity: 'coffee', place: 'Bumbo, Mbale',
      geometry: { type: 'Polygon', coordinates: [walked(UX, UY, 85, 70, 30)] }, method: 'walk', acc: [4, 4, 5, 3, 4, 5, 4, 4] });
    const w = rect(UX + 0.0019, UY - 0.0007, 60, 50, 12, true).slice(0, 4).map(p => [p[0] + 0.0000004321, p[1] - 0.0000002468]);
    out.push({ key: 'm', name: 'Wamala John, coffee', producer: { name: 'Wamala John', country: 'UG' }, commodity: 'coffee', place: 'Bumbo, Mbale',
      geometry: { type: 'Polygon', coordinates: [w] }, method: 'import' });
    return out;
  }

  /** Builds a demo register through the Passport API, with neighbours, witnesses and consent. */
  function buildRegister(PP, by) {
    by = by || 'Demo field officer';
    const list = plots();
    const reg = PP.emptyRegister();
    const t0 = Date.UTC(2026, 10, 3, 8, 0, 0);
    let t = t0;
    const ids = {};
    for (const p of list) {
      t += 37 * 60000;
      const fixes = p.acc ? (p.geometry.type === 'Polygon' ? Geo.openRing(p.geometry.coordinates[0]) : [p.geometry.coordinates]).map((c, i) => ({ lon: c[0], lat: c[1], acc: p.acc[i % p.acc.length], t: t + i * 40000 })) : undefined;
      const rec = PP.createPlot({ name: p.name, producer: p.producer, commodity: p.commodity, place: p.place, declaredArea: p.declaredArea !== undefined ? Number(p.declaredArea) : undefined, geometry: p.geometry, method: p.method, fixes, source: p.method === 'import' ? 'Cooperative spreadsheet, October 2026' : undefined }, { by, ts: t });
      ids[p.key] = rec.id;
      reg.plots.push(rec);
    }
    const get = (k) => reg.plots.find(x => x.id === ids[k]);
    t += 3600000;
    PP.record(get('a'), 'plot.neighbour', { name: 'Gnahore Pierre', side: 'east', status: 'agreed', note: 'Walked the shared boundary together.' }, { by, ts: t += 60000 });
    PP.record(get('a'), 'plot.neighbour', { name: 'Yao Koffi', side: 'north', status: 'disputed', note: 'Says the boundary is at the old kola tree, about 12 m further south.' }, { by, ts: t += 60000 });
    PP.record(get('a'), 'plot.witness', { name: 'Zahia village land committee', role: 'Customary authority', statement: 'Present when the boundary was walked.' }, { by, ts: t += 60000 });
    PP.record(get('a'), 'plot.consent', { sharedWith: 'Zahia Cocoa Cooperative', purpose: 'EU due diligence for cocoa sold through the cooperative', granted: true, until: '2027-12-31' }, { by, ts: t += 60000 });
    PP.record(get('c'), 'plot.neighbour', { name: 'Ama Kouassi', side: 'south', status: 'disputed', note: 'Same disagreement over the kola tree.' }, { by, ts: t += 60000 });
    PP.record(get('l'), 'plot.neighbour', { name: 'Wamala John', side: 'east', status: 'agreed' }, { by, ts: t += 60000 });
    PP.record(get('l'), 'plot.neighbour', { name: 'Mutonyi Grace', side: 'south', status: 'agreed' }, { by, ts: t += 60000 });
    PP.record(get('l'), 'plot.witness', { name: 'LC1 chairperson, Bumbo', role: 'Local council', statement: 'Confirms the plot has been farmed by this family since before 2020.' }, { by, ts: t += 60000 });
    PP.record(get('l'), 'plot.consent', { sharedWith: 'Mbale coffee exporters', purpose: 'Proof of origin for EU buyers', granted: true }, { by, ts: t += 60000 });
    return reg;
  }

  /** The messy plots as one GeoJSON file, as a cooperative might receive it. */
  function messyGeoJSON() {
    return {
      type: 'FeatureCollection',
      features: plots().map(p => {
        const props = { ProductionPlace: p.name, ProducerName: p.producer.name, ProducerCountry: p.producer.country, commodity: p.commodity };
        if (p.declaredArea !== undefined) props.Area = p.declaredArea;
        return { type: 'Feature', properties: props, geometry: p.geometry };
      })
    };
  }

  const api = { plots, buildRegister, messyGeoJSON, rect, walked };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PlotSamples = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

