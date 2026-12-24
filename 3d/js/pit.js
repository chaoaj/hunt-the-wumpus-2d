// The bottomless pits: a deep rock shaft, the floor that breaks up over it, and everything that falls in with you.
import * as THREE from 'three';
import { toon } from './materials.js';
import { crystalShape, crystalMat } from './props.js';
import { merge, tube } from '../ranger/shapes.js';
import { clamp, lerp, noise3, rng, smooth } from './util.js';

const V3 = THREE.Vector3, DEEP = 150, GEMS = 12;
const U = { uPit: { value: new V3(0, -999, 0) }, uGem: { value: Array.from({ length: GEMS }, () => new V3(0, -9999, 0)) } };      // the open pit's mouth, and where its crystals glow
// Light in the shaft: grey daylight that dies away with depth, a teal pool round each crystal, a little spill by the ranger, then blackness.
const LIT = { vPars: 'varying vec3 vMouth;', fPars: `varying vec3 vMouth; uniform vec3 uPit; uniform vec3 uGem[${GEMS}]; uniform vec3 uPlayer;`, fLight: /* glsl */`
  { vec3 Nw=transpose(mat3(viewMatrix))*normal; float dp=max(vMouth.y-vW.y,0.), far=distance(cameraPosition,vW);
    vec3 L=vec3(.60,.74,.88)*exp(-dp*.050)*(.26+1.05*max(Nw.y,0.)+.18*(1.-abs(Nw.y)));
    for(int i=0;i<${GEMS};i++){ vec3 g=uGem[i]-vW; float d2=dot(g,g); if(d2<420.) L+=vec3(.10,.92,.80)*2.3/(1.+d2*.34)*(.30+.70*max(dot(Nw,g)/sqrt(d2+.01),0.)); }
    L*=mix(.20,1.,smoothstep(.0,5.,dp)); L+=vec3(.03,.13,.115)*smoothstep(4.,0.,dp);                                                            // by the cave floor, only the glow of the cave
    vec3 h=uPlayer+vec3(0.,1.2,0.)-vW; L+=vec3(.46,.42,.40)*smoothstep(-.5,4.,dp)*exp(-dot(h,h)*.028)*(.35+.65*max(dot(Nw,normalize(h)),0.));
    outgoingLight=mix(vec3(.0025,.0045,.008),diffuseColor.rgb*L*1.5,exp(-far*.030)); }` };
const mat = (color, o, params = {}) => { const m = toon({ color, ...params }, { ...o, uniforms: U, vPars: LIT.vPars + (o.vPars || ''), vPos: (o.vPos || '') + (o.own ? ' vMouth=modelMatrix[3].xyz;' : ' vMouth=uPit;'), fPars: LIT.fPars + (o.fPars || ''), fLight: LIT.fLight }); m.fog = false; return m; };
const pre = 'uniform vec3 uPit;';

// How far the wall is from the middle, at angle a and height y. Rock beds stick out as ledges and are undercut below.
export function wall(a, y) {
  const c = Math.cos(a), s = Math.sin(a), d = -y, bed = d / 4.6 + noise3(c * 1.3 + 4, y * 0.05, s * 1.3) * 1.5, f = bed - Math.floor(bed), jut = smooth(0.35, 0.92, f) * smooth(1, 0.955, f) * clamp(0.55 + noise3(c * 2.1, Math.floor(bed) * 3.7, s * 2.1) * 1.4, 0.05, 1.3);
  const wide = 4.75 + 2.3 * smooth(22, 42, d) * smooth(84, 60, d) - 0.7 * smooth(6, 16, d) * smooth(30, 20, d), n = noise3(c * 2.4, y * 0.42 + 9, s * 2.4), m = 1 - Math.abs(noise3(c * 5.5 + 3, y * 0.95, s * 5.5)) * 2;
  return d < 0.9 ? lerp(5.7, wide, smooth(0, 0.9, d)) : Math.max(3.3, wide - jut * 1.15 * smooth(0.9, 3, d) + n * 0.75 + m * 0.24);      // the first metre is the underside of the cave floor
}
function shaft(coarse) {
  const A = coarse ? 56 : 104, R = coarse ? 120 : 230, pos = [], idx = [];
  for (let j = 0; j <= R; j++) for (let i = 0; i < A; i++) { const a = i / A * 6.28318, y = -0.03 - DEEP * (j / R) ** 1.25, r = wall(a, y); pos.push(Math.cos(a) * r, y, Math.sin(a) * r); if (j < R) { const p = j * A + i, q = j * A + (i + 1) % A; idx.push(p, p + A, q, q, p + A, q + A); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const rockMat = () => mat('#ffffff', { own: true, relief: 'world', vPars: 'varying vec3 vN;', vNormal: 'vN=objectNormal;', fPars: 'varying vec3 vN;', fColor: /* glsl */`
  vec3 N=normalize(vN); float dp=vMouth.y-vW.y; vec2 R=rockTx(vW,N,.21,1.25); float q=vnoise3(vW*.35), bed=vnoise(vec2(vW.y*1.25+q*3.,2.)), thin=vnoise(vec2(vW.y*6.+q*7.,5.));
  vec3 c=mix(vec3(.15,.14,.145),vec3(.40,.355,.31),bed*.7+q*.3)*(.82+.30*thin)*R.y*1.15;
  c=mix(c,vec3(.34,.21,.12)*R.y,smoothstep(.60,.76,vnoise3(vW*vec3(.7,.16,.7)+3.))*.55);                                          // rusty stains run down the wall
  c=mix(c,vec3(.17,.12,.075)*(.7+.6*thin),smoothstep(2.2,.5,dp));                                                                     // a band of earth under the floor
  float moss=smoothstep(.40,.75,N.y+R.x*.4-.1)*smoothstep(24.,4.,dp); c=mix(c,vec3(.13,.20,.06)*(.7+.6*thin),moss*.8);
  relief*=1.-.5*moss; diffuseColor.rgb=c;` }, { side: THREE.FrontSide });

// Break the round floor into slabs: each is the part of the disc closer to its own seed than to any other.
function slabs(r) {
  const seeds = [[0.3, -0.2]]; for (const [n, R] of [[6, 1.75], [10, 3.35], [13, 4.7]]) for (let i = 0; i < n; i++) { const a = (i + (r() - 0.5) * 0.7) / n * 6.283, d = R + (r() - 0.5) * 0.7; seeds.push([Math.cos(a) * d, Math.sin(a) * d]); }
  return seeds.map(([sx, sz], i) => {
    let poly = Array.from({ length: 26 }, (_, k) => [Math.cos(k / 26 * 6.283) * 5.15, Math.sin(k / 26 * 6.283) * 5.15]);
    seeds.forEach(([tx, tz], j) => { if (j === i) return; const nx = tx - sx, nz = tz - sz, m = (tx * tx + tz * tz - sx * sx - sz * sz) / 2, side = p => p[0] * nx + p[1] * nz - m, out = []; poly.forEach((p, k) => { const q = poly[(k + 1) % poly.length], a = side(p), b = side(q); if (a <= 0) out.push(p); if (a * b < 0) { const t = a / (a - b); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } }); poly = out; });
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cz = poly.reduce((s, p) => s + p[1], 0) / poly.length, pts = []; poly.forEach((p, k) => { const q = poly[(k + 1) % poly.length]; for (const t of [0, 0.36, 0.7]) { const j = t ? (r() - 0.5) * 0.10 : 0; pts.push(new THREE.Vector2(p[0] + (q[0] - p[0]) * t - cx + j, -(p[1] + (q[1] - p[1]) * t - cz + j))); } });
    const thick = 0.34 + r() * 0.30, g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: thick, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.045, bevelOffset: -0.05, bevelSegments: 1 }).rotateX(-Math.PI / 2).translate(0, -thick - 0.05, 0);
    return { g, x: cx, z: cz, d: Math.hypot(cx, cz) };
  });
}

export function makePits(coarse) {
  const group = new THREE.Group(), geometry = shaft(coarse), rock = rockMat(), r = rng(31);
  const shafts = [0, 1].map(() => { const s = new THREE.Mesh(geometry, rock); group.add(s); return s; });
  const set = new THREE.Group(); set.visible = false; group.add(set);

  // Crystals in the walls light the way down.
  const gems = [], list = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new V3(0, 1, 0), dir = new V3(), p = new V3(), one = new V3();
  for (let i = 0; i < GEMS; i++) {
    const a = i * 2.4 + r(), y = -6.5 - i * 8.2 - r() * 3, R = wall(a, y); gems.push(new V3(Math.cos(a) * (R - 1.0), y + 0.5, Math.sin(a) * (R - 1.0)));
    for (let k = 0; k < (coarse ? 5 : 9); k++) { const b = a + (k ? (r() - 0.5) * 0.42 : 0), Y = y + (k ? (r() - 0.5) * 1.5 : 0), h = k ? 0.35 + r() * 0.75 : 1.5 + r() * 0.5, w = wall(b, Y); p.set(Math.cos(b) * (w + 0.12), Y, Math.sin(b) * (w + 0.12)); dir.set(-Math.cos(b), 0.35 + (r() - 0.5) * 1.1, -Math.sin(b)).add(one.set((r() - 0.5) * 0.7, 0, (r() - 0.5) * 0.7)).normalize(); list.push(m.compose(p, q.setFromUnitVectors(up, dir), one.set(h * 1.2, h, h * 1.2)).clone()); }
  }
  const cg = crystalShape(11); cg.setAttribute('aLit', new THREE.InstancedBufferAttribute(new Float32Array(list.length).fill(0.85), 1)); const cm = crystalMat(); cm.fog = false;
  const crystals = new THREE.InstancedMesh(cg, cm, list.length); list.forEach((x, i) => crystals.setMatrixAt(i, x)); crystals.frustumCulled = false; set.add(crystals);

  // Torn roots hang from the broken edge.
  const roots = []; for (let i = 0; i < (coarse ? 14 : 26); i++) {
    const a = i / 26 * (coarse ? 11.6 : 6.283) + r() * 0.3, L = 1.2 + r() ** 2 * 5.5, R = wall(a, -0.8) + 0.1, pts = [], rad = [], n = 7, w = 0.022 + r() * 0.05; let x = 0, z = 0;
    for (let k = 0; k <= n; k++) { const t = k / n, y = -0.45 - t * L, lim = Math.min(R, wall(a, y) - 0.05) - 0.25 * Math.sin(t * 3); x += (r() - 0.5) * 0.22; z += (r() - 0.5) * 0.22; pts.push(new V3(Math.cos(a) * (k ? lim : R + 0.3) + x, y, Math.sin(a) * (k ? lim : R + 0.3) + z)); rad.push(w * (1 - t * 0.85)); }
    roots.push(tube(pts, rad, 5)); if (r() < 0.6) { const k = 2 + (r() * 3 | 0), b = pts[k]; roots.push(tube([b, new V3(b.x * 0.94 + (r() - 0.5) * 0.4, b.y - 0.35, b.z * 0.94 + (r() - 0.5) * 0.4), new V3(b.x * 0.92 + (r() - 0.5) * 0.7, b.y - 0.95 - r() * 0.6, b.z * 0.92 + (r() - 0.5) * 0.7)], [w * 0.55, w * 0.35, 0.004], 4)); }
  }
  set.add(new THREE.Mesh(merge(roots), mat('#6a4a30', { tex: [[3, 1.6, 0.9, 0.9]], vPars: pre })));

  // The floor, and loose rubble. Each piece has a moment when it lets go.
  const floorMat = mat('#8a7d70', { tex: [[7, 0.55, 0.8, 0.8], [0, 0.30, 1.1, 0.9]], vPars: pre }), bits = slabs(r).map(s => { const mesh = new THREE.Mesh(s.g, floorMat); set.add(mesh); return { mesh, x: s.x, z: s.z, y: 0, d: s.d, go: 0.80 + s.d * 0.16 + r() * 0.16, top: 23 + r() * 6 - s.d * 1.1, ax: new V3(r() - 0.5, (r() - 0.5) * 0.4, r() - 0.5).normalize(), spin: 0.7 + r() * 1.7, out: (r() - 0.35) * 0.35, n: r() * 9 }; });
  const pebble = new THREE.IcosahedronGeometry(1, 1), pp = pebble.attributes.position; for (let i = 0; i < pp.count; i++) { const x = pp.getX(i), y = pp.getY(i), z = pp.getZ(i), n = 1 + noise3(x * 1.7, y * 1.7 + 3, z * 1.7) * 0.6; pp.setXYZ(i, x * n, y * n * 0.75, z * n); } pebble.computeVertexNormals();
  const M = coarse ? 60 : 130, rubble = new THREE.InstancedMesh(pebble, floorMat, M), loose = Array.from({ length: M }, () => { const a = r() * 6.283, d = Math.sqrt(r()) * 4.3; return { x: Math.cos(a) * d, z: Math.sin(a) * d, y: 0, s: 0.03 + r() ** 3 * 0.20, go: 0.5 + r() * 2.6, top: 18 + r() * 11, ax: new V3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), spin: 2 + r() * 7, d, out: 0, n: r() * 9 }; });
  rubble.frustumCulled = false; set.add(rubble);

  // Dusty light coming down from the mouth.
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 4.3, 46, 40, 1, true).translate(0, -23, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec3 p; varying vec3 e; void main(){ p=position; vec4 w=modelMatrix*vec4(position,1.); e=cameraPosition-w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform float t; varying vec3 p; varying vec3 e; void main(){ float a=atan(p.x,p.z), s=.5+.5*sin(a*7.+sin(a*3.)*2.); s*=.6+.4*sin(a*17.+t*.4); float edge=pow(abs(dot(normalize(vec3(p.x,0.,p.z)),normalize(vec3(e.x,.001,e.z)))),1.5); gl_FragColor=vec4(vec3(.42,.62,.74)*s*edge*exp(p.y*.085)*.16*smoothstep(0.,-1.5,p.y),1.); }` }));
  beam.renderOrder = 4; set.add(beam);

  const at = new V3(), fall = (o, t, cam, still) => {
    const f = t - o.go; if (f <= 0) { o.y = 0; at.set(o.x, still ? 0 : Math.sin(t * 47 + o.n * 7) * 0.012 * smooth(0.1, 0.6, t), o.z); q.identity(); if (!still) q.setFromAxisAngle(o.ax, Math.sin(t * 31 + o.n) * 0.012 * smooth(0.2, 0.7, t)); return; }
    const near = o.top / 10.5; o.y = f < near ? -5.25 * f * f : -5.25 * near * near - o.top * (f - near);
    const k = 1 + o.out * Math.min(f, 1.6), lim = 3.0 / Math.max(o.d * k, 3.0); at.set(o.x * k * lim, o.y, o.z * k * lim);
    if (cam) { const dx = at.x - cam.x, dy = at.y - cam.y, dz = at.z - cam.z, d = Math.hypot(dx, dz) || 1, push = Math.max(0, 1.9 - d) * smooth(3.4, 1.4, Math.abs(dy)); at.x += dx / d * push; at.z += dz / d * push; }      // nothing hits the lens
    q.setFromAxisAngle(o.ax, o.spin * f);
  };
  const cam = new V3();
  return {
    group, shafts,
    // Set the scene in one pit. x, y, z is the middle of the cave floor there.
    open(x, y, z) { set.position.set(x, y, z); set.visible = true; U.uPit.value.set(x, y, z); gems.forEach((g, i) => U.uGem.value[i].set(g.x + x, g.y + y, g.z + z)); },
    near(p) { for (const s of shafts) s.visible = Math.hypot(p.x - s.position.x, p.z - s.position.z) < 32; },      // a shaft can only be seen from inside its cave
    close() { set.visible = false; U.uPit.value.y = -999; U.uGem.value.forEach(g => { g.y = -9999; }); },
    update(t, camera) {
      cam.copy(camera.position).sub(set.position); beam.material.uniforms.t.value = t;
      for (const b of bits) { fall(b, t, cam); b.mesh.position.copy(at); b.mesh.quaternion.copy(q); }
      loose.forEach((o, i) => { fall(o, t, cam, true); one.setScalar(t < o.go ? 0.0001 : o.s); rubble.setMatrixAt(i, m.compose(at, q, one)); }); rubble.instanceMatrix.needsUpdate = true;
    },
  };
}
