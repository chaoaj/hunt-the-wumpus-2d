// The ranger: his body, clothes, cape, bow and sail, and everything that moves them.
// This folder needs only Three.js. See README.md for how to use him in another project.
import * as THREE from 'three';
import { G, toon, RIM } from './toon.js';
import { LAYER as L } from './textures.js';
import { clamp, damp, lerp, smooth } from './util.js';
import { CLOTH, KNIT, LEATHER, METAL, QUILT, WOOD, bake, indoor, joint, limb, merge, mesh, shape, skin, tube, v3 } from './shapes.js';
import { makeFace } from './face.js';
import { stride, step, reachLeg } from './gait.js';

const V3 = THREE.Vector3, Q = THREE.Quaternion, DOWN = new V3(0, -1, 0);

// ---------- ARROWS AND BOW ----------
let arrow;
export function arrowMesh() {
  arrow ||= (() => {
    const wood = skin('#d8c39a', {}, WOOD), tip = toon({ color: '#5ee0c8' }, { fLight: 'outgoingLight+=vec3(.12,.7,.6);' }), feather = skin('#d9573b', { side: THREE.DoubleSide });
    // A feather: low at the front, swept up and back, cut square behind.
    const vane = [[0.010, 0.185], [0.010, 0.02], [0.026, 0.135], [0.037, 0.075], [0.040, 0.03], [0.030, 0.012]], one = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(vane.flatMap(([x, z]) => [x, 0, z]), 3)); g.setIndex([0, 1, 2, 2, 1, 3, 3, 1, 4, 4, 1, 5]); g.computeVertexNormals(); return g; };
    return [[new THREE.CylinderGeometry(0.012, 0.012, 0.82, 6).rotateX(Math.PI / 2).translate(0, 0, 0.41), wood], [new THREE.ConeGeometry(0.034, 0.12, 6).rotateX(Math.PI / 2).translate(0, 0, 0.87), tip], [merge([0, 1, 2].map(k => one().rotateZ(k * 2.094))), feather]];
  })();
  const g = new THREE.Group(); for (const [geometry, material] of arrow) mesh(geometry, material, g); return g;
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
const STILL = {
  pos: new V3(), yaw: 0,             // where his feet are, and which way he faces (radians, 0 looks along +z)
  speed: 0,                          // metres a second. Walks at about 2 to 4, runs above 6
  ahead: 1, side: 0,                 // which way he is moving compared with the way he faces, for walking backwards or sideways
  grounded: true, vy: 0,             // on the ground? If not, how fast he is rising (+) or falling (-)
  gliding: false, bank: 0,           // hanging from the sail, and how far it tips
  aiming: false, pitch: 0, draw: 0, hasArrow: true,      // bow up, how high he aims, how far the string is back (0 to 1)
  indoors: false, flail: 0,          // flail: 0 to 1, falling out of control
};
export class Ranger {
  // ground: the height of the land at (x, z), so his feet find the slope. Leave it out for a flat floor.
  constructor(scene, { ground = () => 0 } = {}) {
    this.ground = ground;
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
      const foot = joint(lo, 0, -0.4, 0); mesh(shape(26, 18, (x, y, z) => { const t = (z + 1) / 2; return [x * (0.047 + 0.014 * Math.sin(t * 2.6)), Math.max(-0.052, y * lerp(0.066, 0.043, smooth(0.35, 0.8, t)) - 0.006), z * 0.140 + 0.069]; }), leather, foot);
      mesh(shape(26, 8, (x, y, z) => { const t = (z + 1) / 2; return [x * (0.052 + 0.014 * Math.sin(t * 2.6)), clamp(y * 0.05, -0.010, 0.010) - 0.054, z * 0.1464 + 0.0694]; }), black, foot); mesh(shape(20, 12, (x, y, z) => [x * 0.054, Math.max(-0.045, y * 0.038 - 0.008), z * 0.054 + 0.158]), worn, foot); bake(foot);
      return { up, lo, foot };
    };
    this.legL = leg(1); this.legR = leg(-1); bake(torso);

    // Quiver and bow are worn over the cape, so they sit clear of it.
    const quiver = this.quiverAt = joint(torso, -0.07, 0.28, -0.292); quiver.rotation.z = -0.5; quiver.rotation.x = -0.05;
    mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.46, 24), leather, quiver); for (const y of [-0.17, -0.02, 0.15]) mesh(new THREE.CylinderGeometry(0.0665 + y * 0.034, 0.0655 + y * 0.034, 0.022, 24, 1, true), black, quiver, 0, y, 0); for (let k = 0; k < 5; k++) mesh(new THREE.SphereGeometry(0.0055, 8, 6), brass, quiver, Math.sin(k * 1.257) * 0.0725, 0.15, Math.cos(k * 1.257) * 0.0725); mesh(new THREE.TorusGeometry(0.07, 0.012, 6, 12).rotateX(Math.PI / 2), cream, quiver, 0, 0.23, 0);
    this.quiver = [0, 1, 2, 3, 4].map(k => { const a = arrowMesh(); a.rotation.x = Math.PI / 2; a.position.set(Math.cos(k * 1.26) * 0.025, 0.5, Math.sin(k * 1.26) * 0.025); a.scale.setScalar(0.78); quiver.add(a); return a; });
    bake(quiver);
    // When it isn't in use, the bow is turned sideways and strapped along the quiver. Each strap is pulled tight around both,
    // so it follows whichever of the two sticks out further in each direction.
    this.straps = joint(quiver, 0, 0, 0); const GRIP = [-0.05, -0.108];
    for (const y of [-0.10, 0.07]) {
      const wide = 0.072 + (y > 0 ? 0.002 : -0.003), thick = 0.0335, loop = [...Array(33)].map((_, i) => { const t = i / 16 * Math.PI, c = Math.cos(t), z = Math.sin(t), out = c * GRIP[0] + z * GRIP[1] + thick > wide; return out ? v3(GRIP[0] + c * thick, 0, GRIP[1] + z * thick) : v3(c * wide, 0, z * wide); });
      mesh(tube(loop, Array(33).fill(0.005), 6), black, this.straps, 0, y, 0).scale.y = 2.6;
    }
    bake(this.straps);
    this.backBow = makeBow(); this.backBow.position.set(-0.05, -0.015, -0.108); this.backBow.rotation.y = -Math.PI / 2; quiver.add(this.backBow);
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
      fLight: `${RIM.replace('min(pow', '.4*min(pow')} outgoingLight*=mix(1.,.42,uIndoor); outgoingLight+=diffuseColor.rgb*vec3(.25,.75,.68)*uIndoor*.5;` }));
    this.cloak.frustumCulled = false; this.cloak.castShadow = this.cloak.receiveShadow = true; scene.add(this.cloak);
    // Buttons, buckles and stitches are too small for their shadows to show.
    g.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingSphere(); if (o.geometry.boundingSphere.radius < 0.045) o.castShadow = false; } });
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

  // Call this every frame. dt is seconds since the last one. s says what he is doing. Anything left out is taken from STILL.
  update(dt, s) {
    s = { ...STILL, ...s };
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
      step(ph + k, g, foot); const along = foot.z * mv, tilt = Math.max(0, foot.pitch * mv * fz), lift = Math.max(foot.y * mv, 0.214 * Math.sin(tilt) + 0.062 * Math.cos(tilt) - 0.082), wide = lerp(0.105, 0.055, g.run * mv) + a * 0.045, x = sgn * wide + along * fx, z = along * fz + (1 - mv) * sgn * (0.035 + a * 0.10);
      let floor = 0; if (s.grounded && !s.indoors) floor = clamp(this.ground(s.pos.x + x * cosY + z * sinY, s.pos.z - x * sinY + z * cosY) - s.pos.y, -0.22, 0.28);      // feet find the slope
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
    this.bow.visible = a > 0.35; this.backBow.visible = this.straps.visible = !this.bow.visible; this.nocked.visible = s.hasArrow && s.draw > 0;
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
      const qx = p.x + 0.07, qy = p.y - 0.28, across = Math.abs(qx * 0.8776 - qy * 0.4794), along = -qx * -0.4794 + qy * 0.8776; if (across < 0.135 && along > -0.33 && along < 0.40) hold = Math.max(hold, lerp(-0.202, -0.235, smooth(0.075, 0.135, across)));
      if (bow && across < 0.17 && Math.abs(along) < 0.74) hold = Math.max(hold, -0.315);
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
