// Draw only what matters. Each frame, just before the picture is drawn, this works out which trees, bushes, boulders,
// caves and squares of grass the camera can see, and which of them are far enough away for a simpler shape.
import * as THREE from 'three';
import { heightAt } from './world.js';

const jobs = [], view = new THREE.Matrix4(), frustum = new THREE.Frustum(), ball = new THREE.Sphere(), box = new THREE.Box3();
const SHADOW = 78;                                        // things this close may throw a shadow into view, even from behind the camera

export function cull(camera) {
  frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); for (const j of jobs) j(camera.matrixWorld.elements);
}

/**
 * Many copies of one thing, each drawn in full when near and simply when far.
 *   parts   [{ near, far (false to leave it out when far), mat, tint, shadow, extra }]: two geometries, a material, a colour per copy (optional), and extra(i), one number per copy for the attribute aLit
 *   spots   where each copy goes: { matrix, x, y, z, r }, with r the radius of a ball around it
 *   reach   how many metres the full shape lasts;  close: inside this, keep the full shape even behind the camera
 */
export function crowd(parts, spots, reach, close = 0) {
  const group = new THREE.Group(), n = spots.length, col = new THREE.Color(), pick = new Uint8Array(n).fill(9);
  const make = (p, g) => { const q = p.extra ? g.clone() : g, m = new THREE.InstancedMesh(q, p.mat, n); if (p.extra) q.setAttribute('aLit', new THREE.InstancedBufferAttribute(new Float32Array(n), 1)); if (p.colors) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); m.castShadow = p.shadow !== false; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.visible = false; group.add(m); return m; };
  for (const p of parts) { if (p.tint) { p.colors = new Float32Array(n * 3); spots.forEach((s, i) => p.tint(col, s, i).toArray(p.colors, i * 3)); } p.meshes = p.far === false ? [make(p, p.near)] : [make(p, p.near), make(p, p.far || p.near)]; }
  const crowdOf = { group, dirty: true }; group.userData.spots = spots;
  jobs.push(e => {
    let changed = crowdOf.dirty;
    for (let i = 0; i < n; i++) {
      const s = spots[i], d = Math.hypot(s.x - e[12], s.z - e[14]) - s.r; ball.center.set(s.x, s.y, s.z); ball.radius = s.r;
      const k = d < close ? 0 : frustum.intersectsSphere(ball) ? (d < reach ? 0 : 1) : d < SHADOW ? 1 : 2; if (k !== pick[i]) { pick[i] = k; changed = true; }
    }
    if (!changed) return; crowdOf.dirty = false;
    for (const p of parts) p.meshes.forEach((m, k) => {
      let c = 0; const M = m.instanceMatrix, C = m.instanceColor, A = p.extra && m.geometry.attributes.aLit;
      for (let i = 0; i < n; i++) if (pick[i] === k) { M.array.set(spots[i].matrix, c * 16); if (C) { C.array[c * 3] = p.colors[i * 3]; C.array[c * 3 + 1] = p.colors[i * 3 + 1]; C.array[c * 3 + 2] = p.colors[i * 3 + 2]; } if (A) A.array[c] = p.extra(i); c++; }
      m.count = c; m.visible = c > 0; if (c) { M.needsUpdate = true; if (C) C.needsUpdate = true; if (A) A.needsUpdate = true; }
    });
  });
  return crowdOf;
}

// Lowest and highest ground in each 8-metre square, so a square of grass can be tested against the view.
const CELL = 8, ROW = 88, OFF = 352; let low;
function heights() {
  low = new Float32Array(ROW * ROW * 2);
  for (let j = 0; j < ROW; j++) for (let i = 0; i < ROW; i++) { let a = 1e9, b = -1e9; for (let v = 0; v <= 4; v++) for (let u = 0; u <= 4; u++) { const h = heightAt((i + u / 4) * CELL - OFF, (j + v / 4) * CELL - OFF); a = Math.min(a, h); b = Math.max(b, h); } low[(j * ROW + i) * 2] = a - 1; low[(j * ROW + i) * 2 + 1] = b + 2; }
}

/**
 * Tiles of a wrapping field (see field() in land.js). tiles: [{ mesh, x, z }], corners in the field's own square.
 * from, to: the ring round the camera where anything grows. simple: beyond this many metres a tile uses its lighter index.
 */
export function field(tiles, size, span, ahead, from, to, simple) {
  if (!low) heights();
  const half = span / 2, px = [0, 0, 0, 0], pz = [0, 0, 0, 0];
  const cut = (a, c, out) => { let w = (a - c + half) % span; if (w < 0) w += span; w += c - half; const end = c + half; if (w + size > end) { out[0] = w; out[1] = end; out[2] = c - half; out[3] = w + size - span; return 2; } out[0] = w; out[1] = w + size; return 1; };
  jobs.push(e => {
    const ex = e[12], ez = e[14], cx = ex - e[8] * ahead, cz = ez - e[10] * ahead;
    for (const t of tiles) {
      let seen = false, best = 1e9; const nx = cut(t.x, cx, px), nz = cut(t.z, cz, pz);
      if (t.mesh.geometry.instanceCount > 0) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x0 = px[i * 2], x1 = px[i * 2 + 1], z0 = pz[j * 2], z1 = pz[j * 2 + 1], dx = Math.max(x0 - ex, 0, ex - x1), dz = Math.max(z0 - ez, 0, ez - z1), d = Math.hypot(dx, dz), far = Math.hypot(Math.max(ex - x0, x1 - ex), Math.max(ez - z0, z1 - ez));
        if (d > to || far < from) continue;
        let a = 1e9, b = -1e9; const at = v => Math.min(ROW - 1, Math.max(0, Math.floor((v + OFF) / CELL)));
        for (let v = at(z0); v <= at(z1); v++) for (let u = at(x0); u <= at(x1); u++) { const k = (v * ROW + u) * 2; a = Math.min(a, low[k]); b = Math.max(b, low[k + 1]); }
        box.min.set(x0 - 1, a, z0 - 1); box.max.set(x1 + 1, b, z1 + 1); if (frustum.intersectsBox(box)) { seen = true; best = Math.min(best, d); }
      }
      t.mesh.visible = seen; if (seen && t.light) { const want = best > simple ? t.light : t.full; if (t.mesh.geometry.index !== want) t.mesh.geometry.setIndex(want); }
    }
  });
}
