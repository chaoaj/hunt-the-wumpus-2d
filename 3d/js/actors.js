// Everyone who moves: the ranger, the wumpus, the bats, and the puffs of dust they kick up.
import * as THREE from 'three';
import { G, NOISE, toon, RIM } from './materials.js';
import { LAYER as L } from './textures.js';
import { tube, merge } from './land.js';
import { clamp, damp, lerp, rng, smooth } from './util.js';
import { heightAt } from './world.js';
import { makeFace } from './face.js';
import { FLY, batFur, batShape } from './bat.js';
import { SPREAD, dentition, tongue, sculptBody, face, mandible, palm, sole } from './beast.js';
import { stride, step, reachLeg } from './gait.js';

const V3 = THREE.Vector3, Q = THREE.Quaternion, DOWN = new V3(0, -1, 0);
const v3 = (x, y, z) => new V3(x, y, z);
export const indoor = { value: 0 };                       // 0 in the open, 1 deep in a cave: dims the ranger
// What things are made of: which surface textures to use, how deep, and how shiny.
const CLOTH = { tex: [[L.folds, 1.7, 0.5, 0.75], [L.weave, 7, 0.45, 0.5]] }, LEATHER = { tex: [[L.leather, 2.6, 0.8, 0.85]], shine: 0.32 }, WOOD = { tex: [[L.wood, 2.2, 0.5, 0.8]], shine: 0.2 },
  HORN = { tex: [[L.wood, 0.55, 0.45, 0.65]], shine: 0.3 }, HIDE = { tex: [[L.leather, 0.7, 0.9, 0.9]], shine: 0.2 }, WET = { tex: [[L.leather, 0.5, 0.7, 0.6]], shine: 0.9 }, METAL = { shine: 1.6 },
  KNIT = { tex: [[L.knit, 4.2, 1.1, 0.95]] }, QUILT = { tex: [[L.quilt, 3.2, 0.9, 0.7], [L.leather, 3.4, 0.35, 0.5]], shine: 0.22 };
const skin = (color, extra = {}, made = {}) => toon({ color, ...extra }, {
  ...made,
  uniforms: { uIndoor: indoor }, fPars: 'uniform float uIndoor;',
  fLight: `${RIM} outgoingLight*=mix(1.,.42,uIndoor); outgoingLight+=diffuseColor.rgb*vec3(.25,.75,.68)*uIndoor*.55;`,
});
const mesh = (g, m, parent, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
const joint = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
// A sleeve or trouser leg: rounded at the top, a little fuller in the upper half.
const limb = (r1, r2, len) => { const rows = [[-0.85, 0.30], [-0.55, 0.78], [-0.15, 1], [0.12, 1.03], [0.32, 1.02], [0.6, 1], [0.85, 1], [1, 1], [1.08, 0.75], [1.12, 0.3]]; return tube(rows.map(([t]) => v3(0, t < 0 ? -t * r1 : -t * len, 0)), rows.map(([t, k]) => k * (t < 0.12 ? r1 : lerp(r1, r2, clamp(t)))), 18); };
// Join a joint's small still parts into one mesh per material, so detail doesn't cost extra draw calls.
function bake(j) {
  const by = new Map(); for (const c of [...j.children]) if (c.isMesh && !c.children.length && !c.material.userData.keep) by.set(c.material, [...(by.get(c.material) || []), c]);
  for (const [m, l] of by) if (l.length > 1) { const g = merge(l.map(o => { o.updateMatrix(); const q = o.geometry.clone(); for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); return q.applyMatrix4(o.matrix); })); l.forEach(o => j.remove(o)); mesh(g, m, j); }
}

// ---------- ARROWS AND BOW ----------
export function arrowMesh() {
  const g = new THREE.Group(), wood = skin('#d8c39a', {}, WOOD), tip = toon({ color: '#5ee0c8' }, { fLight: 'outgoingLight+=vec3(.12,.7,.6);' }), feather = skin('#d9573b', { side: THREE.DoubleSide });
  mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.82, 6).rotateX(Math.PI / 2).translate(0, 0, 0.41), wood, g);
  mesh(new THREE.ConeGeometry(0.034, 0.12, 6).rotateX(Math.PI / 2).translate(0, 0, 0.87), tip, g);
  for (let k = 0; k < 3; k++) mesh(new THREE.PlaneGeometry(0.075, 0.17).translate(0.038, 0, 0).rotateX(Math.PI / 2).translate(0, 0, 0.1), feather, g).rotation.z = k * 2.094;
  return g;
}
function makeBow() {
  const g = new THREE.Group(), pts = [], rad = [];
  for (let i = 0; i <= 14; i++) { const t = i / 7 - 1; pts.push(v3(0, t * 0.66, -0.26 * t * t + 0.09 * Math.max(0, Math.abs(t) - 0.75) * 4)); rad.push(0.024 - Math.abs(t) * 0.012); }
  mesh(tube(pts, rad, 7), skin('#8a5530', {}, WOOD), g); mesh(tube([v3(0, -0.09, 0), v3(0, 0.09, 0)], [0.031, 0.031], 8), skin('#2f9d92', {}, LEATHER), g);
  const str = new THREE.MeshBasicMaterial({ color: '#efe6d0', fog: false }), rod = new THREE.CylinderGeometry(0.0035, 0.0035, 1, 4).translate(0, 0.5, 0);
  const a = new THREE.Mesh(rod, str), b = new THREE.Mesh(rod, str), top = pts[14], bot = pts[0], n = v3(0, 0, 0), d = v3(0, 0, 0); g.add(a, b);
  g.userData.pull = p => {
    n.set(0, 0, lerp(top.z, -0.62, p));
    for (const [s, e] of [[a, top], [b, bot]]) { d.subVectors(e, n); s.position.copy(n); s.scale.y = d.length(); s.quaternion.setFromUnitVectors(v3(0, 1, 0), d.normalize()); }
    return n;
  };
  g.userData.pull(0);
  return g;
}

// ---------- THE RANGER ----------
export class Hero {
  constructor(scene) {
    const g = this.group = new THREE.Group(); scene.add(g);
    const dash = (d, along, n = 170) => `diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.68,.46),smoothstep(.0022,.0012,abs(${d}))*step(.4,fract((${along})*${n.toFixed(1)})));`;      // a line of stitching
    const own = (c, made, side) => { const m = skin(c, side ? { side: THREE.DoubleSide } : {}, made); m.userData.keep = true; return m; };
    const tunic = skin('#b98d55', {}, CLOTH), dark = skin('#434d5a', {}, CLOTH), leather = skin('#7a4f32', {}, LEATHER), worn = skin('#94653f', {}, LEATHER), black = skin('#33261e', {}, LEATHER), cream = skin('#e0cfaa', {}, CLOTH), brass = skin('#d2ab5c', {}, METAL), teal = skin('#3ba296', {}, KNIT), face = skin('#c68f69', {}, { tex: [[L.leather, 7, 0.1, 0.16]] });
    const hips = this.hips = joint(g, 0, 0.93, 0);
    const lathe = (p, m, parent, y = 0, from = 0, arc = Math.PI * 2) => mesh(new THREE.LatheGeometry(p.map(a => new THREE.Vector2(...a)), 40, from, arc), m, parent, 0, y);
    // Listed from the hem up, so the faces point outward. Two-sided, so the inside shows when the legs lift it.
    const skirt = lathe([[0.275, -0.26], [0.235, -0.14], [0.2, 0], [0.17, 0.08]], own('#b98d55', { ...CLOTH, fColor: `float hem=vTp.y+.26, an=atan(vTp.x,vTp.z); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.07,.045),step(hem,.034)); float zz=abs(fract(an*3.183)-.5)*.045; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.27,.24),step(abs(hem-.058-zz),.0055)); ${dash('hem-.029', 'an*.25')} ${dash('hem-.039', 'an*.25')} diffuseColor.rgb*=1.-.45*smoothstep(.004,.0,abs(abs(an)-1.57)*.2); ${dash('abs(abs(an)-1.57)*.2-.007', 'vTp.y', 90)}` }, true), hips); skirt.scale.z = 0.8;
    this.skirtGeo = skirt.geometry; this.skirt = skirt.geometry.attributes.position; this.skirtRest = this.skirt.array.slice();

    // Linen shirt underneath, then a quilted leather jerkin laced up the front.
    const torso = this.torso = joint(hips, 0, 0.04, 0), body = [[0, 0], [0.168, 0], [0.165, 0.08], [0.178, 0.17], [0.2, 0.29], [0.214, 0.39], [0.198, 0.455], [0.15, 0.515], [0.08, 0.55], [0, 0.56]];
    lathe(body, cream, torso).scale.z = 0.72;
    const jerkin = lathe([[0.174, 0], [0.171, 0.08], [0.185, 0.17], [0.208, 0.29], [0.222, 0.39], [0.205, 0.462], [0.155, 0.523]], own('#80583a', { ...QUILT, fColor: `float an=abs(atan(vTp.x,vTp.z)), rr=length(vTp.xz); float ed=(an-.17)*rr; diffuseColor.rgb*=1.-.5*smoothstep(.016,.013,ed); ${dash('ed-.010', 'vTp.y', 100)} ${dash('ed-.019', 'vTp.y', 100)} diffuseColor.rgb*=1.-.5*smoothstep(.003,.0,abs(an-1.57)*rr); ${dash('abs(an-1.57)*rr-.008', 'vTp.y', 100)}` }, true), torso, 0, 0.17, Math.PI * 2 - 0.34); jerkin.scale.z = 0.74;
    const chest = (x, y) => { const i = Math.max(1, body.findIndex((b, k) => k > 1 && b[1] >= y)), a = body[i - 1], b = body[i], r = lerp(a[0], b[0], clamp((y - a[1]) / (b[1] - a[1] || 1))) + 0.010; return v3(x, y, Math.sqrt(Math.max(0, r * r - x * x)) * 0.75); };
    for (let k = 0; k < 6; k++) { const y = 0.10 + k * 0.057; for (const s of [-1, 1]) { mesh(tube([chest(-s * 0.041, y), chest(0, y + 0.026).add(v3(0, 0, 0.003 + s * 0.0015)), chest(s * 0.041, y + 0.052)], [0.0034, 0.0038, 0.0034], 6), black, torso); const e = mesh(new THREE.TorusGeometry(0.0062, 0.0022, 6, 12), brass, torso); e.position.copy(chest(s * 0.042, y)); e.rotation.y = s * 0.25; } }
    // Belt, buckle, pouches and a small knife.
    lathe([[0.178, -0.012], [0.192, -0.008], [0.194, 0.02], [0.192, 0.048], [0.178, 0.052]], own('#5d3b25', { ...LEATHER, fColor: `float an=atan(vTp.x,vTp.z); ${dash('vTp.y+.002', 'an*.2', 130)} ${dash('vTp.y-.042', 'an*.2', 130)}` }), torso).scale.z = 0.8;
    const frame = [[-0.034, -0.012], [0.034, -0.012], [0.034, 0.052], [-0.034, 0.052], [-0.034, -0.012]].map(([x, y]) => v3(x, y, 0.158)); for (let k = 0; k < 4; k++) mesh(tube([frame[k], frame[k + 1]], [0.0052, 0.0052], 8), brass, torso); for (const c of frame.slice(0, 4)) mesh(new THREE.SphereGeometry(0.0062, 8, 6), brass, torso, c.x, c.y, c.z); mesh(tube([v3(-0.03, 0.02, 0.163), v3(0.036, 0.02, 0.166)], [0.0036, 0.003], 6), brass, torso);
    for (const [a, w, h] of [[0.95, 0.052, 0.066], [-1.15, 0.044, 0.056]]) { const j = joint(torso, Math.sin(a) * 0.205, -0.045, Math.cos(a) * 0.168); j.rotation.y = a; mesh(shape(18, 14, (x, y, z) => { const q = v => Math.sign(v) * Math.abs(v) ** 0.55; return [q(x) * w * 0.62, q(y) * h * 0.62, q(z) * 0.022]; }), worn, j); mesh(shape(18, 12, (x, y, z) => { const q = v => Math.sign(v) * Math.abs(v) ** 0.55; return [q(x) * w * 0.67, q(y) * h * 0.30 + h * 0.36, q(z) * 0.027]; }), leather, j); mesh(new THREE.SphereGeometry(0.0062, 10, 8), brass, j, 0, h * 0.14, 0.027); bake(j); }
    const knife = joint(torso, 0.2, -0.03, -0.05); knife.rotation.set(0.25, 0, 0.12); mesh(tube([v3(0, 0, 0), v3(0, -0.12, 0), v3(0, -0.175, 0.006)], [0.017, 0.014, 0.004], 10), black, knife); mesh(tube([v3(0, 0.005, 0), v3(0, 0.085, 0)], [0.011, 0.0125], 10), worn, knife); mesh(new THREE.SphereGeometry(0.015, 10, 8), brass, knife, 0, 0.09, 0); mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 12), brass, knife); bake(knife);
    // The quiver strap, flat like a real belt, with its own buckle.
    const line = [], S = 14; for (let k = 0; k <= S; k++) { const t = k / S, x = lerp(0.165, -0.165, t), y = lerp(0.47, 0.075, t); line.push(chest(x, y).add(v3(0, 0, 0.021 + 0.004 * Math.sin(t * Math.PI)))); }
    { const P = [], I = [], up = v3(0.767, -0.64, 0).multiplyScalar(0.019); line.forEach((c, k) => { for (const [o, z] of [[-1, -0.004], [-0.8, 0.003], [0.8, 0.003], [1, -0.004]]) P.push(c.x + up.x * o, c.y + up.y * o, c.z + z); if (k < S) for (let m = 0; m < 3; m++) { const a = k * 4 + m; I.push(a, a + 4, a + 1, a + 1, a + 4, a + 5); } }); const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setIndex(I); q.computeVertexNormals();
      mesh(q, own('#6b442b', { ...LEATHER, fColor: `float off=vTp.x*.767-(vTp.y-.2725)*.64; ${dash('abs(off)-.0125', 'vTp.x', 150)}` }, true), torso); const c = line[5], b = joint(torso, c.x, c.y, c.z + 0.004); b.rotation.set(0, 0.2, 0.87); for (const [x1, y1, x2, y2] of [[-0.016, -0.025, 0.016, -0.025], [0.016, -0.025, 0.016, 0.025], [0.016, 0.025, -0.016, 0.025], [-0.016, 0.025, -0.016, -0.025]]) mesh(tube([v3(x1, y1, 0), v3(x2, y2, 0)], [0.0036, 0.0036], 6), brass, b); bake(b); }
    // A thick knitted scarf, wound twice, with fringed ends.
    const wind = (R, y, r, tilt, ph) => { const q = new THREE.TorusGeometry(R, r, 16, 72).rotateX(Math.PI / 2), p = q.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(x, z), d = Math.hypot(x, z) - R, k = 1 + Math.sin(a * 5 + ph) * 0.09, w = R + Math.sin(a * 3 + ph) * 0.006 + d * k; p.setXYZ(i, Math.sin(a) * w, y + p.getY(i) * k + Math.cos(a) * tilt + Math.sin(a * 2 + ph) * 0.007, Math.cos(a) * w * 0.96 + 0.006); } q.computeVertexNormals(); return q; };
    mesh(wind(0.114, 0.522, 0.040, -0.014, 0), teal, torso); mesh(wind(0.099, 0.564, 0.035, -0.022, 2.1), teal, torso); mesh(shape(16, 12, (x, y, z) => [x * 0.040 + 0.055, y * 0.034 + 0.520, z * 0.032 + 0.130]), teal, torso);
// Both ends hang in front, over the mantle, where they can't tangle with the cape.
    this.scarf = [0, 1].map(k => { const l = 0.33 - k * 0.08, j = joint(torso, 0.080 - k * 0.050, 0.532, 0.106), hang = y => { const d = clamp((0.0345 - y) / 0.185), z = (0.070 + 0.222 * Math.sin(d * Math.PI / 2) ** 0.62) * 0.78 * (1 + 0.045 * d) - 0.112; return z - 0.045 * smooth(-0.16, -0.36, y) + k * 0.013; }; mesh(shape(18, 24, (x, y, z) => { const q = v => Math.sign(v) * Math.abs(v) ** 0.4, Y = (y - 1) / 2 * l; return [q(x) * (0.033 + 0.005 * Math.sin(y * 7)), Y, q(z) * 0.010 + hang(Y)]; }), teal, j); for (let f = -3; f <= 3; f++) mesh(tube([v3(f * 0.009, -l + 0.006, hang(-l)), v3(f * 0.0097, -l - 0.035, hang(-l) + Math.sin(f) * 0.004)], [0.0034, 0.0018], 5), teal, j); bake(j); return j; });

    const head = this.head = joint(torso, 0, 0.6, 0.005); this.expression = makeFace(head, { shape, mesh, joint, indoor });
    // The hood is one closed bag: rings that start at the face opening and shrink to a soft point at the back.
    // The only way in is the opening itself, so there are no gaps to see through. The scarf hides its lower edge.
    const hood = own('#8f4838', { ...CLOTH, fColor: `diffuseColor.rgb*=1.-.45*smoothstep(.0035,.0,abs(vTp.x))*step(.06,vTp.y); ${dash('abs(vTp.x)-.009', 'vTp.z+vTp.y', 80)} if(!gl_FrontFacing) diffuseColor.rgb*=.30;` }, true);
    const HA = 72, HR = 30, hP = [], hI = [], ringAt = (a, grow = 0) => v3(Math.sin(a) * (0.137 + grow) * (1 - 0.10 * Math.max(0, -Math.cos(a))), 0.128 + Math.cos(a) * (0.163 + grow) + Math.max(0, Math.cos(a)) ** 8 * 0.016, 0.054 + Math.cos(a) * 0.030);
    for (let v = 0; v <= HR; v++) { const t = v / HR, c = Math.cos(t * Math.PI / 2) ** 0.62, b = Math.sin(t * Math.PI / 2); for (let i = 0; i <= HA; i++) {
      const a = i / HA * Math.PI * 2, o = ringAt(a), up = Math.max(0, Math.cos(a)), swell = 1 + 0.13 * Math.sin(Math.min(1, t * 1.5) * Math.PI) * (0.6 + 0.4 * up), fold = (Math.sin(a * 5 + b * 5) * 0.0030 + Math.sin(a * 11 - b * 4) * 0.0012) * Math.sin(t * Math.PI);
      hP.push(o.x * c * swell * (1 + fold * 5), 0.128 + (o.y - 0.128) * c * swell + b * b * 0.022 + fold, o.z * (1 - b) + 0.054 * b - b * 0.222); if (v < HR && i < HA) { const k = v * (HA + 1) + i; hI.push(k, k + 1, k + HA + 1, k + 1, k + HA + 2, k + HA + 1); } } }
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(hP, 3)); hg.setIndex(hI); hg.computeVertexNormals(); { const n = hg.attributes.normal; for (let v = 0; v <= HR; v++) { const p = v * (HA + 1), q = p + HA; tmp.fromBufferAttribute(n, p).add(dir.fromBufferAttribute(n, q)).normalize(); n.setXYZ(p, tmp.x, tmp.y, tmp.z); n.setXYZ(q, tmp.x, tmp.y, tmp.z); } }
    mesh(hg, hood, head);
    const hoop = new THREE.TorusGeometry(1, 0.085, 14, 90), oP = hoop.attributes.position; for (let i = 0; i < oP.count; i++) { const x = oP.getX(i), y = oP.getY(i), a = Math.atan2(x, y), c = ringAt(a, 0.001), m = (Math.hypot(x, y) - 1) * 0.105, w = 1 + Math.sin(a * 9) * 0.06; oP.setXYZ(i, c.x + Math.sin(a) * m * w, c.y + Math.cos(a) * m * w, c.z + oP.getZ(i) * 0.15); } hoop.computeVertexNormals(); mesh(hoop, cream, head);
    // A short mantle over the shoulders, falling in folds.
    const mg = new THREE.CylinderGeometry(0.070, 0.292, 0.185, 72, 10, true), mp = mg.attributes.position; for (let i = 0; i < mp.count; i++) { const x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i), a = Math.atan2(x, z), d = clamp((0.0925 - y) / 0.185), round = (0.070 + 0.222 * Math.sin(d * Math.PI / 2) ** 0.62) / (0.070 + 0.222 * d), m = round * (1 + Math.sin(a * 11 + Math.sin(a * 3) * 1.4) * 0.045 * d * d); mp.setXYZ(i, x * m * (1 + 0.13 * Math.sin(Math.min(1, d * 1.25) * Math.PI)) * 1.03, y - Math.abs(Math.sin(a)) * d * 0.018, z * m * 0.78); } mg.computeVertexNormals(); this.mantle = mg; this.mantleRest = mp.array.slice();
    mesh(mg, own('#8f4838', { ...CLOTH, fColor: `float hd=vTp.y+.0925+abs(sin(atan(vTp.x,vTp.z/.78)))*.018, an=atan(vTp.x,vTp.z); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.60,.47,.27),step(hd,.015)); ${dash('hd-.0185', 'an*.28', 150)} float zz=abs(fract(an*4.456)-.5)*.022; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.27,.24),step(abs(hd-.030-zz),.0032));` }, true), torso, 0, 0.474, -0.004);
    mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.008, 18).rotateX(Math.PI / 2), brass, torso, -0.050, 0.455, 0.200).rotation.set(-0.62, -0.25, 0);

    const arm = s => {
      const up = joint(torso, s * 0.208, 0.43, 0); mesh(limb(0.064, 0.050, 0.27), tunic, up);
      for (let k = 0; k < 2; k++) mesh(new THREE.TorusGeometry(0.0545 - k * 0.002, 0.0085, 8, 22).rotateX(Math.PI / 2 + 0.06 * (k ? 1 : -1)), tunic, up, 0, -0.232 - k * 0.013, 0); bake(up);      // sleeve pushed up in folds
      const lo = joint(up, 0, -0.27, 0); mesh(limb(0.046, 0.036, 0.25), face, lo);
      lathe([[0.0385, -0.232], [0.0425, -0.226], [0.047, -0.13], [0.0525, -0.045], [0.0495, -0.038]], own('#6b442b', { ...LEATHER, fColor: `float an=atan(vTp.x,vTp.z); ${dash('vTp.y+.054', 'an*.05', 200)} ${dash('vTp.y+.216', 'an*.05', 200)} float tool=abs(abs(fract(vTp.y*17.)-.5)-abs(fract(an*1.273)-.5)*.9); diffuseColor.rgb*=1.-.42*smoothstep(.07,.03,tool)*smoothstep(.062,.070,-vTp.y)*smoothstep(.208,.200,-vTp.y);` }, true), lo);      // tooled bracer
      for (const y of [-0.075, -0.135, -0.195]) { const r0 = lerp(0.051, 0.0425, (-y - 0.045) / 0.18) + 0.0015; mesh(new THREE.CylinderGeometry(r0 + 0.002, r0 + 0.001, 0.014, 24, 1, true), black, lo, 0, y, 0); mesh(new THREE.TorusGeometry(0.0085, 0.002, 6, 4, 6.2832).rotateZ(Math.PI / 4), brass, lo, s * (r0 + 0.004) * 0.7, y, (r0 + 0.004) * 0.72).rotation.y = s * 0.78; }
      // Hands in fingerless gloves.
      const hand = joint(lo, 0, -0.245, 0); hand.rotation.y = -s * 0.25; mesh(shape(18, 14, (x, y, z) => { const q = v => Math.sign(v) * Math.abs(v) ** 0.75; return [q(x) * 0.0175, q(y) * 0.044 - 0.036, q(z) * 0.036]; }), worn, hand);
      for (let f = 0; f < 4; f++) { const z = 0.0255 - f * 0.017, l = [0.9, 1, 0.94, 0.76][f]; mesh(tube([v3(0, -0.066, z), v3(-s * 0.002, -0.086 * l - 0.004, z)], [0.0098, 0.0096], 9), worn, hand); mesh(tube([v3(-s * 0.002, -0.080, z), v3(-s * 0.012, -0.076 - 0.030 * l, z), v3(-s * 0.029, -0.076 - 0.038 * l, z), v3(-s * 0.037, -0.076 - 0.030 * l, z)], [0.0082, 0.0080, 0.0074, 0.004], 9), face, hand); }
      mesh(tube([v3(-s * 0.004, -0.018, 0.026), v3(-s * 0.012, -0.046, 0.040), v3(-s * 0.020, -0.068, 0.037), v3(-s * 0.024, -0.078, 0.031)], [0.0125, 0.0105, 0.0088, 0.004], 9), face, hand); bake(hand); bake(lo);
      return { up, lo };
    };
    this.armL = arm(1); this.armR = arm(-1);
    const leg = s => {
      const up = joint(hips, s * 0.1, -0.05, 0); mesh(limb(0.095, 0.07, 0.4), dark, up);
      const lo = joint(up, 0, -0.4, 0); mesh(limb(0.071, 0.050, 0.38), leather, lo);
      mesh(shape(18, 12, (x, y, z) => [x * 0.050, y * 0.060 + 0.012, z * 0.022 + 0.058]), worn, lo);                                    // knee pad
      lathe([[0.070, -0.135], [0.081, -0.13], [0.086, -0.082], [0.088, -0.048], [0.080, -0.042], [0.072, -0.05]], own('#94653f', { ...LEATHER, fColor: `float an=atan(vTp.x,vTp.z); ${dash('vTp.y+.122', 'an*.08', 170)} ${dash('vTp.y+.056', 'an*.08', 170)}` }, true), lo);      // folded boot top
      for (const y of [-0.20, -0.30]) { const r0 = lerp(0.071, 0.050, -y / 0.38) + 0.0035; mesh(new THREE.TorusGeometry(r0, 0.0062, 8, 26).rotateX(Math.PI / 2).scale(1, 1.6, 1), black, lo, 0, y, 0); mesh(new THREE.TorusGeometry(0.0125, 0.0026, 6, 4).rotateZ(Math.PI / 4), brass, lo, s * r0 * 0.75, y, r0 * 0.78).rotation.y = s * 0.77; }
      bake(lo);
      const foot = joint(lo, 0, -0.4, 0); mesh(shape(26, 18, (x, y, z) => { const t = (z + 1) / 2; return [x * (0.047 + 0.014 * Math.sin(t * 2.6)), Math.max(-0.052, y * lerp(0.066, 0.043, smooth(0.35, 0.8, t)) - 0.006), z * 0.116 + 0.045]; }), leather, foot);
      mesh(shape(26, 8, (x, y, z) => { const t = (z + 1) / 2; return [x * (0.052 + 0.014 * Math.sin(t * 2.6)), clamp(y * 0.05, -0.010, 0.010) - 0.054, z * 0.122 + 0.045]; }), black, foot); mesh(shape(20, 12, (x, y, z) => [x * 0.054, Math.max(-0.045, y * 0.038 - 0.008), z * 0.045 + 0.118]), worn, foot); bake(foot);
      return { up, lo, foot };
    };
    this.legL = leg(1); this.legR = leg(-1); bake(torso);

    // Quiver and bow are worn over the cape, so they sit clear of it. The bow hangs outside the quiver.
    const quiver = this.quiverAt = joint(torso, -0.07, 0.28, -0.345); quiver.rotation.z = -0.5; quiver.rotation.x = -0.05;
    mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.46, 24), leather, quiver); for (const y of [-0.17, -0.02, 0.15]) mesh(new THREE.CylinderGeometry(0.0665 + y * 0.034, 0.0655 + y * 0.034, 0.022, 24, 1, true), black, quiver, 0, y, 0); for (let k = 0; k < 5; k++) mesh(new THREE.SphereGeometry(0.0055, 8, 6), brass, quiver, Math.sin(k * 1.257) * 0.0725, 0.15, Math.cos(k * 1.257) * 0.0725); mesh(new THREE.TorusGeometry(0.07, 0.012, 6, 12).rotateX(Math.PI / 2), cream, quiver, 0, 0.23, 0);
    this.quiver = [0, 1, 2, 3, 4].map(k => { const a = arrowMesh(); a.rotation.x = Math.PI / 2; a.position.set(Math.cos(k * 1.26) * 0.035, 0.5, Math.sin(k * 1.26) * 0.035); a.scale.setScalar(0.78); quiver.add(a); return a; }); bake(quiver);
    this.backBow = makeBow(); this.backBow.position.set(0.0, 0.26, -0.445); this.backBow.rotation.set(0, 0, 0.6); this.backBow.scale.z = 0.3; torso.add(this.backBow);
    this.rig = joint(g, 0, 1.4, 0); this.bow = makeBow(); this.rig.add(this.bow); this.nocked = arrowMesh(); this.bow.add(this.nocked);

    // The sail for gliding: a stretched leaf with wooden ribs.
    const sail = this.sail = joint(g, 0, 1.95, 0), P = [], I = [], W = 16, D = 6;
    for (let j = 0; j <= D; j++) for (let i = 0; i <= W; i++) { const u = i / W * 2 - 1, w = j / D; const chord = 0.95 * Math.sqrt(1 - Math.abs(u) ** 2.2 * 0.97); P.push(u * 1.55, 0.42 - u * u * 0.5 + Math.sin(w * Math.PI) * 0.12, 0.45 - u * u * 0.35 - w * chord); if (i < W && j < D) { const a = j * (W + 1) + i; I.push(a, a + W + 1, a + 1, a + 1, a + W + 1, a + W + 2); } }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); sg.setIndex(I); sg.computeVertexNormals();
    mesh(sg, toon({ color: '#e6d3a4', side: THREE.DoubleSide }, { vPars: 'varying vec3 vL;', vPos: 'vL=position; transformed.y+=sin(uTime*9.+position.x*4.)*.02;', fPars: 'varying vec3 vL;', fColor: 'float m=abs(vL.x); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.32,.29),smoothstep(.02,.0,abs(fract(m*1.6)-.5)-.17)*step(.3,m)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.38,.05,.02),smoothstep(1.2,1.25,m));' }), sail);
    mesh(tube([v3(-1.5, -0.05, 0.1), v3(-0.8, 0.27, 0.35), v3(0, 0.41, 0.45), v3(0.8, 0.27, 0.35), v3(1.5, -0.05, 0.1)], [0.018, 0.024, 0.028, 0.024, 0.018], 6), leather, sail);
    for (const s of [-1, 1]) mesh(tube([v3(s * 0.26, -0.02, 0.05), v3(s * 0.45, 0.38, 0.2)], [0.014, 0.014], 5), leather, sail);
    mesh(tube([v3(-0.32, -0.02, 0.05), v3(0.32, -0.02, 0.05)], [0.018, 0.018], 6), leather, sail);

    // The cloak: a small cloth simulation, points joined by springs.
    this.CW = 7; this.CH = 9; this.cp = []; this.cq = [];
    const cg = new THREE.BufferGeometry(), idx = [], n = this.CW * this.CH;
    for (let i = 0; i < n; i++) { this.cp.push(new V3()); this.cq.push(new V3()); }
    for (let j = 0; j < this.CH - 1; j++) for (let i = 0; i < this.CW - 1; i++) { const a = j * this.CW + i; idx.push(a, a + 1, a + this.CW, a + 1, a + this.CW + 1, a + this.CW); }
    cg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); cg.setIndex(idx);
    const uv = []; for (let j = 0; j < this.CH; j++) for (let i = 0; i < this.CW; i++) uv.push(i / (this.CW - 1), j / (this.CH - 1)); cg.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
    this.cloak = new THREE.Mesh(cg, toon({ color: '#9a4c3a', side: THREE.DoubleSide }, { uniforms: { uIndoor: indoor }, vPars: 'attribute vec2 aUv; varying vec2 vC;', vPos: 'vC=aUv;', fPars: 'varying vec2 vC; uniform float uIndoor;', relief: 'view',
      fColor: 'vec2 cu=vC*vec2(3.2,6.), cd=dFdx(cu), ce=dFdy(cu); vec4 cw=tx(cu,cd,ce,4.), cf=tx(vC*vec2(.8,.9),dFdx(vC)*.8,dFdy(vC)*.8,8.); diffuseColor.rgb*=mix(1.,cw.w*1.2,.55)*mix(1.,cf.w*1.2,.5); vec3 e0=dFdx(-vViewPosition), e1=dFdy(-vViewPosition), fn=normalize(vNormal), t0=cross(e1,fn), t1=cross(fn,e0), ta=t0*cd.x+t1*ce.x, tb=t0*cd.y+t1*ce.y; relief=(normalize(ta)*(cw.x*.5+cf.x*.6)+normalize(tb)*(cw.y*.5+cf.y*.6)); float ed=min(min(vC.x,1.-vC.x)*.8,1.-vC.y); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.62,.36),step(ed,.05)*step(.02,ed)); float zg=abs(fract(vC.x*7.)-.5)*.09; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.33,.30),step(abs(vC.y-.80-zg),.018)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,.74,.50),step(abs(ed-.058),.0035)*step(.4,fract((vC.x+vC.y)*46.)));',
      fLight: `${RIM} outgoingLight*=mix(1.,.42,uIndoor); outgoingLight+=diffuseColor.rgb*vec3(.25,.75,.68)*uIndoor*.5;` }));
    this.cloak.frustumCulled = false; this.cloak.castShadow = this.cloak.receiveShadow = true; scene.add(this.cloak);
    this.phase = 0; this.lean = 0; this.aimK = 0; this.air = 0; this.glideK = 0; this.moveK = 0; this.runK = 0; this.pace = this.oldPace = this.oldYaw = this.surge = this.bank = this.dip = 0; this.stood = true; this.t = 0; this.fresh = true;
    this.stepSound = null;
  }
  setQuiver(n) { this.quiver.forEach((a, i) => { a.visible = i < n; }); }
  show(on) { this.group.visible = this.cloak.visible = on; }

  // Turn a limb so it points along a direction given in the ranger's own space.
  point(part, dir, weight) {
    part.parent.getWorldQuaternion(q1); this.group.getWorldQuaternion(q2); q1.invert().multiply(q2);
    tmp.copy(dir).normalize().applyQuaternion(q1); q2.setFromUnitVectors(DOWN, tmp); part.quaternion.slerp(q2, weight);
  }

  update(dt, s) {
    this.t += dt;
    // Smooth out the measured speed, or tiny bumps in the ground would make the legs stutter.
    const speed = this.pace = damp(this.pace, s.speed, 14, dt), g = stride(speed), run = this.runK = damp(this.runK, smooth(5, 9, speed), 8, dt), mv = this.moveK = damp(this.moveK, smooth(0.1, 1.6, speed), 11, dt);
    const a = this.aimK = damp(this.aimK, s.aiming ? 1 : 0, 14, dt), air = this.air = damp(this.air, s.grounded ? 0 : 1, 12, dt), gl = this.glideK = damp(this.glideK, s.gliding ? 1 : 0, 12, dt);
    const before = this.phase; if (speed > 0.15) this.phase = (this.phase + dt * speed / g.length) % 1; const ph = this.phase, beat = ph * Math.PI * 2, idle = Math.sin(this.t * 1.8) * 0.02;
    if (s.grounded && speed > 0.6 && (ph < before || (before < 0.5 && ph >= 0.5))) this.stepSound?.(run);        // a foot just came down
    // Lean into speeding up, slowing down and turning.
    const push = dt > 0 ? clamp((speed - this.oldPace) / dt, -30, 30) : 0, turn = dt > 0 ? clamp(Math.atan2(Math.sin(s.yaw - this.oldYaw), Math.cos(s.yaw - this.oldYaw)) / dt, -6, 6) : 0; this.oldPace = speed; this.oldYaw = s.yaw;
    this.surge = damp(this.surge, push * 0.011, 7, dt); this.bank = damp(this.bank, -turn * speed * 0.0055 * (1 - a), 6, dt);
    // Knees soak up a landing.
    if (s.grounded && !this.stood) this.dip = clamp(-(this.fallSpeed || 0) * 0.018, 0.03, 0.24); this.stood = s.grounded; if (!s.grounded) this.fallSpeed = s.vy || 0; this.dip = damp(this.dip, 0, 7, dt);
    this.group.position.copy(s.pos); this.group.rotation.set(0, s.yaw, clamp(this.bank, -0.2, 0.2) * (1 - air));
    const fl = s.flail || 0; if (fl) { this.group.rotation.x = -fl * (0.75 + Math.sin(this.t * 1.7) * 0.22); this.group.rotation.z = fl * Math.sin(this.t * 1.3) * 0.28; this.group.rotation.y += fl * Math.sin(this.t * 0.8) * 0.5; }      // tipped back, falling out of control
    // Walking, the body rides highest as it passes over the planted foot. Running, that's where it sinks lowest.
    const mid = Math.cos((beat - g.planted * Math.PI) * 2), left = Math.cos(beat - g.planted * Math.PI), ground = (1 - air);
    this.hips.position.set(left * lerp(0.028, 0.012, g.run) * mv * ground, 0.925 - 0.036 * mv - 0.034 * mv * g.run - 0.02 * g.fast * mv + mid * lerp(0.018, -0.042, g.run) * mv * ground - a * 0.05 - this.dip + idle * 0.3, 0);
    this.hips.rotation.set(0.05 * run * (1 - a), -Math.cos(beat) * lerp(0.10, 0.20, g.run) * mv * (1 - a) - 0.5 * a, -left * lerp(0.045, 0.03, g.run) * mv * ground);
    const lean = (0.035 * mv + 0.10 * g.run * mv + 0.13 * run + this.surge) * (1 - a) - gl * 0.12 + this.dip * 0.9 + idle;
    this.torso.rotation.set(lean + mid * 0.018 * mv * (1 - a), Math.cos(beat - 0.15) * lerp(0.17, 0.34, g.run) * mv * (1 - a) - 0.72 * a, left * 0.05 * mv * (1 - a)); this.torso.scale.set(1 + idle * 0.4, 1, 1 + idle * 0.8);
    this.head.rotation.set(-lean * 0.85 * (1 - a) + a * -s.pitch * 0.5, -Math.cos(beat - 0.15) * lerp(0.07, 0.15, g.run) * mv * (1 - a) + 1.15 * a, -left * 0.012 * mv - this.bank * 0.6);      // eyes stay on the horizon

    // Legs. Feet travel along the direction of movement, which may be sideways or backwards while aiming.
    this.hips.updateMatrix(); mat.copy(this.hips.matrix).invert(); const fx = s.side ?? 0, fz = s.ahead ?? 1, sinY = Math.sin(s.yaw), cosY = Math.cos(s.yaw);
    const legs = (leg, k, sgn) => {
      step(ph + k, g, foot); const along = foot.z * mv, lift = foot.y * mv, wide = lerp(0.105, 0.055, g.run * mv) + a * 0.045, x = sgn * wide + along * fx, z = along * fz + (1 - mv) * sgn * (0.035 + a * 0.10);
      let floor = 0; if (s.grounded && !s.indoors) floor = clamp(heightAt(s.pos.x + x * cosY + z * sinY, s.pos.z - x * sinY + z * cosY) - s.pos.y, -0.22, 0.28);      // feet find the slope
      leg.floor = damp(leg.floor ?? 0, floor * (1 - air), 18, dt); tmp.set(x, 0.082 + lift + leg.floor, z).applyMatrix4(mat); reachLeg(tmp.x - sgn * 0.1, tmp.y + 0.05, tmp.z, 0.4, 0.4, bend);
      let up = bend.hip, lo = bend.knee; const flat = foot.pitch * mv * fz;
      up = lerp(up, sgn > 0 ? -0.80 : 0.22, air * (1 - gl)); lo = lerp(lo, sgn > 0 ? 1.15 : 0.75, air * (1 - gl)); up = lerp(up, 0.25 + Math.sin(this.t * 2.2 + k * 6) * 0.12, gl); lo = lerp(lo, 0.45, gl);
      leg.up.rotation.set(up, 0, lerp(bend.side, sgn * 0.04, air)); leg.lo.rotation.x = lo; leg.foot.rotation.x = lerp(clamp(flat - up - lo - this.hips.rotation.x, -0.9, 1.0), 0.45, air);
    };
    legs(this.legL, 0, 1); legs(this.legR, 0.5, -1);
    if (fl) [this.legL, this.legR].forEach((l, i) => { const w = this.t * 6.2 + i * 2.9; l.up.rotation.x = lerp(l.up.rotation.x, -0.55 + Math.sin(w) * 0.55, fl); l.up.rotation.z += fl * (i ? -0.22 : 0.22); l.lo.rotation.x = lerp(l.lo.rotation.x, 0.75 + Math.sin(w + 1.1) * 0.5, fl); });      // kicking
    // Push the skirt out in front of, and behind, whichever thigh is under it.
    this.expression(this.t);
    const sk = this.skirt, rest = this.skirtRest, uL = this.legL.up.rotation.x, uR = this.legR.up.rotation.x;
    for (let i = 0; i < sk.count; i++) {
      const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2] * 0.8, d = Math.max(0, -0.05 - y); if (!d) continue;
      // Lay the cloth along whichever thigh is under it, so it rides up with the knee instead of sticking out.
      const u = clamp(lerp(uR, uL, smooth(-0.05, 0.05, x)), -1.5, 1.2), edge = smooth(0.30, 0.21, Math.abs(x)), front = z >= 0, lift = front ? Math.max(0, -u) : Math.max(0, u), way = front ? 1 : -1;
      const tz = way * (Math.sin(lift) * d + 0.118 * Math.cos(lift)), ty = -0.05 - Math.cos(lift) * d + 0.118 * Math.sin(lift), k = edge * smooth(0, 0.12, lift);
      const nz = front ? Math.max(z, lerp(z, tz, k)) : Math.min(z, lerp(z, tz, k)); sk.setY(i, lerp(y, ty, k)); sk.setZ(i, nz / 0.8);
    }
    sk.needsUpdate = true;
    // Relight the new shape, and blend the first and last columns so no seam shows down the front.
    const sg = this.skirtGeo; sg.computeVertexNormals(); const sn2 = sg.attributes.normal, end = sk.count - 4;
    for (let k = 0; k < 4; k++) { tmp.fromBufferAttribute(sn2, k).add(dir.fromBufferAttribute(sn2, end + k)).normalize(); sn2.setXYZ(k, tmp.x, tmp.y, tmp.z); sn2.setXYZ(end + k, tmp.x, tmp.y, tmp.z); }
    const arms = (arm, k, sgn) => {
      // Each arm swings against its own leg, a touch late. Elbows fold when running, more as the hand comes forward.
      const f = Math.cos(beat + k - 0.22), swing = lerp(lerp(0.36, 0.60, g.run), 0.78, g.fast) * mv, fold = lerp(0.22, 1.45, g.run * mv);
      arm.up.rotation.set(-f * swing + g.run * mv * 0.08 - air * 0.5 * (1 - gl) - this.dip, 0, sgn * (0.12 + g.run * mv * 0.07 + air * 0.6 * (1 - gl) + idle)); arm.lo.rotation.set(-(fold + f * lerp(0.14, 0.38, g.run) * mv + 0.12 * (1 - mv)), 0, -sgn * g.run * mv * 0.22 * (0.5 + 0.5 * f));
    };
    arms(this.armL, Math.PI, 1); arms(this.armR, 0, -1);
    this.sail.visible = gl > 0.05; this.sail.scale.setScalar(0.2 + gl * 0.8); this.sail.rotation.set(0.12, 0, s.bank || 0);
    if (gl > 0.02) for (const [arm, x] of [[this.armL, 0.12], [this.armR, -0.12]]) { this.point(arm.up, dir.set(x, 1, 0.12), gl); this.group.updateMatrixWorld(); this.point(arm.lo, dir.set(x * 0.4, 1, 0), gl); }
    this.scarf.forEach((j, k) => { j.rotation.x = -0.05 - lean * 0.6 - Math.abs(Math.sin(this.t * (3 + mv * 5) + k)) * (0.02 + mv * 0.09); j.rotation.z = Math.sin(this.t * (2 + mv * 4) + k * 2) * (0.03 + mv * 0.06); });

    // Aiming: left arm holds the bow out, right hand draws the string to the cheek.
    this.bow.visible = a > 0.35; this.backBow.visible = !this.bow.visible; this.nocked.visible = s.hasArrow && s.draw > 0;
    if (a > 0.02) {
      const pull = s.draw, D = dir2.set(0, Math.sin(s.pitch), Math.cos(s.pitch));
      this.rig.position.set(0.05, 1.415, 0.1); this.rig.rotation.x = -s.pitch; this.bow.position.set(0, 0, 0.62); this.bow.rotation.z = -0.22;
      const n = this.bow.userData.pull(pull); this.nocked.position.copy(n);
      this.group.updateMatrixWorld(); this.point(this.armL.up, dir.set(0.02, D.y, D.z), a); this.group.updateMatrixWorld(); this.point(this.armL.lo, dir.set(0, D.y, D.z), a);
      this.group.updateMatrixWorld(); this.point(this.armR.up, dir.set(-0.55, 0.1 - D.y * 0.7, lerp(0.75, -0.55, pull)), a); this.group.updateMatrixWorld(); this.point(this.armR.lo, dir.set(lerp(0.4, 0.62, pull), 0.12 + D.y * 0.6, lerp(1, 0.75, pull)), a);
    }
    this.group.updateMatrixWorld();
    if (fl) [this.armL, this.armR].forEach((m, i) => { const w = this.t * 7.1 + i * 2.3; m.up.rotation.set(lerp(m.up.rotation.x, -1.55 + Math.sin(w) * 0.75, fl), 0, lerp(m.up.rotation.z, (i ? -1 : 1) * (0.85 + Math.cos(w) * 0.35), fl)); m.lo.rotation.x = lerp(m.lo.rotation.x, -0.55 + Math.sin(w + 1) * 0.4, fl); });      // clutching at the air
    this.drape(); this.cloth(dt, s);
  }

  // When an arm comes up, the mantle rides over it instead of letting it poke through.
  drape() {
    const a = this.mantle.attributes.position, rest = this.mantleRest; back2.copy(this.torso.matrixWorld).invert(); let any = false;
    const arms = [this.armL, this.armR].map((m, i) => { const A = drapes[i]; A.a.set(0, 0.02, 0).applyMatrix4(m.up.matrixWorld).applyMatrix4(back2); A.b.set(0, 0, 0).applyMatrix4(m.lo.matrixWorld).applyMatrix4(back2); A.up = smooth(0.30, 0.62, 1 + (A.b.y - A.a.y) / A.a.distanceTo(A.b)); any ||= A.up > 0; return A; });
    if (!any && !this.draped) return; this.draped = any;
    for (let i = 0; i < a.count; i++) {
      const x = rest[i * 3], y0 = rest[i * 3 + 1], z = rest[i * 3 + 2]; let y = y0;
      for (const A of arms) if (A.up > 0) { const dx = A.b.x - A.a.x, dz = A.b.z - A.a.z, wz = z - 0.004, t = clamp(((x - A.a.x) * dx + (wz - A.a.z) * dz) / (dx * dx + dz * dz + 1e-5), 0, 1), h = Math.hypot(x - A.a.x - dx * t, wz - A.a.z - dz * t), top = lerp(A.a.y, A.b.y, t) - 0.474 + (h < 0.05 ? 0.082 : 0.082 - (h - 0.05) * 1.5); y = Math.max(y, lerp(y0, top + (y0 + 0.0925) * 0.06, A.up)); }
      a.setY(i, y);
    }
    a.needsUpdate = true; this.mantle.computeVertexNormals();
  }
  // Keep the cape off everything solid: behind the back, outside the arms and legs, and under the quiver, bow and mantle.
  collide(s, m, inv) {
    const { CW, cp, cq } = this, W = this.group.matrixWorld, back = matT.copy(m).invert(), bow = this.backBow.visible;
    // Limbs as capsules, in the ranger's own space: [start, end, radius].
    const at = (o, x, y, z, v) => v.set(x, y, z).applyMatrix4(o.matrixWorld).applyMatrix4(inv); let n = 0;
    for (const a of [this.armL, this.armR]) { at(a.up, 0, 0, 0, limbs[n].a); at(a.lo, 0, 0, 0, limbs[n].b); limbs[n++].r = 0.092; at(a.lo, 0, 0, 0, limbs[n].a); at(a.lo, 0, -0.34, 0, limbs[n].b); limbs[n++].r = 0.098; }
    for (const l of [this.legL, this.legR]) { at(l.up, 0, 0, 0, limbs[n].a); at(l.lo, 0, 0, 0, limbs[n].b); limbs[n++].r = 0.118; at(l.lo, 0, 0, 0, limbs[n].a); at(l.foot, 0, -0.02, 0, limbs[n].b); limbs[n++].r = 0.108; }
    for (let k = CW; k < cp.length; k++) {
      const row = Math.floor(k / CW), p = tmp.copy(cp[k]).applyMatrix4(inv), lim = -0.165 - row * 0.008 - this.runK * row * 0.02; let hit = false;
      if (p.z > lim && Math.abs(p.x) < 0.5) { p.z = lim; hit = true; }
      for (const c of limbs) {
        dir.subVectors(c.b, c.a); const t = clamp(dir2.subVectors(p, c.a).dot(dir) / dir.lengthSq()); dir.multiplyScalar(t).add(c.a); const dx = p.x - dir.x, dy = p.y - dir.y, dz = p.z - dir.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < c.r * c.r) { p.z = dir.z - Math.sqrt(Math.max(0, c.r * c.r - dx * dx - dy * dy)); hit = true; }      // always slides off the back
      }
      if (s.grounded) p.y = clamp(p.y, 0.05, 1.44 - row * 0.05);
      p.applyMatrix4(W);
      // Now in the torso's space, where the gear doesn't move: each piece holds down the cloth beneath it.
      p.applyMatrix4(back); let hold = p.y > 0.37 ? -0.205 : -9;
      const qx = p.x + 0.07, qy = p.y - 0.28, across = Math.abs(qx * 0.8776 - qy * 0.4794), along = -qx * -0.4794 + qy * 0.8776; if (across < 0.135 && along > -0.33 && along < 0.40) hold = Math.max(hold, lerp(-0.252, -0.285, smooth(0.075, 0.135, across)));
      if (bow) { const bx = p.x, by = p.y - 0.26, off = Math.abs(bx * 0.8253 + by * 0.5646), up = -bx * 0.5646 + by * 0.8253; if (off < 0.10 && Math.abs(up) < 0.74) hold = Math.max(hold, -0.395); }
      if (p.z < hold) { p.z = hold; hit = true; }
      p.applyMatrix4(m); cp[k].copy(p); if (hit) cq[k].lerp(p, 0.35);                      // rub, so it settles instead of jittering
    }
  }
  cloth(dt, s) {
    const { CW, CH, cp, cq } = this, h = Math.min(dt, 1 / 30), wind = G.uWind.value, m = this.torso.matrixWorld, inv = mat.copy(this.group.matrixWorld).invert();
    const anchor = (i, out) => { const t = i / (CW - 1) * 2 - 1; return out.set(t * 0.2, 0.47 - t * t * 0.03, -0.1 - (1 - t * t) * 0.075).applyMatrix4(m); };
    if (this.fresh || cp[0].distanceToSquared(anchor(0, tmp)) > 9) { for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) { const p = cp[j * CW + i]; anchor(i, p); p.y -= j * 0.115; cq[j * CW + i].copy(p); } this.fresh = false; }
    for (let i = 0; i < cp.length; i++) {
      const p = cp[i], q = cq[i], row = Math.floor(i / CW); tmp.copy(p).sub(q).multiplyScalar(0.955); q.copy(p); p.add(tmp);
      p.y -= 7.5 * h * h; const g = Math.sin(this.t * 3.1 + row * 0.7 + i) * 0.6 + 0.8; p.x += 0.8 * g * wind * h * h * 1.6; p.z += 0.45 * g * wind * h * h * 1.6;
    }
    for (let it = 0; it < 5; it++) {
      for (let i = 0; i < CW; i++) anchor(i, cp[i]);
      const tie = (a, b, len) => { tmp.subVectors(b, a); const d = tmp.length() || 1e-4, f = (d - len) / d * 0.5; a.addScaledVector(tmp, f); b.addScaledVector(tmp, -f); };
      for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) { const k = j * CW + i, w = 0.068 + j * 0.011; if (i < CW - 1) tie(cp[k], cp[k + 1], w); if (j < CH - 1) tie(cp[k], cp[k + CW], 0.115); }
      this.collide(s, m, inv);
    }
    const a = this.cloak.geometry.attributes.position; cp.forEach((p, i) => a.setXYZ(i, p.x, p.y, p.z)); a.needsUpdate = true; this.cloak.geometry.computeVertexNormals();
  }
}
const foot = {}, bend = {}; const tmp = new V3(), dir = new V3(), dir2 = new V3(), q1 = new Q(), q2 = new Q(), mat = new THREE.Matrix4(), matT = new THREE.Matrix4(), back2 = new THREE.Matrix4(), drapes = [0, 1].map(() => ({ a: new V3(), b: new V3(), up: 0 })), limbs = [...Array(8)].map(() => ({ a: new V3(), b: new V3(), r: 0 }));

// ---------- THE WUMPUS ----------
// A sphere pushed into a new shape. f gets a point on the unit sphere and returns where it should go.
function shape(w, h, f) {
  const g = new THREE.SphereGeometry(1, w, h), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...f(p.getX(i), p.getY(i), p.getZ(i)));
  g.computeVertexNormals(); const n = g.attributes.normal, W = w + 1;      // smooth over the seam and the two poles
  for (let j = 0; j <= h; j++) { const a = j * W, b = a + w; tmp.fromBufferAttribute(n, a).add(dir.fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, tmp.x, tmp.y, tmp.z); n.setXYZ(b, tmp.x, tmp.y, tmp.z); }
  for (const j of [0, h]) { tmp.set(0, 0, 0); for (let i = 0; i < W; i++) tmp.add(dir.fromBufferAttribute(n, j * W + i)); tmp.normalize(); for (let i = 0; i < W; i++) n.setXYZ(j * W + i, tmp.x, tmp.y, tmp.z); }
  return g;
}
// A giant sasquatch, about five metres tall: hunched, crested, long in the arm and very big in the foot.
export class Wumpus {
  constructor(scene, coarse = false) {
    const g = this.group = new THREE.Group(); scene.add(g); g.visible = false;
    // Shell fur: 26 copies of a shape, each a little bigger, with only the hair tips drawn on the outer ones.
    const fur = (geom, len, color = '#67503f', trim = '1.', droop = 0.6) => {
      const shells = [], N = 26;
      for (let i = 0; i < N; i++) { const c = geom.clone(); c.setAttribute('aShell', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count).fill(i / (N - 1)), 1)); c.deleteAttribute('uv'); shells.push(c); }
      return toonFur(merge(shells), len, color, '#17110d', trim, droop, { uIndoor: indoor });
    };
    const LINED = { tex: [[L.leather, 1.5, 0.30, 0.40], [L.folds, 0.9, 0.35, 0.45]], shine: 0.14 }, hide = toon({ color: '#5a463c' }, { ...LINED, vPars: 'varying vec3 vL;', vPos: 'vL=position;', fPars: 'varying vec3 vL; uniform float uIndoor;', uniforms: { uIndoor: indoor },
      fColor: 'float mo=vnoise3(vL*7.), pore=vnoise3(vL*46.), crease=vnoise3(vL*vec3(9.,34.,9.)); diffuseColor.rgb*=mix(.62,1.22,mo)*(.86+.28*pore)*(.80+.30*smoothstep(.25,.6,crease));', fLight: 'outgoingLight*=mix(1.,.55,uIndoor); outgoingLight+=diffuseColor.rgb*vec3(.3,.8,.7)*uIndoor*.35;' }), dark = skin('#41322b', {}, LINED), nail = skin('#2a211c', {}, HORN), gum = skin('#6a2422', {}, { tex: [[L.leather, 2.4, 0.35, 0.4]], shine: 0.35 });

    const hips = this.hips = joint(g, 0, 2.3, 0), torso = this.torso = joint(hips, 0, 0, 0);
    const neck = this.neck = joint(torso, 0, 2.12, 0.42), head = this.head = joint(neck, 0, 0.42, 0.22);
    const fine = coarse ? 0.034 : 0.022; mesh(face(fine), hide, head);
    for (const s of [-1, 1]) {
      const eye = joint(head, s * 0.180, 0.036, 0.545); this.eyes = [...(this.eyes || []), eye];
      mesh(new THREE.SphereGeometry(0.076, 18, 14), skin('#150e0b', {}, METAL), eye);
      mesh(new THREE.SphereGeometry(0.041, 18, 12).scale(1, 1, 0.45), toon({ color: '#ffa62e' }, { fLight: 'outgoingLight=max(outgoingLight,vec3(.95,.40,.05));' }), eye, 0, 0, 0.062);
      mesh(new THREE.SphereGeometry(0.019, 12, 8).scale(1, 1.15, 0.5), skin('#0c0806'), eye, -s * 0.003, 0, 0.076); mesh(new THREE.SphereGeometry(0.0065, 6, 5), new THREE.MeshBasicMaterial({ color: '#fff3d6' }), eye, 0.013, 0.014, 0.084);
    }
    // Teeth: four incisors, two long canines, then premolars and molars going back along the jaw, set in gums.
    const enamel = toon({ color: '#ffffff' }, { vPars: 'attribute vec3 aTooth; varying vec3 vT,vL;', vPos: 'vT=aTooth; vL=position;', fPars: 'varying vec3 vT,vL; uniform float uIndoor;', uniforms: { uIndoor: indoor }, shine: 0.55, fColor: `
        float h=vT.x, sd=vT.y*17., grain=vnoise(vec2(vT.z*5.+sd,h*2.5)), fine=vnoise(vec2(vT.z*19.+sd,h*4.)), spot=vnoise3(vL*70.+sd);      // enamel yellows with age, stains brown at the gum and turns glassy at the edge
        vec3 c=mix(vec3(.58,.47,.28),vec3(.72,.645,.475),smoothstep(.15,.7,h)); c=mix(c,vec3(.30,.175,.070),smoothstep(.52,.02,h+(spot-.5)*.28)*.85); c=mix(c,vec3(.55,.42,.22),smoothstep(.55,.80,grain)*.45); c=mix(c,vec3(.66,.67,.62),smoothstep(.84,1.,h)*.6);
        float crack=smoothstep(.035,.0,abs(vnoise(vec2(vT.z*3.+sd*2.,h*1.6+sd))-.5))*smoothstep(.1,.35,h); c*=1.-.45*crack; c*=.86+.22*fine; diffuseColor.rgb=c;`,
      fLight: 'outgoingLight*=mix(1.,.6,uIndoor); outgoingLight+=diffuseColor.rgb*vec3(.3,.7,.65)*uIndoor*.25; outgoingLight*=mix(.45,1.,smoothstep(.0,.45,vT.x));' });
    const bite = (parent, lower) => { const { teeth, gums } = dentition(lower); mesh(teeth, enamel, parent); mesh(gums, gum, parent); }; bite(head, false);
    mesh(new THREE.SphereGeometry(1, 18, 12).scale(0.185, 0.075, 0.16), gum, head, 0, -0.300, 0.450);                              // roof of the mouth
    const jaw = this.jaw = joint(head, 0, -0.30, 0.16);
    mesh(mandible(fine), hide, jaw);
    bite(jaw, true); mesh(tongue(fine), skin('#8a3a36', {}, WET), jaw); mesh(new THREE.SphereGeometry(1, 16, 10).scale(0.165, 0.045, 0.19), gum, jaw, 0, -0.150, 0.27);
    jaw.add(fur(new THREE.SphereGeometry(1, 20, 14).scale(0.33, 0.14, 0.25).translate(0, -0.29, 0.22), 0.30, '#594536', '(1.-.85*smoothstep(-.25,-.14,position.y))', 0.9));   // beard

    // Long arms: shaggy to the wrist, bare leathery hands that hang past the knee.
    this.arms = [1, -1].map(s => {
      const up = joint(torso, s * 1.34, 1.72, 0.06);
      const lo = joint(up, 0, -1.28, 0);
      const hand = joint(lo, 0, -1.30, 0.02); mesh(palm(s, fine * 1.25), hide, hand);
      const digits = [-1.5, -0.5, 0.5, 1.5].map(k => { const f = joint(hand, 0, -0.27, k * 0.105); mesh(tube([v3(0, 0.04, 0), v3(0, -0.15, 0), v3(-s * 0.03, -0.30, 0), v3(-s * 0.09, -0.40, 0)], [0.062, 0.066, 0.056, 0.03], 8), hide, f); mesh(new THREE.SphereGeometry(1, 10, 8).scale(0.068, 0.058, 0.066), hide, f, -s * -0.006, -0.155, 0); mesh(new THREE.SphereGeometry(1, 8, 6).scale(0.03, 0.055, 0.036), nail, f, -s * 0.035, -0.375, 0); return f; });
      const thumb = joint(hand, -s * 0.03, -0.06, 0.20); thumb.rotation.x = -0.7; mesh(tube([v3(0, 0.02, 0), v3(0, -0.15, 0), v3(-s * 0.03, -0.27, 0)], [0.066, 0.064, 0.03], 8), hide, thumb);
      return { up, lo, hand, digits };
    });
    // Thick legs and the famous feet.
    this.legs = [1, -1].map(s => {
      const up = joint(hips, s * 0.56, -0.02, 0);
      const lo = joint(up, 0, -1.10, 0);
      const foot = joint(lo, 0, -1.02, 0.02); mesh(sole(s, fine * 1.35), hide, foot);
      for (let k = 0; k < 5; k++) { const r = 0.098 - k * 0.013; mesh(new THREE.SphereGeometry(1, 8, 6).scale(r * 0.62, r * 0.30, r * 0.55), nail, foot, -s * (0.215 - k * 0.112), -0.105 + (r - 0.06) * 0.4 + r * 0.72, 0.80 - k * k * 0.017 + r * 0.35); }
      return { up, lo, foot };
    });
    // The coat: one sculpted body that bends with the joints. His arms are held out while it is fitted.
    const [al, ar] = this.arms, [ll, lr] = this.legs, bones = [hips, torso, neck, head, al.up, al.lo, al.hand, ll.up, ll.lo, ll.foot, ar.up, ar.lo, ar.hand, lr.up, lr.lo, lr.foot]; al.up.rotation.z = SPREAD; ar.up.rotation.z = -SPREAD; g.updateMatrixWorld(true);
    const b = sculptBody(coarse), N = coarse ? 20 : 26, geom = new THREE.InstancedBufferGeometry(), f32 = (a, n) => new THREE.BufferAttribute(a, n); geom.setIndex(new THREE.BufferAttribute(b.idx, 1));
    for (const [k, a, n] of [['position', b.pos, 3], ['normal', b.nor, 3], ['aLen', b.len, 1], ['aFlow', b.flow, 3], ['aCoat', b.coat, 3], ['skinWeight', b.sw, 4]]) geom.setAttribute(k, f32(a, n)); geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(b.si, 4));
    geom.setAttribute('aShell', new THREE.InstancedBufferAttribute(new Float32Array(N).map((_, i) => i / (N - 1)), 1)); geom.instanceCount = N;
    const skeleton = new THREE.Skeleton(bones), wear = (geometry, material) => { const o = new THREE.SkinnedMesh(geometry, material); o.frustumCulled = false; g.add(o); o.updateMatrixWorld(true); o.bind(skeleton, o.matrixWorld); return o; };
    wear(geom, furMat({ color: '#66503f', dark: '#17110d', uniforms: { uIndoor: indoor }, coat: true })).receiveShadow = true;
    // Only one thin layer casts the shadow, or every shell would be drawn again for it.
    const cast = new THREE.BufferGeometry(); for (const k of ['normal', 'skinIndex', 'skinWeight']) cast.setAttribute(k, geom.attributes[k]); cast.setAttribute('position', f32(b.pos.map((v, i) => v + b.nor[i] * b.len[i / 3 | 0] * 0.55), 3)); cast.setIndex(geom.index); wear(cast, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })).castShadow = true;
    this.pos = g.position; this.yaw = 0; this.speed = 0; this.phase = 0; this.t = 0; this.dying = this.slope = this.tilt = 0; this.feet = [0, 1].map(() => ({ p: new V3(), pitch: 0 })); this.roar = 0; this.crouch = 0; this.low = 0; this.pace = 0; this.stomp = null;
  }
  // speed sets the stride, roar throws the arms wide, crouch folds him down for a cave mouth, dying (seconds) plays his collapse.
  update(dt) {
    if (!this.group.visible) return;
    this.t += dt; const roar = this.roar, low = this.low = damp(this.low, this.crouch, 5, dt), before = this.phase; const pace = this.pace = damp(this.pace, this.speed, 9, dt), g = stride(pace, 2.6), run = clamp(pace / 9), walk = clamp(pace / 2.5); if (pace > 0.15) this.phase = (this.phase + dt * pace / g.length) % 1;
    if (walk > 0.5 && !this.dying && (this.phase < before || (before < 0.5 && this.phase >= 0.5))) this.stomp?.(this.pos);      // a foot came down
    const ph = this.phase * Math.PI * 2, sn = -Math.cos(ph), left = Math.cos(ph - g.planted * Math.PI), mid = Math.cos((ph - g.planted * Math.PI) * 2), br = Math.sin(this.t * 1.7), still = 1 - walk;
    this.group.rotation.set(0, this.yaw, -left * 0.03 * walk, 'YXZ');
    this.hips.position.set(left * 0.11 * walk, 2.27 - 0.10 * walk - 0.16 * g.run * walk + mid * lerp(0.05, -0.12, g.run) * walk - low * 0.62, 0); this.hips.rotation.set(0, sn * 0.16 * walk, -left * 0.05 * walk);
    const lean = 0.15 + 0.12 * walk + 0.20 * run + low * 0.62 - roar * 0.34 + br * 0.015 * still;
    this.torso.rotation.set(lean, -sn * 0.26 * walk + Math.sin(this.t * 0.6) * 0.05 * still, -sn * 0.05 * walk); this.torso.scale.set(1 + br * 0.012, 1, 1 + br * 0.022 + roar * 0.05);
    this.neck.rotation.set(-lean * 0.62 - roar * 0.30, sn * 0.12 * walk + Math.sin(this.t * 0.47) * 0.16 * still * (1 - roar), 0);      // the head stays level while the body rolls
    this.jaw.rotation.x = 0.10 + roar * 0.62 + run * 0.10 + Math.max(0, br) * 0.02; const blink = Math.sin(this.t * 0.9) > 0.985 ? 0.12 : 1; this.eyes.forEach(e => { e.scale.y = blink; });
    this.hips.updateMatrix(); mat.copy(this.hips.matrix).invert();
    if (!this.dying) this.legs.forEach((l, i) => {
      const sgn = i ? -1 : 1; step(this.phase + i * 0.5, g, foot); const at = this.feet[i]; at.pitch = foot.pitch * walk * 0.8; tmp.copy(at.p.set(sgn * lerp(0.54, 0.34, g.run * walk), 0.17 + foot.y * walk, foot.z * walk + low * 0.12 + (1 - walk) * sgn * 0.10)).applyMatrix4(mat); reachLeg(tmp.x - sgn * 0.56, tmp.y + 0.02, tmp.z, 1.10, 1.02, bend);
      l.up.rotation.set(bend.hip, 0, bend.side); l.lo.rotation.x = bend.knee; l.foot.rotation.x = clamp(at.pitch - bend.hip - bend.knee, -0.9, 0.9);
    });
    this.arms.forEach((m, i) => {
      const s = i ? -1 : 1, f = Math.cos(ph + (i ? 0 : Math.PI) - 0.25), swing = (0.40 + 0.42 * run) * walk;
      m.up.rotation.set(-f * swing - lean * 0.75 - roar * 0.75, 0, s * (0.16 + br * 0.015 + roar * 1.05)); m.lo.rotation.set(-(0.22 + 0.30 * walk + 0.50 * run + Math.max(0, f) * 0.35 * walk + roar * 0.95), 0, 0);
      m.hand.rotation.set(0.1 - roar * 0.35, 0, 0); m.digits.forEach((d, k) => { d.rotation.set((k - 1.5) * roar * 0.16, 0, -s * (0.28 - roar * 0.35)); });
    });
    if (this.dying) this.collapse(dt, pace);
  }
  // Stagger, drop to the knees, sway, then pitch forward. The feet stay where they were planted and the knees are the hinge.
  collapse(dt, pace) {
    const T = this.dying, f = this.feet, d = pose(T), live = 1 - smooth(0, 0.5, T), mix = (o, x, y, z) => o.rotation.set(lerp(x, o.rotation.x, live), lerp(y, o.rotation.y, live), lerp(z, o.rotation.z, live));
    const knock = shudder(T - KNEES), thud = shudder(T - GROUND), flat = smooth(KNEES, GROUND, T);
    f.forEach((q, i) => { q.p.z -= pace * dt; q.p.y = damp(q.p.y, 0.17, 12, dt); const mid = (f[0].p.z + f[1].p.z) / 2; if (T > 0.85) q.p.z = damp(q.p.z, mid + (i ? -0.10 : 0.10), 3 * smooth(0.85, 1.2, T), dt); });
    // Lie along the slope, not through it.
    this.group.rotation.set(-this.slope * smooth(0.85, GROUND, T), this.yaw, this.tilt * smooth(0.85, GROUND, T), 'YXZ');
    const knee = (f[0].p.z + f[1].p.z) / 2 + 0.93, h = this.hips; h.position.set(lerp(0, h.position.x, live) + d.sway * 0.5, lerp(h.position.y, 0.34 + 1.10 * Math.cos(d.thigh) - knock * 0.06 + thud * 0.05, d.drop), lerp(0, knee + 1.10 * Math.sin(d.thigh), d.drop)); mix(h, 0, 0, 0);
    mix(this.torso, d.lean + knock * 0.10 - thud * 0.045, d.sway * 0.8, d.sway); mix(this.neck, d.nod + knock * 0.22 - thud * 0.06, d.turn, d.sway * -0.6);
    const out = smooth(GROUND + 0.3, GROUND + 1.6, T); this.torso.scale.set(1, 1, 1 - 0.05 * out); this.jaw.rotation.x = lerp(0.30 - 0.12 * out, this.jaw.rotation.x, live); const lid = lerp(1, 0.10, smooth(GROUND - 0.5, GROUND + 0.5, T)); this.eyes.forEach(e => { e.scale.y = lid; });
    h.updateMatrix(); mat.copy(h.matrix).invert();
    this.legs.forEach((l, i) => {
      const s = i ? -1 : 1, q = f[i], roll = smooth(0.8, KNEES, T), pitch = lerp(q.pitch * live, 1.15 + 0.25 * flat, roll);
      tmp.set(q.p.x, q.p.y + roll * 0.14, q.p.z).applyMatrix4(mat); reachLeg(tmp.x - s * 0.56, tmp.y + 0.02, tmp.z, 1.10, 1.02, bend);
      l.up.rotation.set(bend.hip, 0, bend.side); l.lo.rotation.x = bend.knee; l.foot.rotation.x = clamp(pitch - bend.hip - bend.knee, -0.9, 1.1);
    });
    this.arms.forEach((m, i) => { const s = i ? -1 : 1, [a, b, c] = i ? [d.armR, d.outR, d.bendR] : [d.armL, d.outL, d.bendL]; mix(m.up, -a + thud * 0.10, 0, s * b); mix(m.lo, -c - knock * 0.15, 0, 0); mix(m.hand, 0.1 - 0.2 * flat, 0, 0); });
  }
}
// The collapse as key poses. `fall` segments speed up like something dropping; the rest ease in and out.
const KNEES = 1.4, GROUND = 3.3, NAMES = ['drop', 'thigh', 'lean', 'nod', 'turn', 'sway', 'armL', 'outL', 'bendL', 'armR', 'outR', 'bendR'], KEYS = [
  // time, fall?  drop  thigh  lean   nod   turn   sway   left arm: up out bend   right arm
  [0.00, 0,       0.00, 0.00,  0.25, -0.10, 0.00,  0.00,  0.20, 0.25, 0.40,   0.50, 0.10, 1.00],
  [0.55, 0,       0.02, 0.00,  0.46,  0.22, 0.10,  0.05,  0.35, 0.40, 0.45,   0.95, -0.12, 1.75],      // clutches his chest
  [0.90, 0,       0.08, 0.00,  0.28, -0.12, 0.00, -0.05,  0.15, 0.50, 0.55,   0.95, -0.12, 1.75],
  [KNEES, 1,      1.00, 0.00,  0.34,  0.10, 0.00, -0.03,  0.40, 0.45, 0.40,   0.80, 0.00, 1.40],      // knees hit
  [1.80, 0,       1.00, 0.03,  0.62,  0.42, 0.05,  0.05,  0.62, 0.22, 0.25,   0.66, 0.16, 0.50],      // slumps
  [2.40, 0,       1.00, -0.06, 0.38, -0.16, 0.12, -0.04,  0.42, 0.20, 0.22,   0.42, 0.20, 0.25],      // lifts his head one last time
  [GROUND, 1,     1.00, 1.07,  1.42, -0.12, 0.50,  0.02,  2.20, 0.40, 0.45,   0.42, 0.45, 0.35],      // hits the ground
  [3.80, 0,       1.00, 1.07,  1.42, -0.06, 1.05,  0.02,  2.44, 0.50, 0.08,   0.17, 0.52, 0.12],
], now = {};
function pose(t) {
  let i = 1; while (i < KEYS.length - 1 && t > KEYS[i][0]) i++; const a = KEYS[i - 1], b = KEYS[i], u = clamp((t - a[0]) / (b[0] - a[0])), k = b[1] ? u ** 2.3 : u * u * (3 - 2 * u); NAMES.forEach((n, j) => { now[n] = lerp(a[j + 2], b[j + 2], k); }); return now;
}
const shudder = t => t < 0 ? 0 : Math.exp(-6 * t) * Math.sin(13 * t);      // a body's give and rebound after it hits
Wumpus.KNEES = KNEES; Wumpus.GROUND = GROUND;
function toonFur(geometry, len, color, dark, trim, droop, uniforms) {
  const m = new THREE.Mesh(geometry, furMat({ color, dark, uniforms, len, trim, droop })); m.receiveShadow = true; return m;
}
// coat: hair length, direction and pattern come from the mesh (his body). Otherwise they are the same all over (his beard).
function furMat({ color, dark, uniforms, len = 0.3, trim = '1.', droop = 0.6, coat, small }) {
  return toon({ color, alphaToCoverage: true }, {
    uniforms: { ...uniforms, uDark: { value: new THREE.Color(dark) } },
    vPars: `attribute float aShell; ${coat ? 'attribute float aLen; attribute vec3 aFlow,aCoat;' : small ? 'attribute float aTrim;' : ''} varying float vS; varying vec3 vP;`,
    vPos: coat ? `vS=aLen>.012?aShell:0.; vP=aCoat; float ln=aLen*(.74+.52*vnoise(aCoat.xy*2.3+aCoat.z*1.7));
      vec3 bend=aFlow*.78+vec3(sin(uTime*2.+position.x*2.)*.05,0.,sin(uTime*1.7+position.y*2.)*.05); transformed+=(normal*(1.-.25*aShell)+bend*aShell*aShell*1.35)*ln*aShell;`
      : small ? `vS=aTrim>.02?aShell:0.; vP=position.xzy*3.4; transformed+=(normal*.8+vec3(0.,-.15,-.75)*aShell)*aShell*aTrim*(.046+.026*vnoise(position.xz*30.)); ${small}`      // a bat's coat, combed back
      : `vS=aShell; vP=position; float ln=${len.toFixed(2)}*${trim}*(.72+.56*vnoise(position.xy*2.3+position.z*1.7));
      vec3 bend=vec3(sin(uTime*2.+position.x*2.)*.06,-${droop.toFixed(2)},sin(uTime*1.7+position.y*2.)*.05-.08); transformed+=(normal+bend*aShell*aShell*1.4)*ln*aShell;`,
    fPars: 'varying float vS; varying vec3 vP; uniform vec3 uDark; uniform float uIndoor;',
    // Each cell of a fine grid is one hair, or the undercoat between hairs. Hairs have their own length and taper to a point, neighbours lean
    // together into locks, and edges are part-transparent, so anti-aliasing smooths them instead of leaving a jagged outline.
    fColor: `float s=clamp(vS,0.,1.), lock=vnoise3(vP*vec3(5.,1.6,5.)), wave=vnoise3(vP*vec3(9.,3.2,9.)+7.); vec3 q=vP*vec3(74.,5.5,74.); q.xz+=(lock-.5)*vec2(9.,-7.)+(wave-.5)*(3.+s*3.);
      vec3 cell=floor(q); q.y+=h31(cell.xzx)*4.; cell.y=floor(q.y); float hh=h31(cell), h2=h31(cell+17.); vec2 o=fract(q.xz)-.5-(vec2(hh,h2)-.5)*.35;
      float len=.34+.36*hh+.34*lock, u=s/len, wide=.60*sqrt(max(0.,1.-u*u)), fw=length(fwidth(vP))*74.;
      float hair=smoothstep(wide+.5*min(fw,1.)+.04,wide-.5*min(fw,1.)-.04,length(o))*step(u,1.), blur=smoothstep(.92,.66,s/(.44+.40*lock)); float a=mix(hair,blur,smoothstep(.45,1.3,fw)); if(s<.03) a=1.;
      if(a<.10) discard; diffuseColor.a=a;
      float guard=step(.86,h2), root=smoothstep(.0,.85,s), streak=mix(.84+.34*hh,1.,smoothstep(.6,2.,fw)); vec3 tone=diffuseColor.rgb*mix(vec3(.74,.70,.68),vec3(1.34,1.26,1.14),smoothstep(.22,.80,lock*.7+wave*.3))*streak;
      tone=mix(tone,tone*vec3(1.45,1.38,1.25),guard*root*.6); tone*=mix(vec3(1.),vec3(1.20,1.12,.98),smoothstep(.55,1.,u)*.6); diffuseColor.rgb=mix(uDark,tone,root*.88+.12)*(.55+.45*smoothstep(.0,.35,s+lock*.25));`,
    // Hair shines in a band across its length, not in a spot.
    fLight: `vec3 hang=normalize(mat3(viewMatrix)*vec3(0.,-1.,0.)+normal*.55*vS), hv=normalize(normalize(vViewPosition)+mat3(viewMatrix)*uSun); float th=dot(hang,hv), sheen=pow(sqrt(max(0.,1.-th*th)),34.)*saturate(dot(normal,mat3(viewMatrix)*uSun)+.25);
      outgoingLight+=diffuseColor.rgb*uSunCol*sheen*.34*vS*smoothstep(.05,.5,dot(reflectedLight.directDiffuse,vec3(1.)));
      outgoingLight+=diffuseColor.rgb*uSunCol*pow(clamp(vS,0.,1.),3.)*pow(max(dot(normalize(vW-cameraPosition),uSun),0.),3.)*.6; outgoingLight*=mix(1.,.5,uIndoor); outgoingLight+=diffuseColor.rgb*vec3(.3,.8,.7)*uIndoor*.5;`,
  });
}

// ---------- BATS ----------
export class Bats {
  constructor(scene, coarse = false, n = 30) {
    this.mesh = new THREE.InstancedMesh(batShape(), toon({ color: '#ffffff', side: THREE.DoubleSide }, {
      vPars: 'attribute vec3 aPart; varying vec3 vPt,vL;', vPos: `vPt=aPart; vL=position; ${FLY}`, fPars: 'varying vec3 vPt,vL; uniform float uIndoor;', uniforms: { uIndoor: indoor },
      fColor: `float k=floor(vPt.x+.5); vec3 c=vec3(.10,.065,.055);
        if(k==1.){                                                                                                     // wing skin: fine wrinkles across the stretch, forked veins, darker by the bones
          float w=vnoise(vec2(vPt.z*34.+vnoise(vPt.yz*5.)*4.,vPt.y*3.)), a=vnoise3(vL*vec3(9.,3.,9.)+2.), b=vnoise3(vL*vec3(23.,3.,23.)+7.); float vein=max(smoothstep(.045,.0,abs(a-.5)),smoothstep(.05,.0,abs(b-.5))*.6);
          c=mix(vec3(.060,.042,.050),vec3(.135,.090,.088),w*.6+a*.4); c=mix(c,vec3(.105,.030,.028),vein*.65); c*=.70+.45*sin(3.1416*clamp(vPt.y,0.,1.)); }
        else if(k==2.) c=mix(vec3(.105,.070,.060),vec3(.185,.125,.105),vnoise3(vL*70.));
        else if(k==3.) c=vec3(.02,.012,.008); else if(k==4.) c=mix(vec3(.62,.54,.38),vec3(.22,.15,.09),vnoise3(vL*60.)*.5);
        else if(k==5.){ float rib=smoothstep(.25,.8,abs(fract(vPt.z*9.)-.5)*2.); c=mix(vec3(.150,.082,.076),vec3(.27,.145,.130),rib*.6)*(.75+.5*vnoise3(vL*50.)); }
        diffuseColor.rgb=c;`,
      // Light shines red-brown through thin skin, and the eyes catch it.
      fLight: `float kk=floor(vPt.x+.5); vec3 vv=normalize(vViewPosition), sn=normalize(mat3(viewMatrix)*uSun); float thru=pow(max(dot(-vv,sn),0.),2.)*.6+max(-dot(normal,sn),0.)*.35; if(kk==1.||kk==5.) outgoingLight+=vec3(.42,.115,.060)*uSunCol*thru*(1.-uIndoor*.8)*(kk==1.?.55:.9);
        outgoingLight+=diffuseColor.rgb*vec3(.35,.60,.62)*uIndoor*.55; float gl=pow(saturate(dot(normal,normalize(vv+vec3(.2,.7,.4)))),kk==3.?60.:18.); if(kk!=0.) outgoingLight+=vec3(.8,.85,.9)*gl*(kk==3.?1.6:kk==4.?.35:.05); if(kk==3.) outgoingLight+=vec3(1.5,.62,.10)*pow(saturate(dot(vv,normal)),5.)*.9;`,
    }), n);
    this.fur = new THREE.InstancedMesh(batFur(coarse ? 6 : 11), furMat({ color: '#7a5640', dark: '#20140e', uniforms: { uIndoor: indoor }, small: FLY }), n); this.fur.frustumCulled = false; this.fur.visible = false; this.fur.instanceMatrix = this.mesh.instanceMatrix; scene.add(this.fur);
    this.mesh.castShadow = true; this.mesh.frustumCulled = false; this.mesh.visible = false; scene.add(this.mesh);
    const r = rng(5); this.b = [...Array(n)].map(() => ({ p: new V3(), v: new V3(), a: r() * 6.28, r: 1 + r() * 1.5, h: r() * 2.6 - 1, w: 2 + r() * 2.5, s: 0.5 + r() * 0.4, dead: 0 }));
    this.d = new THREE.Object3D(); this.t = 0;
  }
  // Burst out from a point.
  start(at) { this.mesh.visible = this.fur.visible = true; for (const b of this.b) { b.p.copy(at).add(tmp.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2.5)); b.v.set(0, 0, 0); b.dead = 0; } }
  stop() { this.mesh.visible = this.fur.visible = false; }
  // Swarm around a point. scatter > 0 makes them fly apart and shrink away.
  update(dt, centre, tight = 1, scatter = 0, carry = null) {
    if (!this.mesh.visible) return;
    this.t += dt;
    this.b.forEach((b, i) => {
      if (carry) b.p.add(carry);
      b.a += b.w * dt; tmp.set(Math.cos(b.a) * b.r, b.h + Math.sin(b.a * 1.7) * 0.5, Math.sin(b.a) * b.r).multiplyScalar(tight * (1 + scatter * 7)).add(centre); tmp.y += scatter * 6;
      dir.subVectors(tmp, b.p); b.v.lerp(dir.multiplyScalar(6), 1 - Math.exp(-5 * dt)); b.p.addScaledVector(b.v, dt);
      this.d.position.copy(b.p); dir.copy(b.p).add(b.v); this.d.lookAt(dir); this.d.scale.setScalar(b.s * (1 - smooth(0.6, 1, scatter))); this.d.updateMatrix(); this.mesh.setMatrixAt(i, this.d.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------- PUFFS ----------
export class Puffs {
  constructor(scene, n = 420) {
    this.n = n; this.i = 0; this.vel = new Float32Array(n * 3); this.life = new Float32Array(n * 4);          // age, length, size, buoyancy
    const g = this.g = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['aCol', 4], ['aSize', 1]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * s), s));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: G,
      vertexShader: 'attribute vec4 aCol; attribute float aSize; varying vec4 vC; varying float vSeed; void main(){ vC=aCol; vSeed=float(gl_VertexID); vec4 v=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*v; gl_PointSize=min(aSize*620./max(.5,-v.z),260.); }',
      fragmentShader: `${NOISE} varying vec4 vC; varying float vSeed; void main(){ vec2 p=gl_PointCoord-.5; float d=length(p)*2.; float n=vfbm(gl_PointCoord*3.5+vSeed); float a=smoothstep(1.,.35,d+(n-.45)*.8)*vC.a; if(a<.01) discard; gl_FragColor=vec4(vC.rgb*(.75+n*.6),a); }` }));
    m.frustumCulled = false; m.renderOrder = 6; scene.add(m);
  }
  add(p, v, size, life, col, rise = 0) {
    const i = this.i = (this.i + 1) % this.n, a = this.g.attributes; a.position.setXYZ(i, p.x, p.y, p.z); this.vel.set([v.x, v.y, v.z], i * 3); this.life.set([0, life, size, rise], i * 4); a.aCol.setXYZW(i, ...col, col.length < 4 ? 0.8 : undefined);
  }
  burst(p, count, speed, size, life, col, rise = 0) { for (let i = 0; i < count; i++) { tmp.set(Math.random() - 0.5, Math.random() * 0.7, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8)); this.add(p, tmp, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.6), col, rise); } }
  update(dt) {
    const { position: p, aSize: s, aCol: c } = this.g.attributes;
    for (let i = 0; i < this.n; i++) {
      const L = i * 4, k = i * 3; if (this.life[L] >= this.life[L + 1]) { s.array[i] = 0; continue; }
      this.life[L] += dt; const t = this.life[L] / this.life[L + 1], f = Math.exp(-2.2 * dt);
      for (let a = 0; a < 3; a++) { this.vel[k + a] *= f; p.array[k + a] += this.vel[k + a] * dt; } this.vel[k + 1] += this.life[L + 3] * dt;
      s.array[i] = this.life[L + 2] * (0.5 + t * 1.3); c.array[L + 3] = 0.75 * (1 - t) * Math.min(1, t * 10);
    }
    p.needsUpdate = s.needsUpdate = c.needsUpdate = true;
  }
}
export { heightAt };
