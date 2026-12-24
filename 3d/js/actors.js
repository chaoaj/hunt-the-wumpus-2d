// The wumpus, the bats, and the puffs of dust. The ranger has a folder of his own: ../ranger.
import * as THREE from 'three';
import { G, NOISE, toon } from './materials.js';
import { LAYER as L } from './textures.js';
import { HORN, METAL, WET, indoor, joint, merge, mesh, skin, tube, v3 } from '../ranger/shapes.js';
import { clamp, damp, lerp, rng, smooth } from './util.js';
import { stride, step, reachLeg } from '../ranger/gait.js';
import { FLY, batFur, batShape } from './bat.js';
import { SPREAD, dentition, tongue, sculptBody, face, mandible, palm, sole } from './beast.js';

const V3 = THREE.Vector3, tmp = new V3(), dir = new V3(), mat = new THREE.Matrix4(), foot = {}, bend = {};

// ---------- THE WUMPUS ----------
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
