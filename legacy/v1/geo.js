/* Plot Passport geometry engine.
 * Pure JavaScript, no dependencies, works in browsers and Node.
 * Measures plots, reads the common field formats, checks them against the
 * EUDR Information System rules, repairs what can be repaired safely, and
 * writes GeoJSON that the EU system accepts.
 */
(function (root) {
  'use strict';

  const Countries = (typeof module !== 'undefined' && module.exports)
    ? require('./countries.js')
    : root.PlotCountries;

  /* ------------------------------------------------------------------ */
  /* Constants                                                          */
  /* ------------------------------------------------------------------ */

  const R_MEAN = 6371008.8;        // mean Earth radius, metres
  const R_AUTHALIC = 6371007.181;  // radius of the sphere with the same area as WGS84
  const DEG = Math.PI / 180;
  const EUDR = {
    decimals: 6,
    pointAreaThresholdHa: 4,        // above this a plot needs a polygon (except cattle)
    maxFileBytes: 25 * 1024 * 1024, // per due diligence statement
    defaultPointAreaHa: 4,
    allowedTypes: ['Point', 'MultiPoint', 'Polygon', 'MultiPolygon'],
    properties: ['ProductionPlace', 'Area', 'ProducerName', 'ProducerCountry']
  };
  const COMMODITIES = ['cattle', 'cocoa', 'coffee', 'oil palm', 'rubber', 'soya', 'wood'];

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                      */
  /* ------------------------------------------------------------------ */

  const round6 = (x) => Math.round(x * 1e6) / 1e6;
  const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
  const samePos = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
  const clone = (x) => JSON.parse(JSON.stringify(x));

  function decimalsOf(x) {
    if (!isNum(x)) return 0;
    const s = String(x);
    if (s.includes('e-')) return Number(s.split('e-')[1]) + (s.split('e-')[0].split('.')[1] || '').length;
    return (s.split('.')[1] || '').length;
  }

  /** Haversine distance in metres between two [lon, lat] positions. */
  function distance(a, b) {
    const p1 = a[1] * DEG, p2 = b[1] * DEG;
    const dp = p2 - p1, dl = (b[0] - a[0]) * DEG;
    const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return 2 * R_MEAN * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  /** Local metric projection around an origin; accurate enough at plot scale (a few km). */
  function projector(origin) {
    const lon0 = origin[0], lat0 = origin[1];
    const kx = DEG * R_MEAN * Math.cos(lat0 * DEG), ky = DEG * R_MEAN;
    return {
      fwd: (p) => [(p[0] - lon0) * kx, (p[1] - lat0) * ky],
      inv: (xy) => [lon0 + xy[0] / kx, lat0 + xy[1] / ky]
    };
  }

  /** Ring without its closing position. */
  function openRing(ring) {
    return ring.length > 1 && samePos(ring[0], ring[ring.length - 1]) ? ring.slice(0, -1) : ring.slice();
  }
  function closeRing(ring) {
    const r = openRing(ring);
    if (r.length) r.push(r[0].slice());
    return r;
  }

  /* ------------------------------------------------------------------ */
  /* Measurements                                                       */
  /* ------------------------------------------------------------------ */

  /** Area of a ring on the sphere, square metres (always positive). */
  function ringArea(ring) {
    const r = openRing(ring);
    const n = r.length;
    if (n < 3) return 0;
    let total = 0;
    for (let i = 0; i < n; i++) {
      const a = r[i], b = r[(i + 1) % n];
      total += (b[0] - a[0]) * DEG * (2 + Math.sin(a[1] * DEG) + Math.sin(b[1] * DEG));
    }
    return Math.abs(total * R_AUTHALIC * R_AUTHALIC / 2);
  }

  /** Signed planar area in the local projection: positive when counter-clockwise. */
  function signedArea(ring) {
    const r = openRing(ring);
    if (r.length < 3) return 0;
    const P = projector(r[0]);
    const xy = r.map(P.fwd);
    let s = 0;
    for (let i = 0; i < xy.length; i++) {
      const a = xy[i], b = xy[(i + 1) % xy.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return s / 2;
  }

  function polygonArea(coords) {
    if (!coords || !coords.length) return 0;
    let a = ringArea(coords[0]);
    for (let i = 1; i < coords.length; i++) a -= ringArea(coords[i]);
    return Math.max(0, a);
  }

  /** Area of a geometry in hectares. Points have no measured area. */
  function areaHa(geometry) {
    if (!geometry) return 0;
    if (geometry.type === 'Polygon') return polygonArea(geometry.coordinates) / 10000;
    if (geometry.type === 'MultiPolygon') return geometry.coordinates.reduce((s, p) => s + polygonArea(p), 0) / 10000;
    return 0;
  }

  function perimeter(ring) {
    const r = closeRing(ring);
    let p = 0;
    for (let i = 1; i < r.length; i++) p += distance(r[i - 1], r[i]);
    return p;
  }

  function allPositions(geometry) {
    if (!geometry || !geometry.coordinates) return [];
    switch (geometry.type) {
      case 'Point': return [geometry.coordinates];
      case 'MultiPoint': case 'LineString': return geometry.coordinates;
      case 'Polygon': case 'MultiLineString': return geometry.coordinates.flat();
      case 'MultiPolygon': return geometry.coordinates.flat(2);
      default: return [];
    }
  }

  function bbox(geometry) {
    const ps = allPositions(geometry);
    if (!ps.length) return null;
    let b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of ps) {
      b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]);
      b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]);
    }
    return b;
  }

  /** Area-weighted centroid of the largest polygon, or the point itself. */
  function centroid(geometry) {
    if (!geometry) return null;
    if (geometry.type === 'Point') return geometry.coordinates.slice(0, 2);
    let ring = null;
    if (geometry.type === 'Polygon') ring = geometry.coordinates[0];
    else if (geometry.type === 'MultiPolygon') {
      let best = -1;
      for (const p of geometry.coordinates) { const a = ringArea(p[0]); if (a > best) { best = a; ring = p[0]; } }
    }
    const ps = ring ? openRing(ring) : allPositions(geometry);
    if (!ps.length) return null;
    const P = projector(ps[0]);
    const xy = ps.map(P.fwd);
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < xy.length; i++) {
      const p = xy[i], q = xy[(i + 1) % xy.length];
      const f = p[0] * q[1] - q[0] * p[1];
      a += f; cx += (p[0] + q[0]) * f; cy += (p[1] + q[1]) * f;
    }
    if (Math.abs(a) < 1e-9) {
      const m = xy.reduce((s, p) => [s[0] + p[0] / xy.length, s[1] + p[1] / xy.length], [0, 0]);
      return P.inv(m).map(round6);
    }
    return P.inv([cx / (3 * a), cy / (3 * a)]).map(round6);
  }

  /* ------------------------------------------------------------------ */
  /* Planar predicates in the local projection                          */
  /* ------------------------------------------------------------------ */

  function orient(a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }
  function onSegment(a, b, p, eps) {
    return Math.min(a[0], b[0]) - eps <= p[0] && p[0] <= Math.max(a[0], b[0]) + eps &&
      Math.min(a[1], b[1]) - eps <= p[1] && p[1] <= Math.max(a[1], b[1]) + eps;
  }
  /** True when segments ab and cd share at least one point. eps in metres squared for collinearity. */
  function segmentsTouch(a, b, c, d) {
    const eps = 1e-9;
    const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
    if (((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) && ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))) return true;
    if (Math.abs(o1) <= eps && onSegment(a, b, c, 1e-7)) return true;
    if (Math.abs(o2) <= eps && onSegment(a, b, d, 1e-7)) return true;
    if (Math.abs(o3) <= eps && onSegment(c, d, a, 1e-7)) return true;
    if (Math.abs(o4) <= eps && onSegment(c, d, b, 1e-7)) return true;
    return false;
  }

  /** Pairs of crossing edges of a ring, with the approximate crossing position. */
  function selfIntersections(ring, limit) {
    limit = limit || 20;
    const r = openRing(ring);
    const n = r.length;
    if (n < 4) return [];
    const P = projector(r[0]);
    const xy = r.map(P.fwd);
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = xy[i], b = xy[(i + 1) % n];
      for (let j = i + 1; j < n; j++) {
        if (j === i || (j + 1) % n === i || (i + 1) % n === j) continue; // adjacent edges share a vertex
        const c = xy[j], d = xy[(j + 1) % n];
        if (segmentsTouch(a, b, c, d)) {
          out.push({ edges: [i, j], at: P.inv([(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4]).map(round6) });
          if (out.length >= limit) return out;
        }
      }
    }
    return out;
  }

  function pointInRingXY(pt, xy) {
    let inside = false;
    for (let i = 0, j = xy.length - 1; i < xy.length; j = i++) {
      const a = xy[i], b = xy[j];
      if (((a[1] > pt[1]) !== (b[1] > pt[1])) && (pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0])) inside = !inside;
    }
    return inside;
  }

  /** Polygons of a geometry as arrays of rings (open), for overlap tests. */
  function polygonsOf(geometry) {
    if (!geometry) return [];
    if (geometry.type === 'Polygon') return [geometry.coordinates];
    if (geometry.type === 'MultiPolygon') return geometry.coordinates;
    return [];
  }

  /** Approximate overlap between two polygon geometries, in square metres, by grid sampling. */
  function overlapArea(g1, g2, samples) {
    samples = samples || 90;
    const b1 = bbox(g1), b2 = bbox(g2);
    if (!b1 || !b2) return 0;
    const ib = [Math.max(b1[0], b2[0]), Math.max(b1[1], b2[1]), Math.min(b1[2], b2[2]), Math.min(b1[3], b2[3])];
    if (ib[0] >= ib[2] || ib[1] >= ib[3]) return 0;
    const P = projector([ib[0], ib[1]]);
    const toXY = (polys) => polys.map(rings => rings.map(r => openRing(r).map(P.fwd)));
    const A = toXY(polygonsOf(g1)), B = toXY(polygonsOf(g2));
    if (!A.length || !B.length) return 0;
    const inside = (polys, pt) => polys.some(rings => pointInRingXY(pt, rings[0]) && !rings.slice(1).some(h => pointInRingXY(pt, h)));
    const lo = P.fwd([ib[0], ib[1]]), hi = P.fwd([ib[2], ib[3]]);
    const w = (hi[0] - lo[0]) / samples, h = (hi[1] - lo[1]) / samples;
    let hits = 0;
    for (let i = 0; i < samples; i++) {
      for (let j = 0; j < samples; j++) {
        const pt = [lo[0] + (i + 0.5) * w, lo[1] + (j + 0.5) * h];
        if (inside(A, pt) && inside(B, pt)) hits++;
      }
    }
    return hits * w * h;
  }

  /* ------------------------------------------------------------------ */
  /* Ring clean-up                                                      */
  /* ------------------------------------------------------------------ */

  /** True when every corner lies within half a metre of the line through the two farthest corners. */
  function isCollinear(ring) {
    const r = openRing(ring);
    if (r.length < 3) return true;
    const P = projector(r[0]);
    const xy = r.map(P.fwd);
    let a = 0, b = 0, best = -1;
    for (let i = 0; i < xy.length; i++) for (let j = i + 1; j < xy.length; j++) {
      const d = Math.hypot(xy[i][0] - xy[j][0], xy[i][1] - xy[j][1]);
      if (d > best) { best = d; a = i; b = j; }
    }
    if (best < 0.5) return true;
    const A = xy[a], B = xy[b];
    return xy.every(p => Math.abs(orient(A, B, p)) / best < 0.5);
  }

  function roundRing(ring) { return ring.map(p => [round6(p[0]), round6(p[1])]); }

  function dedupeRing(ring) {
    const r = openRing(ring);
    const out = [];
    for (const p of r) if (!out.length || !samePos(out[out.length - 1], p)) out.push(p);
    while (out.length > 1 && samePos(out[0], out[out.length - 1])) out.pop();
    return closeRing(out);
  }

  /** Vertices that look like GPS jumps: a sharp out-and-back far from both neighbours. */
  function findSpikes(ring) {
    const r = openRing(ring);
    const n = r.length;
    if (n < 5) return [];
    const P = projector(r[0]);
    const xy = r.map(P.fwd);
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const edges = xy.map((p, i) => d(p, xy[(i + 1) % n])).sort((a, b) => a - b);
    const median = edges[Math.floor(n / 2)] || 0;
    const spikes = [];
    for (let i = 0; i < n; i++) {
      const p = xy[(i - 1 + n) % n], v = xy[i], q = xy[(i + 1) % n];
      const a = d(p, v), b = d(v, q), c = d(p, q);
      if (!a || !b) continue;
      const cos = ((p[0] - v[0]) * (q[0] - v[0]) + (p[1] - v[1]) * (q[1] - v[1])) / (a * b);
      const angle = Math.acos(Math.max(-1, Math.min(1, cos))) / DEG;
      if (angle < 20 && Math.min(a, b) > Math.max(25, 1.5 * median) && c < 0.5 * Math.min(a, b)) spikes.push(i);
    }
    return spikes;
  }

  function removeVertices(ring, idx) {
    const set = new Set(idx);
    return closeRing(openRing(ring).filter((_, i) => !set.has(i)));
  }

  /** Douglas-Peucker on a closed ring, tolerance in metres. Keeps at least 4 distinct vertices. */
  function simplifyRing(ring, tolerance) {
    const r = openRing(ring);
    if (r.length <= 4 || !(tolerance > 0)) return closeRing(r);
    const P = projector(r[0]);
    const xy = r.map(P.fwd);
    const segDist = (p, a, b) => {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const L = dx * dx + dy * dy;
      let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    };
    const dp = (pts, first, last, keep) => {
      let max = 0, idx = -1;
      for (let i = first + 1; i < last; i++) {
        const dd = segDist(pts[i], pts[first], pts[last]);
        if (dd > max) { max = dd; idx = i; }
      }
      if (max > tolerance && idx > 0) { keep[idx] = true; dp(pts, first, idx, keep); dp(pts, idx, last, keep); }
    };
    // split at the vertex farthest from the first one
    let far = 1, fd = 0;
    for (let i = 1; i < xy.length; i++) { const dd = Math.hypot(xy[i][0] - xy[0][0], xy[i][1] - xy[0][1]); if (dd > fd) { fd = dd; far = i; } }
    const keep = new Array(xy.length).fill(false);
    keep[0] = keep[far] = true;
    const loop = xy.concat([xy[0]]);
    dp(loop, 0, far, keep);
    const keep2 = new Array(loop.length).fill(false);
    dp(loop, far, loop.length - 1, keep2);
    for (let i = far; i < xy.length; i++) if (keep2[i]) keep[i] = true;
    let out = r.filter((_, i) => keep[i]);
    if (out.length < 4) {
      // keep the most significant vertices instead of collapsing the plot
      const scored = r.map((p, i) => ({ i, s: segDist(xy[i], xy[(i - 1 + xy.length) % xy.length], xy[(i + 1) % xy.length]) }))
        .sort((a, b) => b.s - a.s).slice(0, 4).map(o => o.i).sort((a, b) => a - b);
      out = scored.map(i => r[i]);
    }
    return closeRing(out);
  }

  function rewindRing(ring, ccw) {
    const s = signedArea(ring);
    if ((ccw && s < 0) || (!ccw && s > 0)) return closeRing(openRing(ring).reverse());
    return closeRing(ring);
  }

  /** Copy of a geometry with RFC 7946 ring order: exterior counter-clockwise, holes clockwise. */
  function rewind(geometry) {
    const g = clone(geometry);
    const fix = (poly) => poly.map((r, i) => rewindRing(r, i === 0));
    if (g.type === 'Polygon') g.coordinates = fix(g.coordinates);
    if (g.type === 'MultiPolygon') g.coordinates = g.coordinates.map(fix);
    return g;
  }

  function mapPositions(geometry, fn) {
    const g = clone(geometry);
    const mp = (p) => fn(p);
    switch (g.type) {
      case 'Point': g.coordinates = mp(g.coordinates); break;
      case 'MultiPoint': case 'LineString': g.coordinates = g.coordinates.map(mp); break;
      case 'Polygon': case 'MultiLineString': g.coordinates = g.coordinates.map(r => r.map(mp)); break;
      case 'MultiPolygon': g.coordinates = g.coordinates.map(p => p.map(r => r.map(mp))); break;
    }
    return g;
  }

  /* ------------------------------------------------------------------ */
  /* Coordinates typed by people                                        */
  /* ------------------------------------------------------------------ */

  /** Reads 6.8201, "6.8201 N", "6°49'12.3\"N", "6 49 12.3 S", "-5,2741" (decimal comma). */
  function parseCoordinate(input) {
    if (isNum(input)) return input;
    let s = String(input || '').trim().toUpperCase().replace(/[′’']/g, "'").replace(/[″”"]/g, '"');
    if (!s) return NaN;
    let sign = 1;
    if (/[SW]/.test(s)) sign = -1;
    s = s.replace(/[NSEWO]/g, ' ').trim();
    if (/^-/.test(s)) { sign = -sign; s = s.slice(1); }
    if (/^\d+,\d+$/.test(s)) s = s.replace(',', '.');
    const parts = s.split(/[°:'"\s]+/).filter(Boolean).map(Number);
    if (!parts.length || parts.some(x => !Number.isFinite(x))) return NaN;
    const [d, m = 0, sec = 0] = parts;
    if (m >= 60 || sec >= 60) return NaN;
    return sign * (d + m / 60 + sec / 3600);
  }

  /* ------------------------------------------------------------------ */
  /* Reading files                                                      */
  /* ------------------------------------------------------------------ */

  const NAME_KEYS = ['ProductionPlace', 'productionplace', 'production_place', 'name', 'Name', 'NAME', 'plot', 'plot_name', 'PlotName', 'plot_id', 'farm', 'farm_name'];
  const PRODUCER_KEYS = ['ProducerName', 'producername', 'producer', 'producer_name', 'Producer', 'farmer', 'farmer_name', 'Farmer', 'owner', 'grower'];
  const COUNTRY_KEYS = ['ProducerCountry', 'producercountry', 'country', 'Country', 'country_code', 'iso2'];
  const AREA_KEYS = ['Area', 'area', 'area_ha', 'Area_ha', 'hectares', 'ha', 'surface'];
  const COMMODITY_KEYS = ['commodity', 'Commodity', 'crop', 'Crop', 'product'];

  function pick(obj, keys) {
    if (!obj) return undefined;
    for (const k of keys) if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
    return undefined;
  }

  function makePlot(geometry, props, source, index, textual) {
    props = props || {};
    const name = pick(props, NAME_KEYS);
    let area = pick(props, AREA_KEYS);
    // CSV and KML hold only text, so a number written there is a number, not a typing mistake.
    if (textual && typeof area === 'string' && /^\s*\d+([.,]\d+)?\s*$/.test(area)) area = Number(area.replace(',', '.'));
    const commodity = pick(props, COMMODITY_KEYS);
    return {
      name: name != null ? String(name) : (source ? source + ' ' : 'Plot ') + (index + 1),
      producer: { name: pick(props, PRODUCER_KEYS) != null ? String(pick(props, PRODUCER_KEYS)) : '', country: pick(props, COUNTRY_KEYS) != null ? String(pick(props, COUNTRY_KEYS)).trim() : '' },
      commodity: commodity ? String(commodity).toLowerCase() : '',
      declaredArea: area,
      geometry,
      sourceProperties: props
    };
  }

  function parseGeoJSON(input) {
    const obj = typeof input === 'string' ? JSON.parse(input) : input;
    const plots = [];
    const problems = [];
    const push = (geom, props) => {
      if (!geom) { problems.push('A feature has no geometry and was skipped.'); return; }
      if (geom.type === 'GeometryCollection') {
        (geom.geometries || []).forEach((g, i) => {
          const p = makePlot(g, props, 'Plot', plots.length);
          p.name += ' (part ' + (i + 1) + ')';
          plots.push(p);
        });
        return;
      }
      plots.push(makePlot(geom, props, 'Plot', plots.length));
    };
    if (!obj || typeof obj !== 'object') throw new Error('This file is not GeoJSON.');
    if (obj.type === 'FeatureCollection') (obj.features || []).forEach(f => push(f && f.geometry, f && f.properties));
    else if (obj.type === 'Feature') push(obj.geometry, obj.properties);
    else if (obj.type && obj.coordinates !== undefined || obj.type === 'GeometryCollection') push(obj, {});
    else throw new Error('This file is not GeoJSON: no "type" was found.');
    if (obj.crs && obj.crs.properties && obj.crs.properties.name && !/4326|CRS84/i.test(obj.crs.properties.name)) {
      problems.push('The file declares the coordinate system ' + obj.crs.properties.name + '. The EU system only accepts WGS 84 (EPSG:4326) in decimal degrees.');
    }
    return { plots, problems };
  }

  function xmlText(s) {
    return String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
  }
  function kmlCoords(s) {
    return xmlText(s).split(/\s+/).filter(Boolean).map(t => t.split(',').map(Number)).filter(p => p.length >= 2 && p.every(Number.isFinite)).map(p => [p[0], p[1]]);
  }

  function parseKML(text) {
    const plots = [], problems = [];
    const placemarks = text.match(/<Placemark[\s>][\s\S]*?<\/Placemark>/gi) || [];
    placemarks.forEach((pm, i) => {
      const props = {};
      const nm = pm.match(/<name>([\s\S]*?)<\/name>/i);
      if (nm) props.name = xmlText(nm[1]);
      (pm.match(/<Data\s+name="[^"]*"[\s\S]*?<\/Data>/gi) || []).forEach(d => {
        const k = (d.match(/name="([^"]*)"/i) || [])[1];
        const v = (d.match(/<value>([\s\S]*?)<\/value>/i) || [])[1];
        if (k) props[k] = xmlText(v);
      });
      (pm.match(/<SimpleData\s+name="[^"]*"[\s\S]*?<\/SimpleData>/gi) || []).forEach(d => {
        const k = (d.match(/name="([^"]*)"/i) || [])[1];
        if (k) props[k] = xmlText(d.replace(/^<SimpleData[^>]*>/i, '').replace(/<\/SimpleData>$/i, ''));
      });
      const polys = (pm.match(/<Polygon[\s>][\s\S]*?<\/Polygon>/gi) || []).map(poly => {
        const outer = (poly.match(/<outerBoundaryIs>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/i) || [])[1];
        const inners = (poly.match(/<innerBoundaryIs>[\s\S]*?<\/innerBoundaryIs>/gi) || [])
          .map(ib => kmlCoords((ib.match(/<coordinates>([\s\S]*?)<\/coordinates>/i) || [])[1]));
        return [kmlCoords(outer)].concat(inners);
      }).filter(p => p[0].length);
      let geometry = null;
      if (polys.length === 1) geometry = { type: 'Polygon', coordinates: polys[0] };
      else if (polys.length > 1) geometry = { type: 'MultiPolygon', coordinates: polys };
      else {
        const line = pm.match(/<LineString[\s>][\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/i);
        const pt = pm.match(/<Point[\s>][\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/i);
        if (line) geometry = { type: 'LineString', coordinates: kmlCoords(line[1]) };
        else if (pt) geometry = { type: 'Point', coordinates: kmlCoords(pt[1])[0] };
      }
      if (!geometry || !geometry.coordinates) { problems.push('Placemark ' + (i + 1) + ' has no shape and was skipped.'); return; }
      plots.push(makePlot(geometry, props, 'Plot', plots.length, true));
    });
    if (!placemarks.length) throw new Error('No placemarks were found in this KML file.');
    return { plots, problems };
  }

  function parseGPX(text) {
    const plots = [], problems = [];
    const pts = (block, tag) => (block.match(new RegExp('<' + tag + '\\b[^>]*>', 'gi')) || []).map(t => {
      const lat = Number((t.match(/lat="([^"]+)"/i) || [])[1]);
      const lon = Number((t.match(/lon="([^"]+)"/i) || [])[1]);
      return [lon, lat];
    }).filter(p => p.every(Number.isFinite));
    const tracks = text.match(/<trk\b[\s\S]*?<\/trk>/gi) || [];
    tracks.forEach(trk => {
      const name = xmlText((trk.match(/<name>([\s\S]*?)<\/name>/i) || [])[1]);
      const c = pts(trk, 'trkpt');
      if (c.length) plots.push(makePlot({ type: 'LineString', coordinates: c }, { name: name || undefined }, 'Track', plots.length));
    });
    const routes = text.match(/<rte\b[\s\S]*?<\/rte>/gi) || [];
    routes.forEach(rte => {
      const name = xmlText((rte.match(/<name>([\s\S]*?)<\/name>/i) || [])[1]);
      const c = pts(rte, 'rtept');
      if (c.length) plots.push(makePlot({ type: 'LineString', coordinates: c }, { name: name || undefined }, 'Route', plots.length));
    });
    (text.match(/<wpt\b[\s\S]*?(?:<\/wpt>|\/>)/gi) || []).forEach(w => {
      const c = pts(w, 'wpt');
      const name = xmlText((w.match(/<name>([\s\S]*?)<\/name>/i) || [])[1]);
      if (c.length) plots.push(makePlot({ type: 'Point', coordinates: c[0] }, { name: name || undefined }, 'Waypoint', plots.length));
    });
    if (!plots.length) throw new Error('No tracks, routes or waypoints were found in this GPX file.');
    return { plots, problems };
  }

  /** CSV with quotes; delimiter guessed from the header line. */
  function parseCSVRows(text) {
    const first = text.split(/\r?\n/)[0] || '';
    const delim = [',', ';', '\t'].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = [];
    let row = [], field = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (ch === '"') q = false;
        else field += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(field); field = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        if (row.some(c => c !== '')) rows.push(row);
        row = [];
      } else field += ch;
    }
    row.push(field);
    if (row.some(c => c !== '')) rows.push(row);
    return rows;
  }

  function parseODKShape(s) {
    const parts = String(s).split(';').map(x => x.trim()).filter(Boolean);
    const coords = parts.map(p => p.split(/\s+/).map(Number)).filter(a => a.length >= 2 && Number.isFinite(a[0]) && Number.isFinite(a[1])).map(a => [a[1], a[0]]);
    const acc = parts.map(p => Number(p.split(/\s+/)[3])).filter(Number.isFinite);
    return { coords, acc };
  }

  function parseWKT(s) {
    const t = String(s).trim();
    const m = t.match(/^(MULTIPOLYGON|POLYGON|POINT|LINESTRING)\s*(?:Z|M|ZM)?\s*(\(.*\))$/i);
    if (!m) return null;
    const type = m[1].toUpperCase();
    const nums = (chunk) => chunk.split(',').map(x => x.trim().split(/\s+/).map(Number)).filter(a => a.length >= 2 && a.every(Number.isFinite)).map(a => [a[0], a[1]]);
    const body = m[2];
    if (type === 'POINT') { const c = nums(body.replace(/[()]/g, '')); return c.length ? { type: 'Point', coordinates: c[0] } : null; }
    if (type === 'LINESTRING') return { type: 'LineString', coordinates: nums(body.replace(/[()]/g, '')) };
    const rings = (str) => (str.match(/\(([^()]+)\)/g) || []).map(r => nums(r.replace(/[()]/g, '')));
    if (type === 'POLYGON') return { type: 'Polygon', coordinates: rings(body) };
    const polys = body.slice(1, -1).split(/\)\s*\)\s*,\s*\(\s*\(/).map((p, i, arr) => {
      let q = p;
      if (i > 0) q = '((' + q;
      if (i < arr.length - 1) q = q + '))';
      return rings(q.replace(/^\(+/, '((').replace(/\)+$/, '))'));
    });
    return { type: 'MultiPolygon', coordinates: polys };
  }

  function parseCSV(text) {
    const rows = parseCSVRows(text.replace(/^﻿/, ''));
    if (rows.length < 2) throw new Error('This CSV file has no data rows.');
    const head = rows[0].map(h => h.trim());
    const lower = head.map(h => h.toLowerCase().replace(/^.*[/:]/, ''));
    const find = (cands) => lower.findIndex(h => cands.includes(h));
    const iLat = find(['lat', 'latitude', 'y', 'gps_lat', 'gps_latitude', '_gps_latitude', '_location_latitude']);
    const iLon = find(['lon', 'lng', 'long', 'longitude', 'x', 'gps_lon', 'gps_lng', 'gps_longitude', '_gps_longitude', '_location_longitude']);
    const iWkt = find(['wkt', 'geometry_wkt', 'the_geom', 'geom']);
    const iGeojson = find(['geojson', 'geometry']);
    let iShape = lower.findIndex(h => /geoshape|geotrace|boundary|polygon|shape/.test(h));
    if (iShape < 0) {
      const sample = rows[1];
      iShape = sample.findIndex(v => /^\s*-?\d+(\.\d+)?\s+-?\d+(\.\d+)?(\s+-?\d+(\.\d+)?){0,2}\s*;/.test(v));
    }
    const plots = [], problems = [];
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      const props = {};
      head.forEach((h, i) => { if (row[i] !== undefined && row[i] !== '') props[h] = row[i].trim(); });
      lower.forEach((h, i) => { if (row[i] !== undefined && row[i] !== '' && props[h] === undefined) props[h] = row[i].trim(); });
      let geometry = null, evidence = null;
      if (iShape >= 0 && row[iShape] && row[iShape].includes(';')) {
        const s = parseODKShape(row[iShape]);
        if (s.coords.length >= 2) geometry = { type: 'Polygon', coordinates: [s.coords] };
        if (s.acc.length) evidence = { accuracies: s.acc };
      } else if (iWkt >= 0 && row[iWkt]) geometry = parseWKT(row[iWkt]);
      else if (iGeojson >= 0 && row[iGeojson] && /^\s*\{/.test(row[iGeojson])) {
        try { const g = JSON.parse(row[iGeojson]); geometry = g.type === 'Feature' ? g.geometry : g; } catch (e) { /* reported below */ }
      } else if (iLat >= 0 && iLon >= 0) {
        const lat = parseCoordinate(row[iLat]), lon = parseCoordinate(row[iLon]);
        if (Number.isFinite(lat) && Number.isFinite(lon)) geometry = { type: 'Point', coordinates: [lon, lat] };
      }
      if (!geometry) { problems.push('Row ' + (r + 1) + ' has no readable location and was skipped.'); continue; }
      if (props.Area === undefined && props.area !== undefined) props.Area = props.area;
      const p = makePlot(geometry, props, 'Row', r - 1, true);
      if (/^Row \d+$/.test(p.name)) p.name = 'Row ' + (r + 1);
      if (evidence) p.evidence = evidence;
      plots.push(p);
    }
    if (!plots.length) throw new Error('No locations were found. Expected latitude and longitude columns, an ODK geoshape column, a WKT column or a GeoJSON column.');
    return { plots, problems };
  }

  /** Reads GeoJSON, KML, GPX or CSV, chosen from the file name and the content. */
  function parseAny(text, filename) {
    const name = String(filename || '').toLowerCase();
    const t = String(text || '').replace(/^﻿/, '').trim();
    if (!t) throw new Error('The file is empty.');
    if (/\.(geo)?json$/.test(name) || /^[{[]/.test(t)) return Object.assign({ format: 'GeoJSON' }, parseGeoJSON(t));
    if (/\.kml$/.test(name) || /<kml[\s>]/i.test(t)) return Object.assign({ format: 'KML' }, parseKML(t));
    if (/\.gpx$/.test(name) || /<gpx[\s>]/i.test(t)) return Object.assign({ format: 'GPX' }, parseGPX(t));
    if (/^%PDF/.test(t)) throw new Error('This is a PDF. The EU system and Plot Passport need GeoJSON, KML, GPX or CSV.');
    return Object.assign({ format: 'CSV' }, parseCSV(t));
  }

  /* ------------------------------------------------------------------ */
  /* Checks                                                             */
  /* ------------------------------------------------------------------ */

  function issue(level, code, message, extra) { return Object.assign({ level, code, message }, extra || {}); }

  function countryBoxHit(code, p) {
    const b = Countries.BOXES[code];
    if (!b) return null;
    const m = 0.5;
    return p[0] >= b[0] - m && p[0] <= b[2] + m && p[1] >= b[1] - m && p[1] <= b[3] + m;
  }

  function checkRing(ring, where, out) {
    const label = where ? where + ': ' : '';
    if (!Array.isArray(ring) || ring.some(p => !Array.isArray(p) || p.length < 2 || !isNum(p[0]) || !isNum(p[1]))) {
      out.push(issue('error', 'bad-position', label + 'Some positions are not pairs of numbers.'));
      return false;
    }
    if (ring.length && !samePos(ring[0], ring[ring.length - 1])) {
      out.push(issue('error', 'open-ring', label + 'The boundary is not closed: the last point must repeat the first one.', { fix: 'close' }));
    }
    const rounded = dedupeRing(roundRing(ring));
    const rawDistinct = openRing(ring).length;
    if (openRing(rounded).length < rawDistinct) {
      out.push(issue('error', 'duplicate-points', label + 'Some points repeat, or become identical when rounded to 6 decimals as the EU system does.', { fix: 'dedupe' }));
    }
    if (openRing(rounded).length < 3) {
      out.push(issue('error', 'too-few-points', label + 'A polygon needs at least 3 different corners (4 positions with the closing one).'));
      return false;
    }
    if (isCollinear(rounded)) {
      out.push(issue('error', 'degenerate', label + 'The corners lie on a line, so the polygon has no area.'));
      return false;
    }
    const spikes = findSpikes(rounded);
    if (spikes.length) {
      out.push(issue('warning', 'gps-spike', label + spikes.length + ' corner(s) look like GPS jumps: a sharp spike far from the rest of the boundary.', { fix: 'despike', vertices: spikes }));
    }
    const cuts = selfIntersections(rounded);
    if (cuts.length) {
      out.push(issue('error', 'self-intersection', label + 'The boundary crosses itself' + (cuts.length > 1 ? ' in ' + cuts.length + ' places' : '') + '. The EU system rejects this. Walk or draw the corners again in order around the plot.', { at: cuts.map(c => c.at) }));
    }
    return true;
  }

  /** Checks one geometry against the EUDR Information System rules and common field errors. */
  function checkGeometry(geometry, ctx) {
    ctx = ctx || {};
    const out = [];
    if (!geometry || typeof geometry !== 'object' || !geometry.type) {
      out.push(issue('error', 'no-geometry', 'There is no location.'));
      return out;
    }
    const type = geometry.type;
    if (type === 'LineString' || type === 'MultiLineString') {
      out.push(issue('error', 'line-geometry', 'This is a line, not an area. The EU system rejects lines. If it is the walk around the plot, close it into a polygon.', { fix: type === 'LineString' ? 'line-to-polygon' : undefined }));
      return out;
    }
    if (!EUDR.allowedTypes.includes(type)) {
      out.push(issue('error', 'geometry-type', 'The shape type "' + type + '" is not accepted. Use Point, MultiPoint, Polygon or MultiPolygon.'));
      return out;
    }
    const ps = allPositions(geometry);
    if (!ps.length) { out.push(issue('error', 'empty', 'The shape has no coordinates.')); return out; }
    const bad = ps.filter(p => !Array.isArray(p) || !isNum(p[0]) || !isNum(p[1]));
    if (bad.length) { out.push(issue('error', 'bad-position', 'Some positions are not pairs of numbers.')); return out; }
    const outOfRange = ps.filter(p => Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90);
    if (outOfRange.length) {
      const swappable = ps.every(p => Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
      out.push(issue('error', 'out-of-range', 'Coordinates are outside the valid range (latitude -90 to 90, longitude -180 to 180).' + (swappable ? ' Latitude and longitude look swapped.' : ''), { fix: swappable ? 'swap' : undefined }));
      return out;
    }
    if (ps.some(p => decimalsOf(p[0]) > EUDR.decimals || decimalsOf(p[1]) > EUDR.decimals)) {
      out.push(issue('info', 'precision', 'Coordinates have more than 6 decimals. The EU system cuts them to 6, which can damage a valid shape. Rounding them here is safer.', { fix: 'round' }));
    }
    if (ps.some(p => Math.abs(p[0]) < 1e-9 && Math.abs(p[1]) < 1e-9)) {
      out.push(issue('error', 'null-island', 'A position is exactly 0, 0, in the Gulf of Guinea. This usually means the GPS had no fix.'));
    }
    if (type === 'Polygon' || type === 'MultiPolygon') {
      const polys = type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
      if (type === 'MultiPolygon' && polys.length < 2) out.push(issue('info', 'single-multipolygon', 'This MultiPolygon has only one part; the EU system expects at least two. It can be saved as a simple Polygon.', { fix: 'single-polygon' }));
      polys.forEach((poly, k) => {
        const where = polys.length > 1 ? 'Part ' + (k + 1) : '';
        if (!Array.isArray(poly) || !poly.length) { out.push(issue('error', 'empty', (where ? where + ': ' : '') + 'This part is empty.')); return; }
        if (poly.length > 1) out.push(issue('error', 'holes', (where ? where + ': ' : '') + 'The polygon has ' + (poly.length - 1) + ' hole(s). The EU system rejects holes. Map the plot as two half-plots around the excluded area, or remove the hole if it was a mistake.', { fix: 'drop-holes' }));
        checkRing(poly[0], where, out);
      });
      const nVert = ps.length;
      if (nVert > 1000) out.push(issue('info', 'dense', 'The boundary has ' + nVert + ' points. Straight edges only need their two ends; simplifying keeps files small (the EU limit is 25 MB per statement).', { fix: 'simplify' }));
      const ring0 = polys[0] && polys[0][0];
      if (ring0 && ring0.length >= 4 && signedArea(ring0) < 0) out.push(issue('info', 'orientation', 'The corners go clockwise. The GeoJSON standard prefers counter-clockwise; it is fixed automatically on export.', { fix: 'rewind' }));
    }
    if (type === 'MultiPoint' && geometry.coordinates.length < 2) out.push(issue('info', 'single-multipoint', 'This MultiPoint has only one point.', { fix: 'single-point' }));
    // Size sanity
    const ha = areaHa(geometry);
    if ((type === 'Polygon' || type === 'MultiPolygon') && out.every(i => i.level !== 'error' || i.code === 'holes' || i.code === 'open-ring' || i.code === 'duplicate-points')) {
      if (ha > 0 && ha < 0.01) out.push(issue('warning', 'tiny', 'The plot measures ' + fmtArea(ha) + ', which is very small for a farm. Check the corners.'));
      if (ha > 5000) out.push(issue('warning', 'huge', 'The plot measures ' + fmtArea(ha) + '. Check that it is one plot and that the corners are right.'));
    }
    // Country check
    const country = (ctx.country || '').toUpperCase();
    const c = centroid(geometry);
    if (country && Countries.BOXES[country] && c) {
      if (countryBoxHit(country, c) === false) {
        const swapped = [c[1], c[0]];
        const flipped = [-c[0], c[1]], flippedLat = [c[0], -c[1]];
        let hint = '';
        let fix;
        if (countryBoxHit(country, swapped)) { hint = ' Latitude and longitude look swapped.'; fix = 'swap'; }
        else if (countryBoxHit(country, flipped)) { hint = ' The longitude sign looks wrong (east and west mixed up).'; fix = 'flip-lon'; }
        else if (countryBoxHit(country, flippedLat)) { hint = ' The latitude sign looks wrong (north and south mixed up).'; fix = 'flip-lat'; }
        out.push(issue('warning', 'outside-country', 'The plot is not in ' + (Countries.NAMES[country] || country) + ', the producer country given.' + hint, { fix }));
      }
    }
    return out;
  }

  function fmtArea(ha) {
    if (!isNum(ha)) return '';
    if (ha < 1) return Math.round(ha * 10000).toLocaleString('en-US') + ' m²';
    return (Math.round(ha * 100) / 100).toLocaleString('en-US') + ' ha';
  }

  /** Checks a plot: its geometry plus the details the EU system reads. */
  function checkPlot(plot, opts) {
    opts = opts || {};
    const out = checkGeometry(plot.geometry, { country: plot.producer && plot.producer.country });
    const country = plot.producer && plot.producer.country ? String(plot.producer.country).trim() : '';
    if (!country) out.push(issue(opts.multiProducer ? 'error' : 'warning', 'no-country', 'The producer country is missing. It is required when a file holds several producers.'));
    else if (!Countries.NAMES[country.toUpperCase()] || country.length !== 2) out.push(issue('error', 'bad-country', '"' + country + '" is not a two-letter ISO country code (for example CI, GH, BR, ID).', { fix: Countries.NAMES[country.toUpperCase()] ? 'country-case' : undefined }));
    else if (country !== country.toUpperCase()) out.push(issue('info', 'country-case', 'Country codes are written in capitals.', { fix: 'country-case' }));
    if (!plot.name) out.push(issue('warning', 'no-name', 'The plot has no name. The EU system recommends a ProductionPlace name.'));
    const g = plot.geometry;
    const commodity = (plot.commodity || '').toLowerCase();
    if (g && (g.type === 'Point' || g.type === 'MultiPoint')) {
      const declared = plot.declaredArea;
      if (declared !== undefined && declared !== null && declared !== '') {
        const n = typeof declared === 'number' ? declared : Number(String(declared).replace(',', '.'));
        if (typeof declared !== 'number') out.push(issue(Number.isFinite(n) ? 'error' : 'error', 'area-type', 'The area is written as text ("' + declared + '"). The EU system then reads 0. It must be a number in hectares.', { fix: Number.isFinite(n) ? 'area-number' : undefined }));
        if (Number.isFinite(n) && n > EUDR.pointAreaThresholdHa && commodity !== 'cattle') {
          out.push(issue('error', 'point-over-4ha', 'This plot is ' + fmtArea(n) + ' but is given as a single point. Plots over 4 hectares need a polygon of their boundary (cattle excepted).'));
        }
        if (Number.isFinite(n) && n < 0.0001) {
          out.push(issue('error', 'area-too-small', 'The area must be at least 0.0001 ha (1 m²) for the EU system. Check the unit: it must be hectares.'));
        }
      } else {
        out.push(issue('info', 'point-no-area', 'A point with no area is counted by the EU system as 4 hectares. Give the real area if you know it.'));
      }
    }
    if (g && (g.type === 'Polygon' || g.type === 'MultiPolygon') && opts.preferPoints) {
      const ha = areaHa(g);
      if (ha > 0 && ha <= EUDR.pointAreaThresholdHa) out.push(issue('info', 'could-be-point', 'Under 4 hectares, a single point is allowed. Keeping the polygon is better evidence.'));
    }
    if (commodity && !COMMODITIES.includes(commodity)) out.push(issue('info', 'commodity', 'The EUDR covers cattle, cocoa, coffee, oil palm, rubber, soya and wood. "' + plot.commodity + '" is not one of them.'));
    if (plot.sourceProperties) {
      const keys = Object.keys(plot.sourceProperties);
      const wrongCase = keys.filter(k => EUDR.properties.some(p => p.toLowerCase() === k.toLowerCase() && p !== k));
      if (wrongCase.length) out.push(issue('info', 'property-case', 'The EU system reads property names exactly: ' + wrongCase.join(', ') + ' will be renamed on export.'));
    }
    if (plot.evidence && Array.isArray(plot.evidence.accuracies) && plot.evidence.accuracies.length) {
      const worst = Math.max.apply(null, plot.evidence.accuracies);
      if (worst > 15) out.push(issue('warning', 'low-accuracy', 'Some corners were recorded with a GPS accuracy of ' + Math.round(worst) + ' m. Re-measure those corners in the open, away from tree cover, if you can.'));
    }
    return out;
  }

  /** Checks across plots: shared points, overlaps and duplicates. */
  function checkBatch(plots, opts) {
    opts = opts || {};
    const out = [];
    const keyOf = (p) => p.geometry && p.geometry.type === 'Point' ? round6(p.geometry.coordinates[0]) + ',' + round6(p.geometry.coordinates[1]) : null;
    const groups = {};
    plots.forEach((p, i) => { const k = keyOf(p); if (k) (groups[k] = groups[k] || []).push(i); });
    Object.keys(groups).forEach(k => {
      if (groups[k].length > 1) out.push(issue('warning', 'shared-point', groups[k].length + ' plots share exactly the same point. This often means a village or office location was recorded instead of each farm.', { plots: groups[k] }));
    });
    const polys = plots.map((p, i) => ({ i, g: p.geometry, b: p.geometry && (p.geometry.type === 'Polygon' || p.geometry.type === 'MultiPolygon') ? bbox(p.geometry) : null }))
      .filter(x => x.b);
    const limit = opts.maxPairs || 20000;
    let pairs = 0;
    for (let a = 0; a < polys.length; a++) {
      for (let b = a + 1; b < polys.length; b++) {
        const A = polys[a], B = polys[b];
        if (A.b[0] > B.b[2] || B.b[0] > A.b[2] || A.b[1] > B.b[3] || B.b[1] > A.b[3]) continue;
        if (++pairs > limit) { out.push(issue('info', 'overlap-limit', 'Only the first ' + limit + ' nearby pairs of plots were compared.')); return out; }
        const ov = overlapArea(A.g, B.g);
        if (ov <= 0) continue;
        const aA = areaHa(A.g) * 10000, aB = areaHa(B.g) * 10000;
        const share = ov / Math.min(aA, aB);
        if (share > 0.9 && Math.abs(aA - aB) / Math.max(aA, aB) < 0.2) {
          out.push(issue('warning', 'duplicate-plot', 'Plots "' + plots[A.i].name + '" and "' + plots[B.i].name + '" cover the same land. The same plot may have been mapped twice.', { plots: [A.i, B.i], overlapM2: Math.round(ov) }));
        } else if (ov > Math.max(20, 0.02 * Math.min(aA, aB))) {
          out.push(issue('warning', 'overlap', 'Plots "' + plots[A.i].name + '" and "' + plots[B.i].name + '" overlap by about ' + fmtArea(ov / 10000) + '. Either a boundary is wrong or the neighbours disagree.', { plots: [A.i, B.i], overlapM2: Math.round(ov) }));
        }
      }
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Repairs                                                            */
  /* ------------------------------------------------------------------ */

  /** Fixes that never change where the boundary is (beyond 6-decimal rounding). */
  const SAFE_FIXES = ['close', 'round', 'dedupe', 'rewind', 'single-polygon', 'single-point', 'area-number', 'country-case'];

  /**
   * Applies fixes to a plot and returns { plot, changes }.
   * fixes: list of fix names; 'safe' expands to SAFE_FIXES.
   */
  function repairPlot(plot, fixes, opts) {
    opts = opts || {};
    let list = [];
    (fixes || ['safe']).forEach(f => { if (f === 'safe') list = list.concat(SAFE_FIXES); else list.push(f); });
    const want = new Set(list);
    const p = clone(plot);
    const changes = [];
    let g = p.geometry;
    const onRings = (fn) => {
      if (g.type === 'Polygon') g.coordinates = g.coordinates.map(fn);
      else if (g.type === 'MultiPolygon') g.coordinates = g.coordinates.map(poly => poly.map(fn));
    };
    if (g) {
      if (want.has('swap')) { g = mapPositions(g, q => [q[1], q[0]]); changes.push('Swapped latitude and longitude.'); }
      if (want.has('flip-lon')) { g = mapPositions(g, q => [-q[0], q[1]]); changes.push('Changed the sign of the longitude.'); }
      if (want.has('flip-lat')) { g = mapPositions(g, q => [q[0], -q[1]]); changes.push('Changed the sign of the latitude.'); }
      if (want.has('line-to-polygon') && g.type === 'LineString') {
        const ring = closeRing(g.coordinates.map(q => [q[0], q[1]]));
        g = { type: 'Polygon', coordinates: [ring] };
        changes.push('Closed the walked line into a polygon.');
      }
      if (want.has('drop-holes')) {
        let n = 0;
        if (g.type === 'Polygon' && g.coordinates.length > 1) { n += g.coordinates.length - 1; g.coordinates = [g.coordinates[0]]; }
        if (g.type === 'MultiPolygon') g.coordinates = g.coordinates.map(poly => { if (poly.length > 1) n += poly.length - 1; return [poly[0]]; });
        if (n) changes.push('Removed ' + n + ' hole(s): the plot now includes that land.');
      }
      if (want.has('single-polygon') && g.type === 'MultiPolygon' && g.coordinates.length === 1) { g = { type: 'Polygon', coordinates: g.coordinates[0] }; changes.push('Saved the single-part MultiPolygon as a Polygon.'); }
      if (want.has('single-point') && g.type === 'MultiPoint' && g.coordinates.length === 1) { g = { type: 'Point', coordinates: g.coordinates[0] }; changes.push('Saved the single MultiPoint as a Point.'); }
      if (want.has('round')) {
        const before = JSON.stringify(g);
        g = mapPositions(g, q => [round6(q[0]), round6(q[1])]);
        if (JSON.stringify(g) !== before) changes.push('Rounded coordinates to 6 decimals (about 11 cm).');
      }
      if (want.has('close')) {
        let n = 0;
        onRings(r => { if (r.length && !samePos(r[0], r[r.length - 1])) { n++; return closeRing(r); } return r; });
        if (n) changes.push('Closed ' + n + ' boundary ring(s).');
      }
      if (want.has('dedupe')) {
        let n = 0;
        onRings(r => { const d = dedupeRing(roundRing(r)); n += r.length - d.length; return d; });
        if (n > 0) changes.push('Removed ' + n + ' repeated point(s).');
      }
      if (want.has('despike')) {
        let n = 0;
        onRings(r => { const s = findSpikes(r); n += s.length; return s.length ? removeVertices(r, s) : r; });
        if (n) changes.push('Removed ' + n + ' GPS spike(s).');
      }
      if (want.has('simplify')) {
        let before = 0, after = 0;
        const tol = opts.tolerance || 1;
        onRings(r => { before += r.length; const s = simplifyRing(r, tol); after += s.length; return s; });
        if (after < before) changes.push('Simplified the boundary from ' + before + ' to ' + after + ' points (within ' + tol + ' m).');
      }
      if (want.has('rewind') && (g.type === 'Polygon' || g.type === 'MultiPolygon')) {
        const before = JSON.stringify(g);
        g = rewind(g);
        if (JSON.stringify(g) !== before) changes.push('Put the corners in counter-clockwise order.');
      }
      p.geometry = g;
    }
    if (want.has('area-number') && p.declaredArea !== undefined && typeof p.declaredArea !== 'number') {
      const n = Number(String(p.declaredArea).replace(',', '.'));
      if (Number.isFinite(n)) { p.declaredArea = n; changes.push('Stored the area as a number (' + n + ' ha).'); }
    }
    if (want.has('country-case') && p.producer && p.producer.country && p.producer.country !== p.producer.country.toUpperCase()) {
      p.producer.country = p.producer.country.toUpperCase(); changes.push('Wrote the country code in capitals.');
    }
    return { plot: p, changes };
  }

  /* ------------------------------------------------------------------ */
  /* EUDR export                                                        */
  /* ------------------------------------------------------------------ */

  /**
   * Builds the GeoJSON FeatureCollection for the EUDR Information System.
   * opts.producerNames: include ProducerName (needed to group producers in a multi-producer file).
   */
  function toEudrGeoJSON(plots, opts) {
    opts = opts || {};
    const features = plots.map(p => {
      let g = mapPositions(p.geometry, q => [round6(q[0]), round6(q[1])]);
      if (g.type === 'Polygon' || g.type === 'MultiPolygon') g = rewind(g);
      const props = {};
      if (p.name) props.ProductionPlace = String(p.name);
      if (opts.producerNames !== false && p.producer && p.producer.name) props.ProducerName = String(p.producer.name);
      if (p.producer && p.producer.country) props.ProducerCountry = String(p.producer.country).toUpperCase();
      if ((g.type === 'Point' || g.type === 'MultiPoint') && p.declaredArea !== undefined && p.declaredArea !== '') {
        const n = typeof p.declaredArea === 'number' ? p.declaredArea : Number(String(p.declaredArea).replace(',', '.'));
        if (Number.isFinite(n)) props.Area = Math.round(n * 10000) / 10000;
      }
      return { type: 'Feature', properties: props, geometry: { type: g.type, coordinates: g.coordinates } };
    });
    return { type: 'FeatureCollection', features };
  }

  function eudrFileReport(plots, opts) {
    const fc = toEudrGeoJSON(plots, opts);
    const text = JSON.stringify(fc);
    const bytes = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(text).length : text.length;
    const perPlot = plots.map(p => checkPlot(p, opts));
    const errors = perPlot.reduce((s, l) => s + l.filter(i => i.level === 'error').length, 0);
    return { text, bytes, tooBig: bytes > EUDR.maxFileBytes, errors, ready: errors === 0 && bytes <= EUDR.maxFileBytes, featureCount: fc.features.length };
  }

  const api = {
    EUDR, COMMODITIES, SAFE_FIXES, R_MEAN,
    round6, distance, projector, ringArea, signedArea, polygonArea, areaHa, perimeter, bbox, centroid, allPositions,
    selfIntersections, findSpikes, isCollinear, simplifyRing, rewind, closeRing, openRing, dedupeRing, overlapArea, mapPositions,
    parseCoordinate, parseGeoJSON, parseKML, parseGPX, parseCSV, parseCSVRows, parseODKShape, parseWKT, parseAny,
    checkGeometry, checkPlot, checkBatch, repairPlot, toEudrGeoJSON, eudrFileReport, fmtArea, decimalsOf
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PlotGeo = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

