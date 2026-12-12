/* Real country borders for the outside-country check.
 * The data (simplified Natural Earth 1:50m borders, public domain) is loaded on
 * demand with setBorders(), so the field app stays small until it needs them.
 * Without borders the engine falls back to rough bounding boxes. */

const DEG = Math.PI / 180;
const R = 6371.0088; // km

let BORDERS = null; // { CC: [[ [ [lon, lat], ... ] ]] }  MultiPolygon coordinates per country

/** Installs border data: { format: 'plot-passport-borders', countries: { CC: MultiPolygon coords } }. */
export function setBorders(data) {
  if (!data || typeof data !== 'object' || !data.countries) throw new Error('Not a borders file.');
  BORDERS = data.countries;
}

export function hasBorder(code) {
  return !!(BORDERS && BORDERS[code]);
}

export function bordersLoaded() { return !!BORDERS; }

function pointInRing(pt, r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if (((a[1] > pt[1]) !== (b[1] > pt[1])) && (pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0])) inside = !inside;
  }
  return inside;
}

/** Distance in km from a point to a segment, in a local projection around the point. */
function segKm(p, a, b) {
  const kx = Math.cos(p[1] * DEG) * DEG * R, ky = DEG * R;
  const ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * ky, bx = (b[0] - p[0]) * kx, by = (b[1] - p[1]) * ky;
  const dx = bx - ax, dy = by - ay;
  const L = dx * dx + dy * dy;
  let t = L ? -(ax * dx + ay * dy) / L : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/**
 * 0 when the point is inside the country, else its distance to the border in km.
 * null when no border is loaded for that country.
 */
export function borderDistanceKm(code, pt) {
  const polys = BORDERS && BORDERS[code];
  if (!polys) return null;
  for (const rings of polys) {
    if (pointInRing(pt, rings[0]) && !rings.slice(1).some(h => pointInRing(pt, h))) return 0;
  }
  let best = Infinity;
  for (const rings of polys) for (const r of rings) {
    for (let i = 1; i < r.length; i++) {
      // Skip far segments quickly (1 degree is about 111 km).
      const a = r[i - 1], b = r[i];
      if (Math.min(Math.abs(a[1] - pt[1]), Math.abs(b[1] - pt[1])) * 111 > best && Math.sign(a[1] - pt[1]) === Math.sign(b[1] - pt[1])) continue;
      const d = segKm(pt, a, b);
      if (d < best) best = d;
    }
  }
  return best;
}
