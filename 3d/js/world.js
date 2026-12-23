// The lie of the land: where the caves are, how high the ground is, and where the trails run.
// Everything here is plain numbers; land.js turns it into meshes.
import { ADJ } from './rules.js';
import { clamp, lerp, smooth, fbm2, noise2, rng } from './util.js';

export const SIZE = 640, HALF = SIZE / 2, N = 641, WATER = 0, SCALE = 165, EDGE = 232;

// The 2D game's flat dodecahedron map (a Schlegel diagram), stretched so walks are more even.
export const CAVES = ADJ.map((_, i) => {
  const n = i + 1; let a, r;
  if (n <= 5) { a = -90 + 72 * (n - 1); r = 1; }
  else if (n <= 15) { a = -90 + 36 * (n - 8); r = n % 2 ? 0.55 : 0.77; }
  else { a = -90 + 36 * ({ 16: 15, 17: 7, 18: 9, 19: 11, 20: 13 }[n] - 8); r = 0.3; }
  a *= Math.PI / 180;
  return { i, x: r * Math.cos(a) * SCALE, z: r * Math.sin(a) * SCALE, variant: i % 3 };
});
// Each cave mouth faces between its two closest-angled trails, so no trail ends behind it.
for (const c of CAVES) {
  const ang = ADJ[c.i].map(n => Math.atan2(CAVES[n].x - c.x, CAVES[n].z - c.z));
  let best = 9;
  for (let a = 0; a < 3; a++) {
    const d = Math.atan2(Math.sin(ang[(a + 1) % 3] - ang[a]), Math.cos(ang[(a + 1) % 3] - ang[a]));
    if (Math.abs(d) < best) { best = Math.abs(d); c.yaw = ang[a] + d / 2; }
  }
  c.sin = Math.sin(c.yaw); c.cos = Math.cos(c.yaw);
}
// World <-> cave space. In cave space the mouth faces +z and the floor is y = 0.
export const toLocal = (c, x, z) => { const dx = x - c.x, dz = z - c.z; return [dx * c.cos - dz * c.sin, dx * c.sin + dz * c.cos]; };
export const toWorld = (c, lx, lz) => [c.x + lx * c.cos + lz * c.sin, c.z - lx * c.sin + lz * c.cos];

// ---------- HEIGHT ----------
// Ridged noise: sharp crests with gullies running down from them, like worn-down mountains.
function ridges(x, z, oct) {
  let s = 0, a = 0.5, w = 1;
  for (let i = 0; i < oct; i++) { const v = noise2(x, z); let n = 1.06 - Math.sqrt(v * v + 0.008) * 1.35; n = Math.max(0, n); n *= n * w; s += n * a; w = clamp(n * 1.6); x = x * 2.07 + 13.7; z = z * 2.07 - 8.3; a *= 0.41; }
  return s;
}
// The mountains: nothing inside the playable valley, rugged foothills along its rim, then high peaks behind.
function mountains(x, z, d) {
  if (d < 236) return 0;
  const wx = x + 26 * noise2(x * 0.009 + 5, z * 0.009), wz = z + 26 * noise2(x * 0.009, z * 0.009 + 11), oct = d > 420 ? 5 : 6;
  return smooth(236, 330, d) * (ridges(wx * 0.013, wz * 0.013, oct - 1) - 0.25) * 40 + smooth(300, 680, d) * (ridges(wx * 0.0040 + 40, wz * 0.0040, oct) * 235 + 26 + 50 * fbm2(x * 0.003, z * 0.003, 2));
}
export function raw(x, z) {
  const d = Math.hypot(x, z);
  let h = 8.5 + fbm2(x * 0.0065 + 3, z * 0.0065 - 7, 4) * 17 + fbm2(x * 0.03, z * 0.03, 2) * 1.3;
  h = 2.6 + Math.log(1 + Math.exp((h - 2.6) * 0.9)) / 0.9;                 // keep dry land above the lake
  h = lerp(h, 3.6, smooth(105, 48, d) * 0.72);                              // land dips toward the middle
  h = lerp(h, -4.6, smooth(44, 6, d + noise2(x * 0.06, z * 0.06) * 6));    // and there is a lake at the bottom
  const e = smooth(205, 318, d);
  return h + e * e * (62 + 26 * Math.abs(fbm2(x * 0.018, z * 0.018, 4)) * 2) + e * 6 * fbm2(x * 0.05, z * 0.05, 3) + mountains(x, z, d);
}
for (const c of CAVES) c.y = Math.max(4, raw(c.x, c.z));

export const H = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = i - HALF, z = j - HALF;
  let h = raw(x, z);
  for (const c of CAVES) {
    const dx = x - c.x, dz = z - c.z;
    if (dx * dx + dz * dz > 1600) continue;
    const [lx, lz] = toLocal(c, x, z), d = Math.hypot(lx, lz - 4);
    h = lerp(h, c.y, smooth(33, 18, d));                                    // a level shelf for each cave
  }
  H[j * N + i] = h;
}
export function heightAt(x, z) {
  const u = clamp(x + HALF, 0, N - 1.001), v = clamp(z + HALF, 0, N - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i;
  return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + N] * (1 - a) + H[k + N + 1] * a) * b;
}
export function normalAt(x, z, e = 1) {
  const nx = heightAt(x - e, z) - heightAt(x + e, z), nz = heightAt(x, z - e) - heightAt(x, z + e), l = Math.hypot(nx, 2 * e, nz);
  return [nx / l, 2 * e / l, nz / l];
}

// ---------- TRAILS ----------
// One winding path per tunnel, from the front of one cave to the front of the next.
export const TRAILS = [];
for (let i = 0; i < 20; i++) for (const j of ADJ[i]) {
  if (j < i) continue;
  const a = toWorld(CAVES[i], 0, 17.5), b = toWorld(CAVES[j], 0, 17.5), n = Math.max(12, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / 4));
  let p = [...Array(n + 1).keys()].map(k => {
    const t = k / n, w = Math.sin(t * Math.PI) * 9, x = lerp(a[0], b[0], t), z = lerp(a[1], b[1], t);
    return [x + noise2(x * 0.03 + i, z * 0.03) * w, z + noise2(x * 0.03, z * 0.03 + j) * w];
  });
  for (let it = 0; it < 160; it++) {
    p = p.map((q, k) => {
      if (k === 0 || k === n) return q;
      let x = lerp(q[0], (p[k - 1][0] + p[k + 1][0]) / 2, 0.45), z = lerp(q[1], (p[k - 1][1] + p[k + 1][1]) / 2, 0.45);
      for (const c of CAVES) {                                              // go around the crags
        const d = Math.hypot(x - c.x, z - c.z);
        if (d < 17) { const f = 17 / (d || 1); x = c.x + (x - c.x) * f; z = c.z + (z - c.z) * f; }
      }
      const d = Math.hypot(x, z);                                           // and around the lake
      if (d < 31) { x *= 31 / (d || 1); z *= 31 / (d || 1); }
      return [x, z];
    });
  }
  TRAILS.push({ a: i, b: j, pts: p });
}
// The trail from cave i to cave j as points in walking order.
export function trail(i, j) {
  const t = TRAILS.find(t => (t.a === i && t.b === j) || (t.a === j && t.b === i));
  return t.a === i ? t.pts : [...t.pts].reverse();
}

// ---------- PAINT ----------
// Three painted layers at 1024 x 1024: dirt, shade under trees, forest floor.
export const M = 1024, DIRT = new Float32Array(M * M), SHADE = new Float32Array(M * M), FOREST = new Float32Array(M * M);
export function splat(layer, x, z, r, amount = 1) {
  const s = M / SIZE, cx = (x + HALF) * s, cz = (z + HALF) * s, R = r * s;
  for (let j = Math.max(0, Math.floor(cz - R)); j <= Math.min(M - 1, cz + R); j++)
    for (let i = Math.max(0, Math.floor(cx - R)); i <= Math.min(M - 1, cx + R); i++) {
      const v = amount * smooth(R, R * 0.35, Math.hypot(i + 0.5 - cx, j + 0.5 - cz)), k = j * M + i;
      if (v > layer[k]) layer[k] = v;
    }
}
export const paintAt = (layer, x, z) => layer[clamp(Math.floor((z + HALF) * M / SIZE), 0, M - 1) * M + clamp(Math.floor((x + HALF) * M / SIZE), 0, M - 1)];
for (const t of TRAILS) for (let k = 0; k < t.pts.length - 1; k++) {
  const [a, b] = [t.pts[k], t.pts[k + 1]];
  for (let s = 0; s < 1; s += 0.2) splat(DIRT, lerp(a[0], b[0], s), lerp(a[1], b[1], s), 2.9, 0.95);
}
for (const c of CAVES) {
  splat(DIRT, c.x, c.z, 12.5);
  for (let l = 8; l <= 17; l += 1.5) splat(DIRT, ...toWorld(c, 0, l), 5.5 - (l - 8) * 0.12);
}

// ---------- WHERE THINGS GROW ----------
export const SOLIDS = [];      // trees and boulders, as circles the player can't walk through
const cells = new Map(), CELL = 8, key = (x, z) => Math.floor(x / CELL) * 1000 + Math.floor(z / CELL);
export function addSolid(x, z, r, h) {
  const s = { x, z, r, h: heightAt(x, z) + h }; SOLIDS.push(s);
  const k = key(x, z); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(s);
}
export function* solidsNear(x, z) {
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = cells.get(key(x + a * CELL, z + b * CELL)); if (l) yield* l; }
}
export const forestAt = (x, z) => smooth(0.02, 0.26, fbm2(x * 0.011 + 40, z * 0.011 + 11, 3));
const rand = rng(77);
export const TREES = [];       // { x, y, z, s, yaw, kind }
export const BOULDERS = [];
const clearOf = (x, z, r) => CAVES.every(c => { const [lx, lz] = toLocal(c, x, z); return Math.hypot(lx, lz) > r + 9 && !(Math.abs(lx) < 8 && lz > 0 && lz < 40); });
for (let n = 0; n < 9000 && TREES.length < 620; n++) {
  const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * 262, x = Math.cos(a) * d, z = Math.sin(a) * d;
  const f = forestAt(x, z), y = heightAt(x, z);
  if (rand() > 0.035 + f * 0.9 || y < 1.6 || y > 46 || normalAt(x, z)[1] < 0.8) continue;
  if (!clearOf(x, z, 8) || paintAt(DIRT, x, z) > 0.05 || paintAt(DIRT, x + 2.5, z) > 0.05 || paintAt(DIRT, x - 2.5, z) > 0.05 || paintAt(DIRT, x, z + 2.5) > 0.05 || paintAt(DIRT, x, z - 2.5) > 0.05) continue;
  if (TREES.some(t => (t.x - x) ** 2 + (t.z - z) ** 2 < (f > 0.5 ? 20 : 60))) continue;
  const ang = (Math.atan2(x, z) + Math.PI * 2) % (Math.PI * 2);
  const kind = y > 17 || d > 205 ? 'pine' : ang > 2.2 && ang < 3.9 ? 'gold' : 'oak';
  TREES.push({ x, y, z, s: 0.8 + rand() * 0.55, yaw: rand() * 6.28, kind });
  addSolid(x, z, 0.45, 5);
  splat(SHADE, x, z, kind === 'pine' ? 3 : 4.6, 0.75);
  splat(FOREST, x, z, 7, 0.9);
}
for (let n = 0; n < 4000 && BOULDERS.length < 230; n++) {
  const a = rand() * 6.283, d = Math.sqrt(rand()) * 250, x = Math.cos(a) * d, z = Math.sin(a) * d, y = heightAt(x, z);
  if (y < -1.5 || paintAt(DIRT, x, z) > 0.05 || !clearOf(x, z, 7)) continue;
  const s = 0.35 + rand() ** 3 * 2.2;
  if (s > 0.8 && (paintAt(DIRT, x + s, z) > 0.05 || paintAt(DIRT, x - s, z) > 0.05)) continue;
  BOULDERS.push({ x, y, z, s, yaw: rand() * 6.28 });
  if (s > 0.7) addSolid(x, z, s * 0.95, s * 0.9);
  splat(SHADE, x, z, s * 1.7, 0.7);
}
export { rand };
