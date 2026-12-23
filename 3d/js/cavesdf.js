// The shape of a cave crag as a signed distance function (SDF): negative inside rock,
// positive in open air. The same function builds the mesh and stops the player, the
// camera and arrows, so what you see is exactly what you bump into.
import { smooth, fbm3, noise3 } from './util.js';
import { CAVES, toLocal, toWorld } from './world.js';

const ellipsoid = (x, y, z, a, b, c) => {
  const k0 = Math.hypot(x / a, y / b, z / c), k1 = Math.hypot(x / (a * a), y / (b * b), z / (c * c));
  return k1 < 1e-6 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1;
};
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };

// The hollow: a round chamber and an arched tunnel out to the mouth.
export function hollow(x, y, z, v) {
  const room = ellipsoid(x, y - 1.6, z + 2, 7.4, 6, 6.8);
  const tz = Math.max(z - 17, -z, 0), tunnel = Math.hypot(x, Math.max(y - 2.3, 0) + Math.min(y - 1.2, 0) * 0.2, tz) - (2.75 + smooth(7, 13, z) * 0.5);
  return smin(room, tunnel, 1.6) + noise3(x * 0.55 + v * 9, y * 0.55, z * 0.55) * 0.28;
}
export function cragSDF(x, y, z, v) {
  const dx = x * 0.09 + v * 31;
  let d = ellipsoid(x, y - 1.5, z + 1, 12.2, 10.6 + v * 1.1, 11.6);
  d = smin(d, ellipsoid(x - (v === 1 ? -7 : 7), y - 1, z + 3, 6.6, 7.4, 7.4), 2.5);      // a shoulder of rock
  d = smin(d, ellipsoid(x + (v === 2 ? 5 : -4), y - 9, z + 3, 4.4, 5.6, 4.6), 3);         // and a peak
  if (d > 4) return d - 2;
  const n = fbm3(dx, y * 0.09, z * 0.09, 2) * 3.4;                                       // big lumps
  const crease = Math.abs(noise3(x * 0.21 + v * 7, y * 0.13, z * 0.21));                 // sharp creases
  const ledge = Math.abs(((y * 0.42 + noise3(x * 0.1, 3, z * 0.1) * 0.7) % 1 + 1) % 1 - 0.5);   // layered ledges
  d += n + (0.32 - crease) * 1.7 + (ledge - 0.25) * 1.15 + noise3(x * 0.9, y * 0.9, z * 0.9) * 0.16;
  const h = -hollow(x, y, z, v), k = 0.7, m = Math.max(k - Math.abs(d - h), 0) / k;
  return Math.max(d, h) + m * m * k / 4;
}

// ---------- MESHING ----------
// Naive surface nets: put one vertex in every grid cell the surface crosses, then join them up.
export function surfaceNets(shape, x0, y0, z0, nx, ny, nz, s) {
  const f = new Float32Array(nx * ny * nz), id = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
    f[id(i, j, k)] = shape(x0 + i * s, y0 + j * s, z0 + k * s);
  const vert = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let n = 0, px = 0, py = 0, pz = 0;
    const edge = (a, b, c, d, e, g) => {
      const p = f[id(i + a, j + b, k + c)], q = f[id(i + d, j + e, k + g)];
      if ((p < 0) === (q < 0)) return;
      const t = p / (p - q); n++;
      px += a + (d - a) * t; py += b + (e - b) * t; pz += c + (g - c) * t;
    };
    edge(0,0,0,1,0,0); edge(0,1,0,1,1,0); edge(0,0,1,1,0,1); edge(0,1,1,1,1,1);
    edge(0,0,0,0,1,0); edge(1,0,0,1,1,0); edge(0,0,1,0,1,1); edge(1,0,1,1,1,1);
    edge(0,0,0,0,0,1); edge(1,0,0,1,0,1); edge(0,1,0,0,1,1); edge(1,1,0,1,1,1);
    if (!n) continue;
    vert[id(i, j, k)] = pos.length / 3;
    pos.push(x0 + (i + px / n) * s, y0 + (j + py / n) * s, z0 + (k + pz / n) * s);
  }
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = f[id(i, j, k)] < 0;
    if (a !== f[id(i + 1, j, k)] < 0) quad(vert[id(i, j - 1, k - 1)], vert[id(i, j, k - 1)], vert[id(i, j, k)], vert[id(i, j - 1, k)], !a);
    if (a !== f[id(i, j + 1, k)] < 0) quad(vert[id(i - 1, j, k - 1)], vert[id(i - 1, j, k)], vert[id(i, j, k)], vert[id(i, j, k - 1)], !a);
    if (a !== f[id(i, j, k + 1)] < 0) quad(vert[id(i - 1, j - 1, k)], vert[id(i, j - 1, k)], vert[id(i, j, k)], vert[id(i - 1, j, k)], !a);
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}
export function buildCrag(v, s = 0.46) {      // s: grid spacing in metres; phones use a coarser one
  const { pos, idx } = surfaceNets((x, y, z) => cragSDF(x, y, z, v), -16.5, -1.4, -15.5, Math.ceil(33.1 / s) + 1, Math.ceil(17 / s) + 1, Math.ceil(31.7 / s) + 1, s);
  // How far inside the hollow each point is, so the shader can darken it: 0 outside, 1 deep inside.
  const deep = new Float32Array(pos.length / 3);
  for (let n = 0; n < deep.length; n++) {
    const [x, y, z] = [pos[n * 3], pos[n * 3 + 1], pos[n * 3 + 2]];
    deep[n] = smooth(0.5, 0.05, hollow(x, y, z, v)) * smooth(12.5, 5, z);
  }
  return { pos, idx, deep };
}

// ---------- WORLD QUERIES ----------
export function nearestCave(x, z) {
  let best = null, bd = 1e9;
  for (const c of CAVES) { const d = (c.x - x) ** 2 + (c.z - z) ** 2; if (d < bd) { bd = d; best = c; } }
  return { cave: best, dist: Math.sqrt(bd) };
}
export function cragAt(x, y, z) {
  const { cave: c, dist } = nearestCave(x, z);
  if (dist > 24) return dist - 20;
  const [lx, lz] = toLocal(c, x, z);
  return cragSDF(lx, y - c.y, lz, c.variant);
}
export function cragNormal(x, y, z, e = 0.12) {
  const a = cragAt(x + e, y, z) - cragAt(x - e, y, z), b = cragAt(x, y + e, z) - cragAt(x, y - e, z), c = cragAt(x, y, z + e) - cragAt(x, y, z - e);
  const l = Math.hypot(a, b, c) || 1; return [a / l, b / l, c / l];
}
// Which cave is this point inside? depth is how far past the mouth counts as inside.
export function caveInside(x, y, z, depth = 9.5) {
  const { cave: c, dist } = nearestCave(x, z);
  if (dist > 16) return -1;
  const [lx, lz] = toLocal(c, x, z);
  return lz < depth && hollow(lx, y - c.y, lz, c.variant) < 0.1 && y - c.y < 8 ? c.i : -1;
}
export const mouthPoint = (c, z = 10, y = 2.2) => { const [x, w] = toWorld(c, 0, z); return [x, c.y + y, w]; };
