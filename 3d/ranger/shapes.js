// Building blocks for characters: tubes, sculpted balls, joints, and the cel-shaded cloth, leather and wood they wear.
import * as THREE from 'three';
import { toon, RIM } from './toon.js';
import { LAYER as L } from './textures.js';
import { clamp, lerp } from './util.js';

const V3 = THREE.Vector3, tmp = new V3(), dir = new V3();
export const v3 = (x, y, z) => new V3(x, y, z);
export const indoor = { value: 0 };                       // 0 in the open, 1 deep in a cave: dims the ranger

export const geo = (pos, normal, idx, extra = {}) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (normal) g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  for (const [k, [a, n]] of Object.entries(extra)) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
  if (idx) g.setIndex(idx);
  return g;
};
// Join geometries that share the same attributes.
export function merge(list) {
  const out = new THREE.BufferGeometry(), names = Object.keys(list[0].attributes), idx = [];
  let base = 0;
  const data = Object.fromEntries(names.map(n => [n, []]));
  for (const g of list) {
    for (const n of names) data[n].push(g.attributes[n].array);
    const c = g.attributes.position.count;
    if (g.index) for (const i of g.index.array) idx.push(i + base); else for (let i = 0; i < c; i++) idx.push(i + base);
    base += c;
  }
  for (const n of names) {
    const total = data[n].reduce((s, a) => s + a.length, 0), all = new Float32Array(total); let o = 0;
    for (const a of data[n]) { all.set(a, o); o += a.length; }
    out.setAttribute(n, new THREE.BufferAttribute(all, list[0].attributes[n].itemSize));
  }
  out.setIndex(idx);
  return out;
}
// A tapering tube through a list of points.
export function tube(pts, radii, sides = 7) {
  const p = [], n = [], idx = [], ax = new V3(), u = new V3(), w = new V3();
  pts.forEach((q, i) => {
    ax.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
    u.set(ax.y > 0.9 || ax.y < -0.9 ? 1 : 0, ax.y > 0.9 || ax.y < -0.9 ? 0 : 1, 0).cross(ax).normalize(); w.crossVectors(ax, u);
    for (let k = 0; k <= sides; k++) {
      const a = k / sides * 6.2832, c = Math.cos(a), s = Math.sin(a), nx = u.x * c + w.x * s, ny = u.y * c + w.y * s, nz = u.z * c + w.z * s;
      p.push(q.x + nx * radii[i], q.y + ny * radii[i], q.z + nz * radii[i]); n.push(nx, ny, nz);
      if (i < pts.length - 1 && k < sides) { const a0 = i * (sides + 1) + k, b0 = a0 + sides + 1; idx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0); }
    }
  });
  return geo(p, n, idx);
}
// A sphere pushed into a new shape. f gets a point on the unit sphere and returns where it should go.
export function shape(w, h, f) {
  const g = new THREE.SphereGeometry(1, w, h), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...f(p.getX(i), p.getY(i), p.getZ(i)));
  g.computeVertexNormals(); const n = g.attributes.normal, W = w + 1;      // smooth over the seam and the two poles
  for (let j = 0; j <= h; j++) { const a = j * W, b = a + w; tmp.fromBufferAttribute(n, a).add(dir.fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, tmp.x, tmp.y, tmp.z); n.setXYZ(b, tmp.x, tmp.y, tmp.z); }
  for (const j of [0, h]) { tmp.set(0, 0, 0); for (let i = 0; i < W; i++) tmp.add(dir.fromBufferAttribute(n, j * W + i)); tmp.normalize(); for (let i = 0; i < W; i++) n.setXYZ(j * W + i, tmp.x, tmp.y, tmp.z); }
  return g;
}

// What things are made of: which surface textures to use, how deep, and how shiny.
export const CLOTH = { tex: [[L.folds, 1.7, 0.5, 0.75], [L.weave, 7, 0.45, 0.5]] }, LEATHER = { tex: [[L.leather, 2.6, 0.8, 0.85]], shine: 0.32 }, WOOD = { tex: [[L.wood, 2.2, 0.5, 0.8]], shine: 0.2 },
  HORN = { tex: [[L.wood, 0.55, 0.45, 0.65]], shine: 0.3 }, HIDE = { tex: [[L.leather, 0.7, 0.9, 0.9]], shine: 0.2 }, WET = { tex: [[L.leather, 0.5, 0.7, 0.6]], shine: 0.9 }, METAL = { shine: 1.6 },
  KNIT = { tex: [[L.knit, 4.2, 1.1, 0.95]] }, QUILT = { tex: [[L.quilt, 3.2, 0.9, 0.7], [L.leather, 3.4, 0.35, 0.5]], shine: 0.22 };
export const skin = (color, extra = {}, made = {}) => toon({ color, ...extra }, {
  ...made,
  uniforms: { uIndoor: indoor }, fPars: 'uniform float uIndoor;',
  fLight: `${RIM} outgoingLight*=mix(1.,.42,uIndoor); outgoingLight+=diffuseColor.rgb*vec3(.25,.75,.68)*uIndoor*.55;`,
});
export const mesh = (g, m, parent, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
export const joint = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
// A sleeve or trouser leg: rounded at the top, a little fuller in the upper half.
export const limb = (r1, r2, len) => { const rows = [[-0.85, 0.30], [-0.55, 0.78], [-0.15, 1], [0.12, 1.03], [0.32, 1.02], [0.6, 1], [0.85, 1], [1, 1], [1.08, 0.75], [1.12, 0.3]]; return tube(rows.map(([t]) => v3(0, t < 0 ? -t * r1 : -t * len, 0)), rows.map(([t, k]) => k * (t < 0.12 ? r1 : lerp(r1, r2, clamp(t)))), 18); };
// Join a joint's small still parts into one mesh per material, so detail doesn't cost extra draw calls.
export function bake(j) {
  const by = new Map(); for (const c of [...j.children]) if (c.isMesh && !c.children.length && !c.material.userData.keep) by.set(c.material, [...(by.get(c.material) || []), c]);
  for (const [m, l] of by) if (l.length > 1) { const g = merge(l.map(o => { o.updateMatrix(); const q = o.geometry.clone(); for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); return q.applyMatrix4(o.matrix); })); l.forEach(o => j.remove(o)); mesh(g, m, j); }
}

