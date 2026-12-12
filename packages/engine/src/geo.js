/* Plot Passport geometry engine.
 * Measures plots, reads the common field formats, checks them against the
 * EUDR Information System rules and common field mistakes, repairs what can be
 * repaired safely, and writes GeoJSON that the EU system accepts.
 * Pure JavaScript; runs in browsers and in Node. */

import { NAMES, BOXES } from './countries.js';
import { describe, fmtArea } from './messages.js';
import { overlapAreaExact, candidatePairs, splitAroundHoles } from './clip.js';
import { borderDistanceKm, hasBorder } from './borders.js';

/* ------------------------------------------------------------------ */
/* Constants                                                          */
/* ------------------------------------------------------------------ */

/** Version of the rule set. Stored with every stored check so a result can be traced to its rules. */
export const RULES_VERSION = '2026.12.2';

export const R_MEAN = 6371008.8;        // mean Earth radius, metres
const R_AUTHALIC = 6371007.181;         // radius of the sphere with the same area as WGS84
const DEG = Math.PI / 180;

export const EUDR = {
  decimals: 6,
  pointAreaThresholdHa: 4,              // above this a plot needs a polygon (except cattle)
  maxFileBytes: 25 * 1024 * 1024,       // per due diligence statement
  defaultPointAreaHa: 4,
  minAreaHa: 0.0001,
  maxProducersPerCommodity: 1000,
  maxProducersPerStatement: 10000,
  allowedTypes: ['Point', 'MultiPoint', 'Polygon', 'MultiPolygon'],
  properties: ['ProductionPlace', 'Area', 'ProducerName', 'ProducerCountry']
};

export const COMMODITIES = ['cattle', 'cocoa', 'coffee', 'oil palm', 'rubber', 'soya', 'wood'];

/** Every rule, for documentation, the website and tests. kind: eu (EU system), field (our own), batch (across plots), file. */
export const RULES = [
  ['out-of-range', 'error', 'eu', 'swap'], ['projected-coordinates', 'error', 'eu', 'from-utm'], ['missing-decimal', 'error', 'field'],
  ['precision', 'info', 'eu', 'round'], ['duplicate-points', 'error', 'eu', 'dedupe'], ['geometry-type', 'error', 'eu'],
  ['line-geometry', 'error', 'eu', 'line-to-polygon'], ['open-ring', 'error', 'eu', 'close'], ['too-few-points', 'error', 'eu'],
  ['holes', 'error', 'eu', 'split-holes'], ['self-intersection', 'error', 'eu', 'reorder-corners'], ['degenerate', 'error', 'eu'],
  ['area-type', 'error', 'eu', 'area-number'], ['point-no-area', 'info', 'eu'], ['point-over-4ha', 'error', 'eu'],
  ['area-too-small', 'error', 'eu'], ['property-case', 'info', 'eu'], ['no-country', 'warning', 'eu'], ['bad-country', 'error', 'eu', 'country-case'],
  ['country-case', 'info', 'eu', 'country-case'], ['single-multipolygon', 'info', 'eu', 'single-polygon'], ['single-multipoint', 'info', 'eu', 'single-point'],
  ['file-too-big', 'error', 'file'], ['producer-limit', 'warning', 'file'],
  ['null-island', 'error', 'field'], ['antimeridian', 'error', 'field'], ['tiny', 'warning', 'field'], ['huge', 'warning', 'field'],
  ['gps-spike', 'warning', 'field', 'despike'], ['dense', 'info', 'field', 'simplify'], ['orientation', 'info', 'field', 'rewind'],
  ['outside-country', 'warning', 'field', 'swap'], ['far-parts', 'warning', 'field'], ['low-accuracy', 'warning', 'field'],
  ['no-name', 'warning', 'field'], ['commodity', 'info', 'field'], ['could-be-point', 'info', 'field'], ['simulated-capture', 'error', 'field'],
  ['boundary-disputed', 'warning', 'field'], ['area-changed', 'warning', 'field'],
  ['shared-point', 'warning', 'batch'], ['duplicate-plot', 'warning', 'batch'], ['overlap', 'warning', 'batch']
].map(([code, level, kind, fix]) => ({ code, level, kind, fix: fix || null }));

/* ------------------------------------------------------------------ */
/* Small helpers                                                      */
/* ------------------------------------------------------------------ */

export const round6 = (x) => Math.round(x * 1e6) / 1e6;
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const samePos = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
const clone = (x) => JSON.parse(JSON.stringify(x));

export function decimalsOf(x) {
  if (!isNum(x)) return 0;
  const s = String(x);
  if (s.includes('e-')) return Number(s.split('e-')[1]) + (s.split('e-')[0].split('.')[1] || '').length;
  return (s.split('.')[1] || '').length;
}

/** Haversine distance in metres between two [lon, lat] positions. */
export function distance(a, b) {
  const p1 = a[1] * DEG, p2 = b[1] * DEG;
  const dp = p2 - p1, dl = (b[0] - a[0]) * DEG;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R_MEAN * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Local metric projection around an origin; accurate enough at plot scale (a few km). */
export function projector(origin) {
  const lon0 = origin[0], lat0 = origin[1];
  const kx = DEG * R_MEAN * Math.cos(lat0 * DEG), ky = DEG * R_MEAN;
  return {
    fwd: (p) => [(p[0] - lon0) * kx, (p[1] - lat0) * ky],
    inv: (xy) => [lon0 + xy[0] / kx, lat0 + xy[1] / ky]
  };
}

/** Ring without its closing position. */
export function openRing(ring) {
  return ring.length > 1 && samePos(ring[0], ring[ring.length - 1]) ? ring.slice(0, -1) : ring.slice();
}
export function closeRing(ring) {
  const r = openRing(ring);
  if (r.length) r.push(r[0].slice());
  return r;
}

/* ------------------------------------------------------------------ */
/* Measurements                                                       */
/* ------------------------------------------------------------------ */

/** Area of a ring on the sphere, square metres (always positive). */
export function ringArea(ring) {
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
export function signedArea(ring) {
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

export function polygonArea(coords) {
  if (!coords || !coords.length) return 0;
  let a = ringArea(coords[0]);
  for (let i = 1; i < coords.length; i++) a -= ringArea(coords[i]);
  return Math.max(0, a);
}

/** Area of a geometry in hectares. Points have no measured area. */
export function areaHa(geometry) {
  if (!geometry) return 0;
  if (geometry.type === 'Polygon') return polygonArea(geometry.coordinates) / 10000;
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.reduce((s, p) => s + polygonArea(p), 0) / 10000;
  return 0;
}

export function perimeter(ring) {
  const r = closeRing(ring);
  let p = 0;
  for (let i = 1; i < r.length; i++) p += distance(r[i - 1], r[i]);
  return p;
}

export function allPositions(geometry) {
  if (!geometry || !geometry.coordinates) return [];
  switch (geometry.type) {
    case 'Point': return [geometry.coordinates];
    case 'MultiPoint': case 'LineString': return geometry.coordinates;
    case 'Polygon': case 'MultiLineString': return geometry.coordinates.flat();
    case 'MultiPolygon': return geometry.coordinates.flat(2);
    default: return [];
  }
}

export function bbox(geometry) {
  const ps = allPositions(geometry);
  if (!ps.length) return null;
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of ps) {
    if (!Array.isArray(p)) continue;
    b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]);
    b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]);
  }
  return Number.isFinite(b[0]) ? b : null;
}

/** Area-weighted centroid of the largest polygon, or the point itself. */
export function centroid(geometry) {
  if (!geometry) return null;
  if (geometry.type === 'Point') return Array.isArray(geometry.coordinates) ? geometry.coordinates.slice(0, 2) : null;
  let ring = null;
  if (geometry.type === 'Polygon') ring = geometry.coordinates[0];
  else if (geometry.type === 'MultiPolygon') {
    let best = -1;
    for (const p of geometry.coordinates) { const a = ringArea(p[0] || []); if (a > best) { best = a; ring = p[0]; } }
  }
  const ps = (ring ? openRing(ring) : allPositions(geometry)).filter(p => Array.isArray(p) && isNum(p[0]) && isNum(p[1]));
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
/** True when segments ab and cd share at least one point. */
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
export function selfIntersections(ring, limit = 20) {
  const r = openRing(ring);
  const n = r.length;
  if (n < 4) return [];
  const P = projector(r[0]);
  const xy = r.map(P.fwd);
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = xy[i], b = xy[(i + 1) % n];
    for (let j = i + 1; j < n; j++) {
      if ((j + 1) % n === i || (i + 1) % n === j) continue; // adjacent edges share a vertex
      const c = xy[j], d = xy[(j + 1) % n];
      if (segmentsTouch(a, b, c, d)) {
        out.push({ edges: [i, j], at: P.inv([(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4]).map(round6) });
        if (out.length >= limit) return out;
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Ring clean-up                                                      */
/* ------------------------------------------------------------------ */

/** True when every corner lies within half a metre of the line through the two farthest corners. */
export function isCollinear(ring) {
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

export function roundRing(ring) { return ring.map(p => [round6(p[0]), round6(p[1])]); }

export function dedupeRing(ring) {
  const r = openRing(ring);
  const out = [];
  for (const p of r) if (!out.length || !samePos(out[out.length - 1], p)) out.push(p);
  while (out.length > 1 && samePos(out[0], out[out.length - 1])) out.pop();
  return closeRing(out);
}

/** Vertices that look like GPS jumps: a sharp out-and-back far from both neighbours. */
export function findSpikes(ring) {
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
export function simplifyRing(ring, tolerance) {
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
export function rewind(geometry) {
  const g = clone(geometry);
  const fix = (poly) => poly.map((r, i) => rewindRing(r, i === 0));
  if (g.type === 'Polygon') g.coordinates = fix(g.coordinates);
  if (g.type === 'MultiPolygon') g.coordinates = g.coordinates.map(fix);
  return g;
}

/** Corners sorted by angle around their centre: undoes corners recorded in the wrong order. */
export function reorderCorners(ring) {
  const r = openRing(ring);
  if (r.length < 3) return closeRing(r);
  const P = projector(r[0]);
  const xy = r.map(P.fwd);
  const cx = xy.reduce((s, p) => s + p[0], 0) / xy.length, cy = xy.reduce((s, p) => s + p[1], 0) / xy.length;
  const order = xy.map((p, i) => ({ i, a: Math.atan2(p[1] - cy, p[0] - cx) })).sort((a, b) => a.a - b.a).map(o => o.i);
  return closeRing(order.map(i => r[i]));
}

export function mapPositions(geometry, fn) {
  const g = clone(geometry);
  switch (g.type) {
    case 'Point': g.coordinates = fn(g.coordinates); break;
    case 'MultiPoint': case 'LineString': g.coordinates = g.coordinates.map(fn); break;
    case 'Polygon': case 'MultiLineString': g.coordinates = g.coordinates.map(r => r.map(fn)); break;
    case 'MultiPolygon': g.coordinates = g.coordinates.map(p => p.map(r => r.map(fn))); break;
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* UTM to WGS 84 (for files exported from handheld GPS units)          */
/* ------------------------------------------------------------------ */

/** Converts UTM easting/northing (metres) in a zone to [lon, lat]. south: southern hemisphere. */
export function utmToLonLat(easting, northing, zone, south) {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996;
  const e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const x = easting - 500000, y = south ? northing - 10000000 : northing;
  const m = y / k0;
  const mu = m / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const n1 = a / Math.sqrt(1 - e2 * Math.sin(p1) ** 2);
  const t1 = Math.tan(p1) ** 2, c1 = ep2 * Math.cos(p1) ** 2;
  const r1 = a * (1 - e2) / Math.pow(1 - e2 * Math.sin(p1) ** 2, 1.5);
  const d = x / (n1 * k0);
  const lat = p1 - (n1 * Math.tan(p1) / r1) * (d * d / 2 - (5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * ep2) * d ** 4 / 24
    + (61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * ep2 - 3 * c1 * c1) * d ** 6 / 720);
  const lon0 = ((zone - 1) * 6 - 180 + 3) * DEG;
  const lon = lon0 + (d - (1 + 2 * t1 + c1) * d ** 3 / 6 + (5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * ep2 + 24 * t1 * t1) * d ** 5 / 120) / Math.cos(p1);
  return [round6(lon / DEG), round6(lat / DEG)];
}

function looksProjected(ps) {
  return ps.length > 0 && ps.every(p => Math.abs(p[0]) >= 100000 && Math.abs(p[0]) <= 900000 && Math.abs(p[1]) >= 0 && Math.abs(p[1]) <= 10000000);
}
function looksMissingDecimal(ps) {
  return ps.length > 0 && ps.every(p => Number.isInteger(p[0]) && Number.isInteger(p[1]) && (Math.abs(p[0]) >= 1000 || Math.abs(p[1]) >= 1000));
}

/* ------------------------------------------------------------------ */
/* Coordinates typed by people                                        */
/* ------------------------------------------------------------------ */

/** Reads 6.8201, "6.8201 N", "6°49'12.3\"N", "6 49 12.3 S", "-5,2741" (decimal comma), "O" for ouest. */
export function parseCoordinate(input) {
  if (isNum(input)) return input;
  let s = String(input || '').trim().toUpperCase().replace(/[′’']/g, "'").replace(/[″”"]/g, '"');
  if (!s) return NaN;
  let sign = 1;
  if (/[SWO]\s*$/.test(s) || /^[SWO]\s/.test(s) || /^[SWO]\d/.test(s)) sign = -1;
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

const NAME_KEYS = ['ProductionPlace', 'productionplace', 'production_place', 'name', 'Name', 'NAME', 'plot', 'plot_name', 'PlotName', 'plot_id', 'farm', 'farm_name', 'parcelle', 'nom'];
const PRODUCER_KEYS = ['ProducerName', 'producername', 'producer', 'producer_name', 'Producer', 'farmer', 'farmer_name', 'Farmer', 'owner', 'grower', 'producteur', 'planteur'];
const COUNTRY_KEYS = ['ProducerCountry', 'producercountry', 'country', 'Country', 'country_code', 'iso2', 'pays'];
const AREA_KEYS = ['Area', 'area', 'area_ha', 'Area_ha', 'hectares', 'ha', 'surface', 'superficie'];
const COMMODITY_KEYS = ['commodity', 'Commodity', 'crop', 'Crop', 'product', 'culture', 'produit'];
const ID_KEYS = ['plot_id', 'plotId', 'PlotId', 'id', 'ID', 'code', 'farm_id', 'external_id'];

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
  const producer = pick(props, PRODUCER_KEYS), country = pick(props, COUNTRY_KEYS), ext = pick(props, ID_KEYS);
  return {
    name: name != null ? String(name) : (source ? source + ' ' : 'Plot ') + (index + 1),
    producer: { name: producer != null ? String(producer) : '', country: country != null ? String(country).trim() : '' },
    commodity: commodity ? String(commodity).toLowerCase().trim() : '',
    declaredArea: area,
    externalId: ext != null ? String(ext) : undefined,
    geometry,
    sourceProperties: props
  };
}

const MAX_DEPTH = 8;
function depthOk(v, d = 0) {
  if (d > MAX_DEPTH) return false;
  if (Array.isArray(v)) return v.every(x => depthOk(x, d + 1));
  return true;
}

export function parseGeoJSON(input) {
  const obj = typeof input === 'string' ? JSON.parse(input) : input;
  const plots = [];
  const problems = [];
  const push = (geom, props) => {
    if (!geom) { problems.push({ code: 'no-geometry-feature' }); return; }
    if (geom.coordinates && !depthOk(geom.coordinates)) { problems.push({ code: 'too-deep' }); return; }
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
  else if ((obj.type && obj.coordinates !== undefined) || obj.type === 'GeometryCollection') push(obj, {});
  else throw new Error('This file is not GeoJSON: no "type" was found.');
  if (obj.crs && obj.crs.properties && obj.crs.properties.name && !/4326|CRS84/i.test(obj.crs.properties.name)) {
    problems.push({ code: 'crs', value: String(obj.crs.properties.name) });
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

export function parseKML(text) {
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
    if (!geometry || !geometry.coordinates) { problems.push({ code: 'skipped-row', row: i + 1 }); return; }
    plots.push(makePlot(geometry, props, 'Plot', plots.length, true));
  });
  if (!placemarks.length) throw new Error('No placemarks were found in this KML file.');
  return { plots, problems };
}

export function parseGPX(text) {
  const plots = [], problems = [];
  const pts = (block, tag) => (block.match(new RegExp('<' + tag + '\\b[^>]*>', 'gi')) || []).map(t => {
    const lat = Number((t.match(/lat="([^"]+)"/i) || [])[1]);
    const lon = Number((t.match(/lon="([^"]+)"/i) || [])[1]);
    return [lon, lat];
  }).filter(p => p.every(Number.isFinite));
  (text.match(/<trk\b[\s\S]*?<\/trk>/gi) || []).forEach(trk => {
    const name = xmlText((trk.match(/<name>([\s\S]*?)<\/name>/i) || [])[1]);
    const c = pts(trk, 'trkpt');
    if (c.length) plots.push(makePlot({ type: 'LineString', coordinates: c }, { name: name || undefined }, 'Track', plots.length));
  });
  (text.match(/<rte\b[\s\S]*?<\/rte>/gi) || []).forEach(rte => {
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
export function parseCSVRows(text) {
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

/** ODK and KoboToolbox geoshape: "lat lon alt acc;lat lon alt acc;..." */
export function parseODKShape(s) {
  const parts = String(s).split(';').map(x => x.trim()).filter(Boolean);
  const coords = parts.map(p => p.split(/\s+/).map(Number)).filter(a => a.length >= 2 && Number.isFinite(a[0]) && Number.isFinite(a[1])).map(a => [a[1], a[0]]);
  const acc = parts.map(p => Number(p.split(/\s+/)[3])).filter(Number.isFinite);
  return { coords, acc };
}

export function parseWKT(s) {
  const t = String(s).trim().replace(/^SRID=\d+;/i, '');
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

export function parseCSV(text) {
  const rows = parseCSVRows(text.replace(/^﻿/, ''));
  if (rows.length < 2) throw new Error('This CSV file has no data rows.');
  const head = rows[0].map(h => h.trim());
  const lower = head.map(h => h.toLowerCase().replace(/^.*[/:]/, ''));
  const find = (cands) => lower.findIndex(h => cands.includes(h));
  const iLat = find(['lat', 'latitude', 'y', 'gps_lat', 'gps_latitude', '_gps_latitude', '_location_latitude']);
  const iLon = find(['lon', 'lng', 'long', 'longitude', 'x', 'gps_lon', 'gps_lng', 'gps_longitude', '_gps_longitude', '_location_longitude']);
  const iWkt = find(['wkt', 'geometry_wkt', 'the_geom', 'geom']);
  const iGeojson = find(['geojson', 'geometry']);
  let iShape = lower.findIndex(h => /geoshape|geotrace|boundary|polygon|shape|limite/.test(h));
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
      try { const g = JSON.parse(row[iGeojson]); geometry = g.type === 'Feature' ? g.geometry : g; } catch { /* reported below */ }
    } else if (iLat >= 0 && iLon >= 0) {
      const lat = parseCoordinate(row[iLat]), lon = parseCoordinate(row[iLon]);
      if (Number.isFinite(lat) && Number.isFinite(lon)) geometry = { type: 'Point', coordinates: [lon, lat] };
    }
    if (!geometry) { problems.push({ code: 'skipped-row', row: r + 1 }); continue; }
    if (props.Area === undefined && props.area !== undefined) props.Area = props.area;
    const p = makePlot(geometry, props, 'Row', r - 1, true);
    if (/^Row \d+$/.test(p.name)) p.name = 'Row ' + (r + 1);
    if (evidence) p.evidence = evidence;
    plots.push(p);
  }
  if (!plots.length) throw new Error('No locations were found. Expected latitude and longitude columns, an ODK geoshape column, a WKT column or a GeoJSON column.');
  return { plots, problems };
}

/** Reads GeoJSON, KML, GPX, WKT or CSV, chosen from the file name and the content. */
export function parseAny(text, filename) {
  const name = String(filename || '').toLowerCase();
  const t = String(text || '').replace(/^﻿/, '').trim();
  if (!t) throw new Error('The file is empty.');
  if (t.length > 120 * 1024 * 1024) throw new Error('The file is larger than 120 MB. Split it first.');
  if (/\.(geo)?json$/.test(name) || /^[{[]/.test(t)) return { format: 'GeoJSON', ...parseGeoJSON(t) };
  if (/\.kml$/.test(name) || /<kml[\s>]/i.test(t)) return { format: 'KML', ...parseKML(t) };
  if (/\.gpx$/.test(name) || /<gpx[\s>]/i.test(t)) return { format: 'GPX', ...parseGPX(t) };
  if (/^%PDF/.test(t)) throw new Error('This is a PDF. The EU system and Plot Passport need GeoJSON, KML, GPX or CSV.');
  if (/^PK/.test(t)) throw new Error('This is a ZIP file (perhaps a shapefile). Export it as GeoJSON, KML or CSV first.');
  if (/^(SRID=\d+;)?(MULTI)?(POLYGON|POINT)\s*\(/i.test(t)) {
    const plots = t.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map((l, i) => { const g = parseWKT(l); return g ? makePlot(g, {}, 'Plot', i) : null; }).filter(Boolean);
    return { format: 'WKT', plots, problems: [] };
  }
  return { format: 'CSV', ...parseCSV(t) };
}

/* ------------------------------------------------------------------ */
/* Checks                                                             */
/* ------------------------------------------------------------------ */

/** An issue: stable code, level, parameters, English text and optional fix. */
export function issue(level, code, params, extra) {
  const it = { level, code, params: params || {}, ...(extra || {}) };
  it.message = describe(it, 'en');
  return it;
}

function inBox(code, p) {
  const b = BOXES[code];
  if (!b) return null;
  const m = 0.5;
  return p[0] >= b[0] - m && p[0] <= b[2] + m && p[1] >= b[1] - m && p[1] <= b[3] + m;
}

/** Where a point is compared with a country: { inside, km } using real borders when loaded, else boxes. */
function countryHit(code, p) {
  if (hasBorder(code)) {
    const km = borderDistanceKm(code, p);
    if (km === null) return null;
    return { inside: km <= 2, km: Math.round(km) };
  }
  const box = inBox(code, p);
  return box === null ? null : { inside: box, km: 0 };
}

function checkRing(ring, part, out) {
  const P = part ? { part } : {};
  if (!Array.isArray(ring) || ring.some(p => !Array.isArray(p) || p.length < 2 || !isNum(p[0]) || !isNum(p[1]))) {
    out.push(issue('error', 'bad-position', P));
    return false;
  }
  if (ring.length && !samePos(ring[0], ring[ring.length - 1])) out.push(issue('error', 'open-ring', P, { fix: 'close' }));
  const rounded = dedupeRing(roundRing(ring));
  if (openRing(rounded).length < openRing(ring).length) out.push(issue('error', 'duplicate-points', P, { fix: 'dedupe' }));
  if (openRing(rounded).length < 3) { out.push(issue('error', 'too-few-points', P)); return false; }
  if (isCollinear(rounded)) { out.push(issue('error', 'degenerate', P)); return false; }
  const spikes = findSpikes(rounded);
  if (spikes.length) out.push(issue('warning', 'gps-spike', { ...P, n: spikes.length }, { fix: 'despike', vertices: spikes }));
  const cuts = selfIntersections(rounded);
  if (cuts.length) {
    const reordered = reorderCorners(rounded);
    const reorder = !selfIntersections(reordered).length && openRing(rounded).length <= 12;
    out.push(issue('error', 'self-intersection', { ...P, n: cuts.length, reorder }, { fix: reorder ? 'reorder-corners' : undefined, at: cuts.map(c => c.at) }));
  }
  return true;
}

/** Checks one geometry against the EUDR Information System rules and common field errors. */
export function checkGeometry(geometry, ctx = {}) {
  const out = [];
  if (!geometry || typeof geometry !== 'object' || !geometry.type) {
    out.push(issue('error', 'no-geometry'));
    return out;
  }
  const type = geometry.type;
  if (type === 'LineString' || type === 'MultiLineString') {
    out.push(issue('error', 'line-geometry', {}, { fix: type === 'LineString' ? 'line-to-polygon' : undefined }));
    return out;
  }
  if (!EUDR.allowedTypes.includes(type)) { out.push(issue('error', 'geometry-type', { type: String(type).slice(0, 40) })); return out; }
  const ps = allPositions(geometry);
  if (!ps.length) { out.push(issue('error', 'empty')); return out; }
  if (ps.some(p => !Array.isArray(p) || !isNum(p[0]) || !isNum(p[1]))) { out.push(issue('error', 'bad-position')); return out; }
  if (ps.some(p => Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90)) {
    const sample = ps[0][0] + ', ' + ps[0][1];
    if (looksProjected(ps)) { out.push(issue('error', 'projected-coordinates', { sample }, { fix: 'from-utm' })); return out; }
    if (looksMissingDecimal(ps)) { out.push(issue('error', 'missing-decimal', { sample })); return out; }
    const swappable = ps.every(p => Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
    out.push(issue('error', 'out-of-range', { swappable }, { fix: swappable ? 'swap' : undefined }));
    return out;
  }
  const b = bbox(geometry);
  if (b && (b[2] - b[0] > 180 || Math.abs(b[1]) > 89.9 || Math.abs(b[3]) > 89.9)) { out.push(issue('error', 'antimeridian')); return out; }
  if (ps.some(p => decimalsOf(p[0]) > EUDR.decimals || decimalsOf(p[1]) > EUDR.decimals)) out.push(issue('info', 'precision', {}, { fix: 'round' }));
  if (ps.some(p => Math.abs(p[0]) < 1e-9 && Math.abs(p[1]) < 1e-9)) out.push(issue('error', 'null-island'));
  if (type === 'Polygon' || type === 'MultiPolygon') {
    const polys = type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    if (type === 'MultiPolygon' && polys.length < 2) out.push(issue('info', 'single-multipolygon', {}, { fix: 'single-polygon' }));
    polys.forEach((poly, k) => {
      const part = polys.length > 1 ? k + 1 : 0;
      if (!Array.isArray(poly) || !poly.length) { out.push(issue('error', 'empty', part ? { part } : {})); return; }
      if (poly.length > 1) {
        const level = ctx.splitHolesOnExport ? 'info' : 'error';
        out.push(issue(level, 'holes', { ...(part ? { part } : {}), n: poly.length - 1 }, { fix: 'split-holes' }));
      }
      checkRing(poly[0], part, out);
    });
    if (ps.length > 1000) out.push(issue('info', 'dense', { n: ps.length }, { fix: 'simplify' }));
    const ring0 = polys[0] && polys[0][0];
    if (ring0 && ring0.length >= 4 && signedArea(ring0) < 0) out.push(issue('info', 'orientation', {}, { fix: 'rewind' }));
    if (type === 'MultiPolygon' && polys.length > 1) {
      const cs = polys.map(p => centroid({ type: 'Polygon', coordinates: p })).filter(Boolean);
      let far = 0;
      for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) far = Math.max(far, distance(cs[i], cs[j]));
      if (far > 5000) out.push(issue('warning', 'far-parts', { km: Math.round(far / 100) / 10 }));
    }
  }
  if (type === 'MultiPoint' && geometry.coordinates.length < 2) out.push(issue('info', 'single-multipoint', {}, { fix: 'single-point' }));
  const ha = areaHa(geometry);
  if ((type === 'Polygon' || type === 'MultiPolygon') && out.every(i => i.level !== 'error' || ['holes', 'open-ring', 'duplicate-points'].includes(i.code))) {
    if (ha > 0 && ha < 0.01) out.push(issue('warning', 'tiny', { ha }));
    if (ha > 5000) out.push(issue('warning', 'huge', { ha }));
  }
  const country = (ctx.country || '').toUpperCase();
  const c = centroid(geometry);
  if (country && NAMES[country] && c) {
    const hit = countryHit(country, c);
    if (hit && !hit.inside) {
      let hint;
      const tryHint = (q, h) => { if (!hint) { const x = countryHit(country, q); if (x && x.inside) hint = h; } };
      tryHint([c[1], c[0]], 'swap');
      tryHint([-c[0], c[1]], 'flip-lon');
      tryHint([c[0], -c[1]], 'flip-lat');
      out.push(issue('warning', 'outside-country', { country, countryName: NAMES[country] || country, hint, km: hint ? 0 : hit.km }, { fix: hint }));
    }
  }
  return out;
}

/** Checks a plot: its geometry plus the details the EU system reads. */
export function checkPlot(plot, opts = {}) {
  const out = checkGeometry(plot.geometry, { country: plot.producer && plot.producer.country, splitHolesOnExport: opts.splitHolesOnExport });
  const country = plot.producer && plot.producer.country ? String(plot.producer.country).trim() : '';
  if (!country) out.push(issue(opts.multiProducer ? 'error' : 'warning', 'no-country', { multi: !!opts.multiProducer }));
  else if (!NAMES[country.toUpperCase()] || country.length !== 2) out.push(issue('error', 'bad-country', { value: country.slice(0, 20) }, { fix: NAMES[country.toUpperCase()] ? 'country-case' : undefined }));
  else if (country !== country.toUpperCase()) out.push(issue('info', 'country-case', {}, { fix: 'country-case' }));
  if (!plot.name) out.push(issue('warning', 'no-name'));
  const g = plot.geometry;
  const commodity = (plot.commodity || '').toLowerCase();
  if (plot.method === 'simulated') out.push(issue('error', 'simulated-capture'));
  if (g && (g.type === 'Point' || g.type === 'MultiPoint')) {
    const declared = plot.declaredArea;
    if (declared !== undefined && declared !== null && declared !== '') {
      const n = typeof declared === 'number' ? declared : Number(String(declared).replace(',', '.'));
      if (typeof declared !== 'number') out.push(issue('error', 'area-type', { value: String(declared).slice(0, 30) }, { fix: Number.isFinite(n) ? 'area-number' : undefined }));
      if (Number.isFinite(n) && n > EUDR.pointAreaThresholdHa && commodity !== 'cattle') out.push(issue('error', 'point-over-4ha', { ha: n }));
      if (Number.isFinite(n) && n < EUDR.minAreaHa) out.push(issue('error', 'area-too-small'));
    } else out.push(issue('info', 'point-no-area'));
  }
  if (g && (g.type === 'Polygon' || g.type === 'MultiPolygon') && opts.preferPoints) {
    const ha = areaHa(g);
    if (ha > 0 && ha <= EUDR.pointAreaThresholdHa) out.push(issue('info', 'could-be-point'));
  }
  if (commodity && !COMMODITIES.includes(commodity)) out.push(issue('info', 'commodity', { value: String(plot.commodity).slice(0, 40) }));
  if (plot.sourceProperties) {
    const wrongCase = Object.keys(plot.sourceProperties).filter(k => EUDR.properties.some(p => p.toLowerCase() === k.toLowerCase() && p !== k));
    if (wrongCase.length) out.push(issue('info', 'property-case', { keys: wrongCase.join(', ') }));
  }
  if (plot.evidence && Array.isArray(plot.evidence.accuracies) && plot.evidence.accuracies.length) {
    const worst = Math.max(...plot.evidence.accuracies);
    if (worst > 15) out.push(issue('warning', 'low-accuracy', { m: Math.round(worst) }));
  }
  return out;
}

/**
 * Checks across plots: shared points, exact overlaps and duplicates.
 * Candidate pairs come from a sweep over bounding boxes, so large registers stay fast.
 */
export function checkBatch(plots, opts = {}) {
  const out = [];
  const keyOf = (p) => p.geometry && p.geometry.type === 'Point' && Array.isArray(p.geometry.coordinates) ? round6(p.geometry.coordinates[0]) + ',' + round6(p.geometry.coordinates[1]) : null;
  const groups = new Map();
  plots.forEach((p, i) => { const k = keyOf(p); if (k) { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); } });
  for (const list of groups.values()) if (list.length > 1) out.push(issue('warning', 'shared-point', { n: list.length }, { plots: list }));
  const polys = [];
  plots.forEach((p, i) => {
    const g = p.geometry;
    if (!g || (g.type !== 'Polygon' && g.type !== 'MultiPolygon')) return;
    if (checkGeometry(g).some(x => ['out-of-range', 'bad-position', 'empty', 'too-few-points', 'degenerate', 'projected-coordinates', 'missing-decimal', 'antimeridian'].includes(x.code))) return;
    const b = bbox(g);
    if (b) polys.push({ i, g, b, m2: areaHa(g) * 10000 });
  });
  const pairs = candidatePairs(polys.map(x => x.b));
  const limit = opts.maxPairs || 200000;
  let n = 0;
  for (const [a, b] of pairs) {
    if (++n > limit) break;
    const A = polys[a], B = polys[b];
    const ov = overlapAreaExact(A.g, B.g);
    if (!(ov > 0)) continue;
    const small = Math.min(A.m2, B.m2), big = Math.max(A.m2, B.m2);
    const nameA = plots[A.i].name || '#' + (A.i + 1), nameB = plots[B.i].name || '#' + (B.i + 1);
    if (ov / small > 0.9 && (big - small) / big < 0.2) out.push(issue('warning', 'duplicate-plot', { a: nameA, b: nameB }, { plots: [A.i, B.i], overlapM2: Math.round(ov) }));
    else if (ov > Math.max(20, 0.02 * small)) out.push(issue('warning', 'overlap', { a: nameA, b: nameB, m2: Math.round(ov) }, { plots: [A.i, B.i], overlapM2: Math.round(ov) }));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Repairs                                                            */
/* ------------------------------------------------------------------ */

/** Fixes that never change where the boundary is (beyond 6-decimal rounding). */
export const SAFE_FIXES = ['close', 'round', 'dedupe', 'rewind', 'single-polygon', 'single-point', 'area-number', 'country-case'];

/** Fixes a person must look at before they are applied (they move or reshape the boundary). */
export const REVIEWED_FIXES = ['swap', 'flip-lon', 'flip-lat', 'from-utm', 'line-to-polygon', 'drop-holes', 'split-holes', 'despike', 'simplify', 'reorder-corners'];

/**
 * Applies fixes to a plot and returns { plot, changes }.
 * fixes: list of fix names; 'safe' expands to SAFE_FIXES. opts: { tolerance, utm: { zone, south } }.
 * Each change is { fix, params }; describeChange() turns it into a sentence.
 */
export function repairPlot(plot, fixes = ['safe'], opts = {}) {
  let list = [];
  fixes.forEach(f => { if (f === 'safe') list = list.concat(SAFE_FIXES); else list.push(f); });
  const want = new Set(list);
  const p = clone(plot);
  const changes = [];
  const add = (fix, params) => changes.push({ fix, params: params || {} });
  let g = p.geometry;
  const onRings = (fn) => {
    if (g.type === 'Polygon') g.coordinates = g.coordinates.map(fn);
    else if (g.type === 'MultiPolygon') g.coordinates = g.coordinates.map(poly => poly.map(fn));
  };
  if (g && g.coordinates) {
    if (want.has('from-utm') && opts.utm && opts.utm.zone) { g = mapPositions(g, q => utmToLonLat(q[0], q[1], opts.utm.zone, !!opts.utm.south)); add('from-utm', { zone: opts.utm.zone }); }
    if (want.has('swap')) { g = mapPositions(g, q => [q[1], q[0]]); add('swap'); }
    if (want.has('flip-lon')) { g = mapPositions(g, q => [-q[0], q[1]]); add('flip-lon'); }
    if (want.has('flip-lat')) { g = mapPositions(g, q => [q[0], -q[1]]); add('flip-lat'); }
    if (want.has('line-to-polygon') && g.type === 'LineString') { g = { type: 'Polygon', coordinates: [closeRing(g.coordinates.map(q => [q[0], q[1]]))] }; add('line-to-polygon'); }
    if (want.has('split-holes') && (g.type === 'Polygon' || g.type === 'MultiPolygon')) {
      const split = splitAroundHoles(g);
      if (split) { g = split; add('split-holes', { n: g.type === 'MultiPolygon' ? g.coordinates.length : 1 }); }
    }
    if (want.has('drop-holes')) {
      let n = 0;
      if (g.type === 'Polygon' && g.coordinates.length > 1) { n += g.coordinates.length - 1; g.coordinates = [g.coordinates[0]]; }
      if (g.type === 'MultiPolygon') g.coordinates = g.coordinates.map(poly => { if (poly.length > 1) n += poly.length - 1; return [poly[0]]; });
      if (n) add('drop-holes', { n });
    }
    if (want.has('single-polygon') && g.type === 'MultiPolygon' && g.coordinates.length === 1) { g = { type: 'Polygon', coordinates: g.coordinates[0] }; add('single-polygon'); }
    if (want.has('single-point') && g.type === 'MultiPoint' && g.coordinates.length === 1) { g = { type: 'Point', coordinates: g.coordinates[0] }; add('single-point'); }
    if (want.has('round')) {
      const before = JSON.stringify(g);
      g = mapPositions(g, q => [round6(q[0]), round6(q[1])]);
      if (JSON.stringify(g) !== before) add('round');
    }
    if (want.has('close')) {
      let n = 0;
      onRings(r => { if (r.length && !samePos(r[0], r[r.length - 1])) { n++; return closeRing(r); } return r; });
      if (n) add('close', { n });
    }
    if (want.has('dedupe')) {
      let n = 0;
      onRings(r => { const d = dedupeRing(roundRing(r)); n += r.length - d.length; return d; });
      if (n > 0) add('dedupe', { n });
    }
    if (want.has('reorder-corners')) {
      let n = 0;
      onRings(r => { if (selfIntersections(r).length) { const o = reorderCorners(r); if (!selfIntersections(o).length) { n++; return o; } } return r; });
      if (n) add('reorder-corners', { n });
    }
    if (want.has('despike')) {
      let n = 0;
      onRings(r => { const s = findSpikes(r); n += s.length; return s.length ? removeVertices(r, s) : r; });
      if (n) add('despike', { n });
    }
    if (want.has('simplify')) {
      let before = 0, after = 0;
      const tol = opts.tolerance || 1;
      onRings(r => { before += r.length; const s = simplifyRing(r, tol); after += s.length; return s; });
      if (after < before) add('simplify', { before, after, tol });
    }
    if (want.has('rewind') && (g.type === 'Polygon' || g.type === 'MultiPolygon')) {
      const before = JSON.stringify(g);
      g = rewind(g);
      if (JSON.stringify(g) !== before) add('rewind');
    }
    p.geometry = g;
  }
  if (want.has('area-number') && p.declaredArea !== undefined && p.declaredArea !== null && typeof p.declaredArea !== 'number') {
    const n = Number(String(p.declaredArea).replace(',', '.'));
    if (Number.isFinite(n)) { p.declaredArea = n; add('area-number', { n }); }
  }
  if (want.has('country-case') && p.producer && p.producer.country && p.producer.country !== p.producer.country.toUpperCase()) {
    p.producer.country = p.producer.country.toUpperCase(); add('country-case');
  }
  return { plot: p, changes };
}

export { fmtArea };
