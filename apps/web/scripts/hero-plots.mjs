// Prints the plots drawn on the home page map, as GeoJSON: demo block A where the demo
// puts it, with a cooperative's plots around it that share its corners, like a real register.
// Used by hero-map.py.
import * as E from '../../../packages/engine/src/index.js';

const [lon, lat] = E.SOUBRE;
const features = [];
const add = (ring, role, key) => features.push({ type: 'Feature', properties: { key, role }, geometry: { type: 'Polygon', coordinates: [ring] } });

const A = E.samplePlots().find(p => p.key === 'a').geometry.coordinates[0];
add(A, 'main', 'a');

// Same frame as walked() in the engine samples: metres from the anchor, turned by 8 degrees.
const P = E.projector([lon, lat]);
const t = 8 * Math.PI / 180, w = 150, h = 120;
const rnd = (k) => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const ring = (pts) => {
  const r = pts.map(([u, v]) => P.inv([u * Math.cos(t) - v * Math.sin(t), u * Math.sin(t) + v * Math.cos(t)]).map(E.round6));
  r.push(r[0]);
  return r;
};
// Block A's own corners, as walked.
const a0 = [0, 0], aS = [w * 0.45, -6], a1 = [w, 0], aE = [w + 5, h * 0.5], a2 = [w, h], aN = [w * 0.5, h + 7], a3 = [0, h];
// Shared corners around it, jittered so the fields look farmed rather than surveyed.
const U = [6, w, 278, 404], V = [216, h, 0, -110, -228];
const at = (i, j) => {
  if (i === 0 && j === 1) return a3;
  if (i === 1 && j === 1) return a2;
  if (i === 1 && j === 2) return a1;
  if (i === 0 && j === 2) return a0;
  const k = i * 13 + j * 7;
  return [U[i] + (rnd(k) - 0.5) * 40, V[j] + (rnd(k + 5) - 0.5) * 34];
};
add(ring([a3, aN, a2, at(1, 0), at(0, 0)]), 'neighbour', 'north');
add(ring([a1, aE, a2, at(1, 0), at(2, 0), at(2, 1), at(2, 2)]), 'cosigned', 'east');
add(ring([a0, aS, a1, at(2, 2), at(2, 3), at(1, 3), at(0, 3)]), 'neighbour', 'south');
add(ring([at(2, 2), at(3, 2), at(3, 3), at(2, 3)]), 'other', 'e1');
for (const i of [0, 1, 2]) add(ring([at(i, 3), at(i + 1, 3), at(i + 1, 4), at(i, 4)]), 'other', 's' + i);

process.stdout.write(JSON.stringify({ type: 'FeatureCollection', features }));
