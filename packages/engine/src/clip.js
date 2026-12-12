/* Exact polygon operations for the cross-plot checks, built on polygon-clipping.
 * Overlaps are measured in a local metric projection; a grid-sampling estimate
 * is kept as a fallback for shapes the clipper refuses. */

import polygonClipping from 'polygon-clipping';

const DEG = Math.PI / 180;
const R = 6371008.8;
const round6 = (x) => Math.round(x * 1e6) / 1e6;

function polysOf(g) {
  if (!g) return [];
  if (g.type === 'Polygon') return [g.coordinates];
  if (g.type === 'MultiPolygon') return g.coordinates;
  return [];
}

function project(polys, lon0, lat0) {
  const kx = DEG * R * Math.cos(lat0 * DEG), ky = DEG * R;
  return polys.map(rings => rings.map(r => r.map(p => [(p[0] - lon0) * kx, (p[1] - lat0) * ky])));
}

function planarRingArea(r) {
  let s = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const a = r[i], b = r[(i + 1) % n];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) / 2;
}

/** Area of a MultiPolygon coordinate array in the plane (outer minus holes). */
export function planarArea(multi) {
  let total = 0;
  for (const rings of multi) {
    if (!rings.length) continue;
    total += planarRingArea(rings[0]);
    for (let i = 1; i < rings.length; i++) total -= planarRingArea(rings[i]);
  }
  return Math.max(0, total);
}

function bboxOf(polys) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const rings of polys) for (const r of rings) for (const p of r) {
    if (p[0] < b[0]) b[0] = p[0]; if (p[1] < b[1]) b[1] = p[1];
    if (p[0] > b[2]) b[2] = p[0]; if (p[1] > b[3]) b[3] = p[1];
  }
  return b;
}

function pointInRing(pt, r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if (((a[1] > pt[1]) !== (b[1] > pt[1])) && (pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0])) inside = !inside;
  }
  return inside;
}

/** Grid-sampling estimate, used only if the exact clipper fails. */
function sampledOverlap(A, B, samples = 90) {
  const ba = bboxOf(A), bb = bboxOf(B);
  const ib = [Math.max(ba[0], bb[0]), Math.max(ba[1], bb[1]), Math.min(ba[2], bb[2]), Math.min(ba[3], bb[3])];
  if (ib[0] >= ib[2] || ib[1] >= ib[3]) return 0;
  const inside = (polys, pt) => polys.some(rings => pointInRing(pt, rings[0]) && !rings.slice(1).some(h => pointInRing(pt, h)));
  const w = (ib[2] - ib[0]) / samples, h = (ib[3] - ib[1]) / samples;
  let hits = 0;
  for (let i = 0; i < samples; i++) for (let j = 0; j < samples; j++) {
    const pt = [ib[0] + (i + 0.5) * w, ib[1] + (j + 0.5) * h];
    if (inside(A, pt) && inside(B, pt)) hits++;
  }
  return hits * w * h;
}

/** Exact overlap between two polygon geometries, in square metres. */
export function overlapAreaExact(g1, g2) {
  const p1 = polysOf(g1), p2 = polysOf(g2);
  if (!p1.length || !p2.length) return 0;
  const b1 = bboxOf(p1), b2 = bboxOf(p2);
  if (b1[0] > b2[2] || b2[0] > b1[2] || b1[1] > b2[3] || b2[1] > b1[3]) return 0;
  const lon0 = (Math.max(b1[0], b2[0]) + Math.min(b1[2], b2[2])) / 2;
  const lat0 = (Math.max(b1[1], b2[1]) + Math.min(b1[3], b2[3])) / 2;
  const A = project(p1, lon0, lat0), B = project(p2, lon0, lat0);
  try {
    return planarArea(polygonClipping.intersection(A, B));
  } catch {
    return sampledOverlap(A, B);
  }
}

/** Grid-sampling overlap in square metres, exposed for property tests that compare both methods. */
export function overlapAreaSampled(g1, g2, samples = 120) {
  const p1 = polysOf(g1), p2 = polysOf(g2);
  if (!p1.length || !p2.length) return 0;
  const b1 = bboxOf(p1), b2 = bboxOf(p2);
  const lon0 = (b1[0] + b2[2]) / 2, lat0 = (b1[1] + b2[3]) / 2;
  return sampledOverlap(project(p1, lon0, lat0), project(p2, lon0, lat0), samples);
}

/**
 * Pairs of boxes [minX, minY, maxX, maxY] that touch, found by a sweep on X.
 * Returns index pairs [i, j] with i < j.
 */
export function candidatePairs(boxes) {
  const order = boxes.map((b, i) => i).sort((a, b) => boxes[a][0] - boxes[b][0]);
  const active = [];
  const pairs = [];
  for (const i of order) {
    const b = boxes[i];
    for (let k = active.length - 1; k >= 0; k--) {
      if (boxes[active[k]][2] < b[0]) active.splice(k, 1);
    }
    for (const j of active) {
      const c = boxes[j];
      if (c[1] <= b[3] && b[1] <= c[3]) pairs.push(i < j ? [i, j] : [j, i]);
    }
    active.push(i);
  }
  return pairs;
}

/**
 * Splits polygons with holes into hole-free parts by cutting north-south through each hole.
 * The excluded land stays excluded. Returns a geometry, or null when it cannot be done safely.
 */
export function splitAroundHoles(geometry) {
  const polys = polysOf(geometry);
  if (!polys.some(p => p.length > 1)) return null;
  const parts = [];
  for (const rings of polys) {
    if (rings.length === 1) { parts.push(rings); continue; }
    const b = bboxOf([rings]);
    const cuts = rings.slice(1).map(h => {
      const xs = h.map(p => p[0]);
      return (Math.min(...xs) + Math.max(...xs)) / 2;
    }).sort((a, c) => a - c);
    const edges = [b[0] - 1e-6].concat(cuts, [b[2] + 1e-6]);
    for (let i = 0; i < edges.length - 1; i++) {
      if (edges[i + 1] - edges[i] < 1e-9) continue;
      const strip = [[[edges[i], b[1] - 1e-6], [edges[i + 1], b[1] - 1e-6], [edges[i + 1], b[3] + 1e-6], [edges[i], b[3] + 1e-6], [edges[i], b[1] - 1e-6]]];
      let res;
      try { res = polygonClipping.intersection([rings], [strip]); } catch { return null; }
      for (const piece of res) parts.push(piece);
    }
  }
  if (parts.some(p => p.length > 1)) return null;
  const clean = parts.map(p => [p[0].map(q => [round6(q[0]), round6(q[1])])])
    .filter(p => {
      const r = p[0];
      const uniq = new Set(r.map(q => q[0] + ',' + q[1]));
      return uniq.size >= 3;
    });
  if (!clean.length) return null;
  return clean.length === 1 ? { type: 'Polygon', coordinates: clean[0] } : { type: 'MultiPolygon', coordinates: clean };
}
