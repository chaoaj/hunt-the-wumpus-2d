// Everyone who moves: the ranger, the wumpus, the bats, and the puffs of dust they kick up.
import * as THREE from 'three';
import { G, NOISE, toon, RIM } from './materials.js';
import { tube, merge } from './land.js';
import { clamp, damp, lerp, rng, smooth } from './util.js';
import { heightAt } from './world.js';

const V3 = THREE.Vector3, Q = THREE.Quaternion, DOWN = new V3(0, -1, 0);
const v3 = (x, y, z) => new V3(x, y, z);
export const indoor = { value: 0 };                       // 0 in the open, 1 deep in a cave: dims the ranger
const skin = (color, extra = {}) => toon({ color, ...extra }, {
  uniforms: { uIndoor: indoor }, fPars: 'uniform float uIndoor;',
  fLight: `${RIM} outgoingLight*=mix(1.,.42,uIndoor); outgoingLight+=diffuseColor.rgb*vec3(.25,.75,.68)*uIndoor*.55;`,
});
const mesh = (g, m, parent, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
const joint = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
const limb = (r1, r2, len) => tube([v3(0, r1 * 0.5, 0), v3(0, 0, 0), v3(0, -len * 0.5, 0), v3(0, -len, 0), v3(0, -len - r2 * 0.6, 0)], [r1 * 0.55, r1, (r1 + r2) * 0.52, r2, r2 * 0.4], 10);

// ---------- ARROWS AND BOW ----------
export function arrowMesh() {
  const g = new THREE.Group(), wood = skin('#d8c39a'), tip = toon({ color: '#5ee0c8' }, { fLight: 'outgoingLight+=vec3(.12,.7,.6);' }), feather = skin('#d9573b', { side: THREE.DoubleSide });
  mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.82, 6).rotateX(Math.PI / 2).translate(0, 0, 0.41), wood, g);
  mesh(new THREE.ConeGeometry(0.034, 0.12, 6).rotateX(Math.PI / 2).translate(0, 0, 0.87), tip, g);
  for (let k = 0; k < 3; k++) mesh(new THREE.PlaneGeometry(0.075, 0.17).translate(0.038, 0, 0).rotateX(Math.PI / 2).translate(0, 0, 0.1), feather, g).rotation.z = k * 2.094;
  return g;
}
function makeBow() {
  const g = new THREE.Group(), pts = [], rad = [];
  for (let i = 0; i <= 14; i++) { const t = i / 7 - 1; pts.push(v3(0, t * 0.66, -0.26 * t * t + 0.09 * Math.max(0, Math.abs(t) - 0.75) * 4)); rad.push(0.024 - Math.abs(t) * 0.012); }
  mesh(tube(pts, rad, 7), skin('#7b4a28'), g); mesh(tube([v3(0, -0.09, 0), v3(0, 0.09, 0)], [0.031, 0.031], 8), skin('#2f9d92'), g);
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
    const tunic = skin('#b98a4a'), dark = skin('#3d4654'), leather = skin('#6a452b'), face = skin('#c98d66'), hood = skin('#8f4534', { side: THREE.DoubleSide }), teal = skin('#2f9d92'), cream = skin('#ead9b5');
    const hips = this.hips = joint(g, 0, 0.93, 0);
    const lathe = (p, m, parent, y = 0) => mesh(new THREE.LatheGeometry(p.map(a => new THREE.Vector2(...a)), 16), m, parent, 0, y);
    // Listed from the hem up, so the faces point outward. Two-sided, so the inside shows when the legs lift it.
    const skirt = lathe([[0.275, -0.26], [0.235, -0.14], [0.2, 0], [0.17, 0.08]], skin('#b98a4a', { side: THREE.DoubleSide }), hips); skirt.scale.z = 0.8;
    this.skirtGeo = skirt.geometry; this.skirt = skirt.geometry.attributes.position; this.skirtRest = this.skirt.array.slice();
    const torso = this.torso = joint(hips, 0, 0.04, 0);
    lathe([[0, 0], [0.17, 0], [0.165, 0.1], [0.2, 0.3], [0.215, 0.42], [0.16, 0.51], [0.08, 0.55], [0, 0.56]], tunic, torso).scale.z = 0.72;
    lathe([[0.18, 0], [0.19, 0.03], [0.18, 0.065]], leather, torso, -0.01).scale.z = 0.8;
    mesh(new THREE.BoxGeometry(0.07, 0.07, 0.03), cream, torso, 0, 0.02, 0.145);
    const strap = mesh(tube([v3(0.17, 0.44, 0.06), v3(0.02, 0.28, 0.165), v3(-0.16, 0.08, 0.09)], [0.022, 0.022, 0.022], 6), leather, torso); strap.scale.z = 0.95;
    mesh(new THREE.TorusGeometry(0.115, 0.05, 8, 16).rotateX(Math.PI / 2 - 0.15), teal, torso, 0, 0.53, 0.01);
    this.scarf = [0, 1].map(k => { const j = joint(torso, 0.05 - k * 0.07, 0.52, -0.1); mesh(new THREE.BoxGeometry(0.07, 0.42 - k * 0.1, 0.016).translate(0, -0.2, 0), teal, j); return j; });

    const head = this.head = joint(torso, 0, 0.6, 0.005);
    mesh(new THREE.SphereGeometry(0.135, 18, 14).scale(0.95, 1.08, 1), face, head, 0, 0.12, 0.01);
    for (const s of [-1, 1]) { mesh(new THREE.SphereGeometry(0.017, 8, 6).scale(1, 1.5, 0.5), skin('#1d1712'), head, s * 0.05, 0.13, 0.142); }
    mesh(new THREE.ConeGeometry(0.016, 0.04, 6).rotateX(1.9), face, head, 0, 0.098, 0.152);
    mesh(new THREE.SphereGeometry(0.143, 16, 10, 0, 6.3, 0, 1.15).rotateX(0.35), skin('#2b1a12'), head, 0, 0.135, 0.018);
    // hood: a sphere with the face side cut away, drawn out to a soft point behind
    const hg = new THREE.SphereGeometry(0.185, 22, 16, 1.57 + 1.08, 6.283 - 2.16, 0, 2.35), hp = hg.attributes.position;
    for (let i = 0; i < hp.count; i++) { const x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i), b = smooth(0.06, -0.185, z), k = smooth(0.02, 0.18, y); hp.setXYZ(i, x * (1 - b * 0.3) * (1 - k * 0.12), y + k * 0.035 + b * k * 0.05 - b * (1 - k) * 0.03 + Math.sin(z * 46 + y * 18) * 0.0035 * (1 + b), z - b * (0.05 + 0.13 * k)); }
    hg.computeVertexNormals(); mesh(hg, hood, head, 0, 0.13, -0.03);
    const rim = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * 5.0 - 2.5; rim.push(v3(Math.sin(a) * 0.152, 0.13 + Math.cos(a) * 0.168, 0.062 + Math.cos(a) * 0.012)); }
    mesh(tube(rim, rim.map(() => 0.013), 6), cream, head);
    mesh(new THREE.CylinderGeometry(0.1, 0.27, 0.16, 18, 1, true), hood, torso, 0, 0.5, -0.01).scale.z = 0.8;

    const arm = s => {
      const up = joint(torso, s * 0.215, 0.43, 0); mesh(limb(0.066, 0.052, 0.27), tunic, up);
      const lo = joint(up, 0, -0.27, 0); mesh(limb(0.05, 0.042, 0.24), leather, lo); mesh(new THREE.SphereGeometry(0.05, 10, 8).scale(0.8, 1.1, 1), face, lo, 0, -0.3, 0);
      return { up, lo };
    };
    this.armL = arm(1); this.armR = arm(-1);
    const leg = s => {
      const up = joint(hips, s * 0.1, -0.05, 0); mesh(limb(0.095, 0.07, 0.4), dark, up);
      const lo = joint(up, 0, -0.4, 0); mesh(limb(0.072, 0.056, 0.38), leather, lo);
      mesh(new THREE.CylinderGeometry(0.082, 0.07, 0.07, 10), cream, lo, 0, -0.06, 0);
      mesh(new THREE.SphereGeometry(0.075, 10, 8).scale(0.85, 0.75, 1.55), leather, lo, 0, -0.4, 0.045);
      return { up, lo };
    };
    this.legL = leg(1); this.legR = leg(-1);

    const quiver = joint(torso, -0.1, 0.3, -0.2); quiver.rotation.z = -0.5; quiver.rotation.x = 0.12;
    mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.46, 10), leather, quiver); mesh(new THREE.TorusGeometry(0.07, 0.012, 6, 12).rotateX(Math.PI / 2), cream, quiver, 0, 0.23, 0);
    this.quiver = [0, 1, 2, 3, 4].map(k => { const a = arrowMesh(); a.rotation.x = Math.PI / 2; a.position.set(Math.cos(k * 1.26) * 0.035, 0.5, Math.sin(k * 1.26) * 0.035); a.scale.setScalar(0.78); quiver.add(a); return a; });
    this.backBow = makeBow(); this.backBow.position.set(0.04, 0.24, -0.27); this.backBow.rotation.set(0.1, Math.PI, 0.6); torso.add(this.backBow);
    this.rig = joint(g, 0, 1.4, 0); this.bow = makeBow(); this.rig.add(this.bow); this.nocked = arrowMesh(); this.bow.add(this.nocked);

    // The sail for gliding: a stretched leaf with wooden ribs.
    const sail = this.sail = joint(g, 0, 2.05, 0), P = [], I = [], W = 16, D = 6;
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
    this.cloak = new THREE.Mesh(cg, toon({ color: '#8f4534', side: THREE.DoubleSide }, { uniforms: { uIndoor: indoor }, vPars: 'attribute vec2 aUv; varying vec2 vC;', vPos: 'vC=aUv;', fPars: 'varying vec2 vC; uniform float uIndoor;',
      fColor: 'float ed=min(min(vC.x,1.-vC.x)*.8,1.-vC.y); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.62,.36),step(ed,.05)*step(.02,ed)); float zg=abs(fract(vC.x*7.)-.5)*.09; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.33,.30),step(abs(vC.y-.80-zg),.018));',
      fLight: `${RIM} outgoingLight*=mix(1.,.42,uIndoor); outgoingLight+=diffuseColor.rgb*vec3(.25,.75,.68)*uIndoor*.5;` }));
    this.cloak.frustumCulled = false; this.cloak.castShadow = this.cloak.receiveShadow = true; scene.add(this.cloak);
    this.phase = 0; this.lean = 0; this.aimK = 0; this.air = 0; this.glideK = 0; this.moveK = 0; this.runK = 0; this.t = 0; this.fresh = true;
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
    const speed = s.speed, run = this.runK = damp(this.runK, smooth(5, 9, speed), 8, dt), mv = this.moveK = damp(this.moveK, clamp(speed / 4), 12, dt);
    const a = this.aimK = damp(this.aimK, s.aiming ? 1 : 0, 14, dt), air = this.air = damp(this.air, s.grounded ? 0 : 1, 12, dt), gl = this.glideK = damp(this.glideK, s.gliding ? 1 : 0, 12, dt);
    const before = this.phase; this.phase += dt * (speed > 0.2 ? 3.2 + speed * 1.02 : 0);
    if (s.grounded && speed > 0.6 && Math.floor(before / Math.PI) !== Math.floor(this.phase / Math.PI)) this.stepSound?.(run);
    const ph = this.phase, sn = Math.sin(ph), cs = Math.cos(ph), swing = (0.55 + run * 0.4) * mv, idle = Math.sin(this.t * 1.8) * 0.02;
    this.group.position.copy(s.pos); this.group.rotation.y = s.yaw;
    this.hips.position.y = 0.93 + Math.abs(cs) * 0.055 * mv - 0.05 * mv * run - a * 0.05 + idle * 0.3;
    this.hips.rotation.set(0, sn * 0.12 * mv * (1 - a) - 0.5 * a, 0);
    this.torso.rotation.set((0.06 * mv + 0.2 * run) * (1 - a) - gl * 0.12 + idle, -sn * 0.2 * mv * (1 - a) - 0.72 * a, 0);
    this.head.rotation.set(-(0.04 * mv + 0.14 * run) * (1 - a) + a * -s.pitch * 0.5, sn * 0.08 * mv * (1 - a) + 1.15 * a, 0);
    const legs = (leg, k, sgn) => {
      const f = Math.sin(ph + k), kn = Math.max(0, Math.cos(ph + k));
      let up = -f * swing, lo = kn * (0.6 + run * 0.75) * mv + 0.05;
      up = lerp(up, sgn > 0 ? -0.75 : 0.15, air * (1 - gl)); lo = lerp(lo, sgn > 0 ? 1.1 : 0.55, air * (1 - gl));
      up = lerp(up, 0.25 + Math.sin(this.t * 2.2 + k) * 0.12, gl); lo = lerp(lo, 0.45, gl);
      leg.up.rotation.set(up, 0, sgn * (0.03 + a * 0.12)); leg.lo.rotation.x = lo;
    };
    legs(this.legL, 0, 1); legs(this.legR, Math.PI, -1);
    // Push the skirt out in front of, and behind, whichever thigh is under it.
    const sk = this.skirt, rest = this.skirtRest, uL = this.legL.up.rotation.x, uR = this.legR.up.rotation.x;
    for (let i = 0; i < sk.count; i++) {
      const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2] * 0.8, d = Math.max(0, -0.05 - y); if (!d) continue;
      const u = lerp(uR, uL, smooth(-0.06, 0.06, x)), edge = smooth(0.285, 0.2, Math.abs(x)), thigh = -Math.tan(u) * d * edge, room = 0.11 / Math.cos(u) * edge;
      sk.setZ(i, (z >= 0 ? Math.max(z, thigh + room) : Math.min(z, thigh - room)) / 0.8);
    }
    sk.needsUpdate = true;
    // Relight the new shape, and blend the first and last columns so no seam shows down the front.
    const sg = this.skirtGeo; sg.computeVertexNormals(); const sn2 = sg.attributes.normal, end = sk.count - 4;
    for (let k = 0; k < 4; k++) { tmp.fromBufferAttribute(sn2, k).add(dir.fromBufferAttribute(sn2, end + k)).normalize(); sn2.setXYZ(k, tmp.x, tmp.y, tmp.z); sn2.setXYZ(end + k, tmp.x, tmp.y, tmp.z); }
    const arms = (arm, k, sgn) => {
      const f = Math.sin(ph + k);
      arm.up.rotation.set(-f * swing * 0.9 - air * 0.5 * (1 - gl), 0, sgn * (0.13 + run * 0.1 + air * 0.6 * (1 - gl) + idle)); arm.lo.rotation.set(-(0.18 + mv * 0.35 + run * 0.9 + Math.max(0, f) * 0.3 * mv), 0, 0);
    };
    arms(this.armL, Math.PI, 1); arms(this.armR, 0, -1);
    this.sail.visible = gl > 0.05; this.sail.scale.setScalar(0.2 + gl * 0.8); this.sail.rotation.set(0.12, 0, s.bank || 0);
    if (gl > 0.02) for (const [arm, x] of [[this.armL, 0.12], [this.armR, -0.12]]) { this.point(arm.up, dir.set(x, 1, 0.12), gl); this.group.updateMatrixWorld(); this.point(arm.lo, dir.set(x * 0.4, 1, 0), gl); }
    this.scarf.forEach((j, k) => { j.rotation.x = 0.25 + mv * 0.5 + run * 0.55 + gl * 0.5 + Math.sin(this.t * (6 + mv * 6) + k) * (0.06 + mv * 0.14); j.rotation.z = Math.sin(this.t * 5 + k * 2) * 0.08; });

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
    this.cloth(dt, s);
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
      for (let k = CW; k < cp.length; k++) {                       // keep it behind the back and above the ground
        const row = Math.floor(k / CW); tmp.copy(cp[k]).applyMatrix4(inv); const lim = -0.15 - row * 0.008 - this.runK * row * 0.02;
        if (tmp.z > lim && Math.abs(tmp.x) < 0.5) { tmp.z = lim; cp[k].copy(tmp.applyMatrix4(this.group.matrixWorld)); }
        if (s.grounded) cp[k].y = clamp(cp[k].y, s.pos.y + 0.05, s.pos.y + 1.44 - row * 0.05);
      }
    }
    const a = this.cloak.geometry.attributes.position; cp.forEach((p, i) => a.setXYZ(i, p.x, p.y, p.z)); a.needsUpdate = true; this.cloak.geometry.computeVertexNormals();
  }
}
const tmp = new V3(), dir = new V3(), dir2 = new V3(), q1 = new Q(), q2 = new Q(), mat = new THREE.Matrix4();

// ---------- THE WUMPUS ----------
export class Wumpus {
  constructor(scene) {
    const g = this.group = new THREE.Group(); scene.add(g); g.visible = false;
    const body = this.body = joint(g, 0, 2.15, 0), inU = { uIndoor: indoor };
    // Shell fur: 20 copies of the body, each a little bigger, with only the hair tips drawn on the outer ones.
    const fur = (geom, len, color, dark, face) => {
      const src = geom.index ? geom : geom, shells = [], N = 20;
      for (let i = 0; i < N; i++) { const c = src.clone(); c.setAttribute('aShell', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count).fill(i / (N - 1)), 1)); c.deleteAttribute('uv'); shells.push(c); }
      return toonFur(merge(shells), len, color, dark, face, inU);
    };
    const ball = new THREE.SphereGeometry(1.75, 48, 34); ball.scale(1.08, 1, 1);
    body.add(fur(ball, 0.75, '#98503a', '#3a140d', true));
    const horn = skin('#e8d8b4'), black = skin('#17100d'), white = toon({ color: '#fff7dc' }, { fLight: 'outgoingLight=max(outgoingLight,vec3(1.,.86,.45)*.85);' }), sucker = skin('#d98a7a'), gum = skin('#5a1512');
    for (const s of [-1, 1]) {
      mesh(new THREE.SphereGeometry(0.42, 18, 14), white, body, s * 0.62, 0.5, 1.62); mesh(new THREE.SphereGeometry(0.19, 12, 10), black, body, s * 0.56, 0.47, 1.93);
      const lid = mesh(new THREE.SphereGeometry(0.47, 16, 8, 0, 6.3, 0, 1.25), skin('#6e2616'), body, s * 0.62, 0.52, 1.6); lid.rotation.set(0.35, 0, s * 0.42);
      mesh(tube([v3(s * 0.95, 1.2, 0.3), v3(s * 1.5, 1.75, 0.35), v3(s * 1.75, 2.35, 0.6), v3(s * 1.55, 2.85, 0.95)], [0.32, 0.25, 0.16, 0.02], 10), horn, body);
    }
    this.jaw = joint(body, 0, -0.35, 1.2);
    const mouth = mesh(new THREE.SphereGeometry(0.95, 20, 14).scale(1.12, 0.52, 0.72), gum, this.jaw, 0, 0, 0.12); mouth.castShadow = false;
    const tooth = (x, y, h, up) => { const t = mesh(new THREE.ConeGeometry(0.11, h, 7), horn, this.jaw, x, y, 0.8 - x * x * 0.42); if (!up) t.rotation.x = Math.PI; };
    for (let i = -3; i <= 3; i++) { tooth(i * 0.27, 0.27 - Math.abs(i) * 0.035, 0.34 + (Math.abs(i) === 2 ? 0.2 : 0), false); if (i % 2) tooth(i * 0.24, -0.3 + Math.abs(i) * 0.03, 0.3, true); }
    const armG = new THREE.CapsuleGeometry(0.4, 1.15, 6, 16).translate(0, -0.65, 0), legG = new THREE.CapsuleGeometry(0.48, 0.6, 6, 16).translate(0, -0.4, 0);
    const paw = new THREE.SphereGeometry(0.42, 14, 10).scale(1, 0.8, 1.15), claw = new THREE.ConeGeometry(0.09, 0.38, 6).rotateX(Math.PI * 0.62);
    this.arms = [1, -1].map(s => { const j = joint(body, s * 1.62, 0.15, 0.25); j.add(fur(armG, 0.34, '#98503a', '#3a140d')); mesh(paw, skin('#6e2616'), j, 0, -1.55, 0.05); for (let k = -1; k <= 1; k++) mesh(claw, horn, j, k * 0.22, -1.72, 0.42); return j; });
    this.legs = [1, -1].map(s => { const j = joint(g, s * 0.85, 1.05, 0); j.add(fur(legG, 0.3, '#80422f', '#3a140d'));
      const f = joint(j, 0, -0.95, 0.16); mesh(new THREE.CylinderGeometry(0.46, 0.66, 0.22, 16), sucker, f); for (let k = 0; k < 7; k++) mesh(new THREE.TorusGeometry(0.13, 0.05, 6, 10).rotateX(Math.PI / 2), sucker, f, Math.cos(k * 0.9) * 0.5, -0.08, Math.sin(k * 0.9) * 0.5); return j; });
    this.pos = g.position; this.yaw = 0; this.speed = 0; this.phase = 0; this.t = 0; this.fall = 0; this.roar = 0; this.stomp = null;
  }
  update(dt) {
    if (!this.group.visible) return;
    this.t += dt; const run = clamp(this.speed / 7), before = this.phase; this.phase += dt * (2 + this.speed * 0.95);
    if (run > 0.3 && Math.floor(before / Math.PI) !== Math.floor(this.phase / Math.PI)) this.stomp?.(this.pos);
    const sn = Math.sin(this.phase), hop = Math.abs(Math.cos(this.phase)) * 0.5 * run, br = Math.sin(this.t * 2.1);
    this.pos.y += this.fall * 1.5;
    this.group.rotation.set(-this.fall * 1.45, this.yaw, Math.sin(this.phase) * 0.06 * run, 'YXZ');
    this.body.position.y = 2.15 + hop + br * 0.05; this.body.rotation.x = 0.2 * run - this.roar * 0.35; this.body.scale.set(1 + br * 0.012, 1 - br * 0.012 + hop * 0.1, 1 + br * 0.012);
    this.jaw.rotation.x = 0.1 + this.roar * 0.55 + run * 0.12; this.jaw.scale.y = 1 + this.roar * 0.7;
    this.legs.forEach((l, i) => { l.rotation.x = (i ? sn : -sn) * 0.85 * run; l.position.y = 1.05 + Math.max(0, (i ? -sn : sn)) * 0.35 * run; });
    this.arms.forEach((a, i) => { a.rotation.set((i ? -sn : sn) * 0.9 * run - this.roar * 2.1, 0, (i ? -1 : 1) * (0.25 + this.roar * 0.55 + br * 0.04)); });
  }
}
function toonFur(geometry, len, color, dark, face, uniforms) {
  const m = new THREE.Mesh(geometry, toon({ color }, {
    uniforms: { ...uniforms, uDark: { value: new THREE.Color(dark) } },
    vPars: 'attribute float aShell; varying float vS; varying vec3 vP;',
    vPos: `vS=aShell; vP=position; float ln=${len.toFixed(2)}${face ? '*(1.-.93*smoothstep(1.0,1.45,position.z)*smoothstep(-1.15,-.7,position.y)*smoothstep(1.15,.85,position.y))' : ''};
      vec3 bend=vec3(sin(uTime*2.+position.x*2.)*.06,-.55,sin(uTime*1.7+position.y*2.)*.05-.1); transformed+=(normal+bend*aShell*aShell)*ln*aShell;`,
    fPars: 'varying float vS; varying vec3 vP; uniform vec3 uDark; uniform float uIndoor;',
    fColor: `vec3 q=vP*17.; vec3 cell=floor(q); float hh=h31(cell); float clump=vnoise3(vP*3.2); float d=length(fract(q)-.5);
      if(vS>.02&&(hh*.75+clump*.45<vS||d>.72*(1.-vS*.6))) discard; diffuseColor.rgb=mix(uDark,diffuseColor.rgb*(.75+.6*clump),pow(vS,.7)*.9+.1);`,
    fLight: 'outgoingLight+=diffuseColor.rgb*uSunCol*pow(vS,3.)*pow(max(dot(normalize(vW-cameraPosition),uSun),0.),3.)*.6; outgoingLight*=mix(1.,.5,uIndoor); outgoingLight+=diffuseColor.rgb*vec3(.3,.8,.7)*uIndoor*.5;',
  }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

// ---------- BATS ----------
export class Bats {
  constructor(scene, n = 30) {
    const body = new THREE.SphereGeometry(0.17, 10, 8).scale(1, 1, 1.35), ear = s => new THREE.ConeGeometry(0.055, 0.2, 5).translate(s * 0.09, 0.2, 0.12), parts = [body, ear(1), ear(-1)];
    for (const s of [1, -1]) {
      const p = [[0.1, 0, 0.12], [0.55, 0, 0.26], [1.05, 0, 0.08], [0.78, 0, -0.1], [0.72, 0, -0.3], [0.48, 0, -0.14], [0.36, 0, -0.32], [0.1, 0, -0.12]].map(a => [a[0] * s, a[1], a[2]]).flat();
      const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); w.setAttribute('normal', new THREE.Float32BufferAttribute(Array(8).fill([0, 1, 0]).flat(), 3)); w.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(16), 2)); w.setIndex([0, 1, 5, 1, 2, 3, 1, 3, 5, 3, 4, 5, 0, 5, 7, 5, 6, 7]); parts.push(w);
    }
    const eyes = [1, -1].map(s => new THREE.SphereGeometry(0.036, 6, 5).translate(s * 0.075, 0.05, 0.205)), g = merge([...parts, ...eyes]);
    const total = g.attributes.position.count, e = new Float32Array(total); e.fill(1, total - eyes[0].attributes.position.count * 2); g.setAttribute('aEye', new THREE.BufferAttribute(e, 1));
    this.mesh = new THREE.InstancedMesh(g, toon({ color: '#4a3a70', side: THREE.DoubleSide }, {
      vPars: 'attribute float aEye; varying float vE;',
      vPos: 'vE=aEye; float ph=uTime*19.+float(gl_InstanceID)*1.7; float w=max(abs(position.x)-.1,0.); transformed.y+=sin(ph)*w*.95; transformed.x*=1.-.22*abs(sin(ph))*step(.12,abs(position.x)); transformed.y+=-cos(ph)*.05;',
      fPars: 'varying float vE;', fLight: `outgoingLight=mix(outgoingLight+vec3(.02,.01,.04),vec3(2.4,1.5,.35),step(.5,vE));`,
    }), n);
    this.mesh.castShadow = true; this.mesh.frustumCulled = false; this.mesh.visible = false; scene.add(this.mesh);
    const r = rng(5); this.b = [...Array(n)].map(() => ({ p: new V3(), v: new V3(), a: r() * 6.28, r: 1 + r() * 1.5, h: r() * 2.6 - 1, w: 2 + r() * 2.5, s: 0.5 + r() * 0.4, dead: 0 }));
    this.d = new THREE.Object3D(); this.t = 0;
  }
  // Burst out from a point.
  start(at) { this.mesh.visible = true; for (const b of this.b) { b.p.copy(at).add(tmp.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2.5)); b.v.set(0, 0, 0); b.dead = 0; } }
  stop() { this.mesh.visible = false; }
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
