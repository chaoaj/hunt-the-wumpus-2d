// Wild blackberry, the bramble of wood edges and rough ground. It has no trunk: long canes spring from one clump, arch over and touch down again.
import * as THREE from 'three';
import { toon } from './materials.js';
import { rng } from './util.js';

const V3 = THREE.Vector3, UP = new V3(0, 1, 0);
export const LEAF = 0, FLOWER = 1, CANE = 2, BERRY = 3;

// One picture holds the leaf (left half), the flower (top right) and a plain white patch for solid parts (bottom right).
function sheet() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d'), r = rng(41); x.lineCap = x.lineJoin = 'round';
  // A leaflet: oval, pointed, with a toothed edge, a strong midrib and paired side veins that sink between puffed-up patches.
  const leaflet = (px, py, turn, len, wide, tone) => {
    x.save(); x.translate(px, py); x.rotate(turn); const N = 15, half = t => wide * Math.sin(Math.PI * Math.min(1, t * 0.93 + 0.05) ** 0.72) ** 0.85 * (1 - t ** 6), edge = s => { const L = []; for (let i = 0; i <= N; i++) { const t = i / N, w = half(t); L.push([t * len, s * w * 0.90]); if (i < N) L.push([(t + 0.72 / N) * len, s * (half(t + 0.4 / N) + 5.5)]); } return L; };
    for (const s of [1, -1]) { const g = tone * (s > 0 ? 1.05 : 0.84); x.fillStyle = `rgb(${g},${g},${g})`; x.beginPath(); x.moveTo(0, 0); edge(s).forEach(p => x.lineTo(...p)); x.lineTo(len, 0); x.closePath(); x.fill(); }
    for (let i = 1; i < 9; i++) for (const s of [1, -1]) { const t = i / 9.6, w = half(Math.min(1, t + 0.10)); x.strokeStyle = `rgba(20,20,20,.30)`; x.lineWidth = 4; x.beginPath(); x.moveTo(t * len, 0); x.quadraticCurveTo((t + 0.05) * len, s * w * 0.5, (t + 0.12) * len, s * w * 0.92); x.stroke(); x.strokeStyle = 'rgba(255,255,255,.42)'; x.lineWidth = 1.6; x.stroke(); }
    x.strokeStyle = 'rgba(255,255,255,.62)'; x.lineWidth = 3.4; x.beginPath(); x.moveTo(-4, 0); x.lineTo(len * 0.98, 0); x.stroke();
    for (let i = 0; i < 26; i++) { x.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.09)'; const t = 0.1 + r() * 0.8; x.beginPath(); x.ellipse(t * len, (r() - 0.5) * 1.5 * half(t), 9, 5, r() * 3, 0, 6.3); x.fill(); } x.restore();
  };
  x.strokeStyle = 'rgb(120,120,120)'; x.lineWidth = 7; x.beginPath(); x.moveTo(6, 256); x.quadraticCurveTo(100, 262, 214, 256); x.stroke();
  for (const [a, l, w, t] of [[2.02, 150, 46, 132], [-2.02, 150, 46, 126], [1.06, 206, 56, 150], [-1.06, 206, 56, 144], [0, 280, 70, 168]]) leaflet(206 + (a ? 0 : 14), 256, a, l, w, t);
  // Five crinkled petals round a brush of stamens.
  for (let i = 0; i < 5; i++) { x.save(); x.translate(768, 128); x.rotate(i * 1.2566 + 0.2); const g = x.createRadialGradient(0, 0, 10, 0, 0, 116); g.addColorStop(0, '#d9d2c0'); g.addColorStop(0.5, '#ffffff'); g.addColorStop(1, '#f4e6ee'); x.fillStyle = g; x.beginPath(); x.moveTo(6, 0); x.bezierCurveTo(34, -58, 104, -58, 116, -10); x.lineTo(108, 2); x.lineTo(117, 14); x.bezierCurveTo(104, 58, 34, 56, 6, 0); x.fill(); x.strokeStyle = 'rgba(150,120,140,.25)'; x.lineWidth = 1.5; for (let k = -2; k <= 2; k++) { x.beginPath(); x.moveTo(20, k * 3); x.lineTo(96, k * 17); x.stroke(); } x.restore(); }
  for (let i = 0; i < 46; i++) { const a = r() * 6.283, d = 8 + r() * 28, X = 768 + Math.cos(a) * d, Y = 128 + Math.sin(a) * d; x.strokeStyle = '#cfc58a'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(768, 128); x.lineTo(X, Y); x.stroke(); x.fillStyle = r() < 0.6 ? '#b99a3c' : '#7a5a2a'; x.beginPath(); x.arc(X, Y, 3.2, 0, 6.3); x.fill(); } x.fillStyle = '#a9b45a'; x.beginPath(); x.arc(768, 128, 10, 0, 6.3); x.fill();
  x.fillStyle = '#fff'; x.fillRect(576, 288, 448, 224);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}

// far: a light version for distant bushes, with fewer canes and bigger leaves, and no thorns, flowers or fruit.
export function bramble(seed, far) {
  const r = rng(seed), pos = [], nor = [], uv = [], part = [], mid = [], idx = [], SOLID = [0.78, 0.78];
  const add = (p, n, u, kind, shade, m) => { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(...u); part.push(kind, shade); mid.push(m.x, m.y, m.z); return pos.length / 3 - 1; };
  // A card with a crease down the middle and a droop at the tip. dir: which way it points. face: which way its top looks.
  const card = (at, dir, face, len, wide, kind, shade, [u0, v0, u1, v1], fold) => {
    const d = dir.clone().normalize(), s = new V3().crossVectors(face, d).normalize(), n = new V3().crossVectors(d, s), soft = n.clone().multiplyScalar(0.75).add(new V3(at.x, 0.55, at.z).normalize().multiplyScalar(0.6)).normalize(), rows = kind === LEAF && !far ? 2 : 1, b = pos.length / 3;
    for (let i = 0; i <= rows; i++) for (const k of [-1, 0, 1]) { const t = i / rows, p = at.clone().addScaledVector(d, t * len).addScaledVector(s, k * wide / 2).addScaledVector(n, (k ? fold * wide : 0) - 0.16 * len * t * t); add(p, soft, [u0 + (u1 - u0) * t, v0 + (v1 - v0) * (k + 1) / 2], kind, shade, at); }
    for (let i = 0; i < rows; i++) for (let k = 0; k < 2; k++) { const a = b + i * 3 + k; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
  };
  const leaf = (at, dir, size, shade) => card(at, dir, UP.clone().addScaledVector(new V3(r() - 0.5, 0, r() - 0.5), 1.1), size, size, LEAF, shade, [0, 0, 0.5, 1], 0.13);
  const canes = far ? 10 : 22, tops = [];
  for (let c = 0; c < canes; c++) {
    const a = (c + r() * 0.8) / canes * 6.283 * 2, young = c % 6 === 5, reach = young ? 0.45 + r() * 0.3 : 0.85 + r() * 0.95, H = young ? 1.25 + r() * 0.35 : 0.62 + r() * 0.62, bend = (r() - 0.5) * 1.1, x0 = Math.cos(a) * 0.16 * r(), z0 = Math.sin(a) * 0.16 * r(), stop = young ? 0.62 : 0.93 + r() * 0.05;
    const at = t => { const q = a + bend * t * t, R = reach * t ** 0.92; return new V3(x0 + Math.cos(q) * R, H * Math.sin(Math.PI * t ** 0.78) ** 0.88 + 0.02, z0 + Math.sin(q) * R); };
    const S = far ? 3 : 4, K = far ? 4 : 9, thick = (far ? 0.016 : 0.0125) * (0.8 + r() * 0.5), base = pos.length / 3;
    for (let i = 0; i <= K; i++) { const t = i / K * stop, p = at(t), d = at(t + 0.02).sub(p).normalize(), s = new V3().crossVectors(d, UP).normalize(), n = new V3().crossVectors(s, d), w = thick * (1 - 0.72 * i / K); for (let k = 0; k < S; k++) { const g = k / S * 6.283, o = s.clone().multiplyScalar(Math.cos(g)).addScaledVector(n, Math.sin(g)); add(p.clone().addScaledVector(o, w), o, SOLID, CANE, 0.4 + 0.5 * t, p); if (i < K) { const u = base + i * S + k, v = base + i * S + (k + 1) % S; idx.push(u, v, u + S, v, v + S, u + S); } } }
    if (!far) for (let i = 0; i < 9; i++) { const t = (0.08 + r() * 0.8) * stop, p = at(t), d = at(t + 0.02).sub(p).normalize(), o = new V3(r() - 0.5, r() - 0.5, r() - 0.5).cross(d).normalize(), b = pos.length / 3; add(p.clone().addScaledVector(d, 0.009), o, SOLID, CANE, 1.4, p); add(p.clone().addScaledVector(d, -0.009), o, SOLID, CANE, 1.4, p); add(p.clone().addScaledVector(o, 0.034).addScaledVector(d, -0.012), o, SOLID, CANE, 1.7, p); idx.push(b, b + 1, b + 2); }      // hooked thorns
    // Leaves alternate along each side and turn to the light. They are biggest half-way along.
    const L = far ? 8 : 15; for (let i = 0; i < L; i++) { const t = (0.10 + 0.88 * (i + r() * 0.5) / L) * stop, p = at(t), d = at(t + 0.02).sub(p).normalize(), side = new V3().crossVectors(d, UP).normalize().multiplyScalar(i % 2 ? 1 : -1), dir = side.multiplyScalar(0.9).addScaledVector(d, 0.45).add(new V3(0, 0.12 + r() * 0.45, 0)), size = (0.17 + 0.15 * Math.sin(Math.PI * Math.min(1, t * 1.05)) + r() * 0.05) * (far ? 1.75 : 1.08); leaf(p, dir, size, 0.28 + 0.62 * Math.min(1, p.y / 0.9) + 0.16 * r()); }
    if (!young) tops.push([at, stop]);
  }
  // Older, shaded leaves fill the middle, so you can't see straight through.
  for (let i = 0; i < (far ? 52 : 120); i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 0.95, y = 0.06 + r() * 0.62 * (1 - d * 0.45); leaf(new V3(Math.cos(a) * d, y, Math.sin(a) * d), new V3(Math.cos(a) + (r() - 0.5), 0.15 + r() * 0.6, Math.sin(a) + (r() - 0.5)), (0.20 + r() * 0.10) * (far ? 2.0 : 1.05), 0.06 + 0.42 * y); }
  // Sprays of fruit and late flowers stand clear of the leaves near the top of the arch. Berries ripen from green to red to black.
  if (!far) tops.forEach(([at, stop], n) => {
    for (let q = 0; q < 2; q++) { const t = (0.36 + q * 0.26 + r() * 0.14) * stop, p = at(t), out = new V3(p.x, 0, p.z).normalize(), tip = p.clone().addScaledVector(out, 0.09 + r() * 0.06).add(new V3(0, 0.12 + r() * 0.06, 0)), bloom = (n + q) % 4 === 0;
      for (let k = 0; k < (bloom ? 3 : 6); k++) { const o = tip.clone().add(new V3((r() - 0.5) * 0.12, (r() - 0.5) * 0.09, (r() - 0.5) * 0.12));
        if (bloom) { const f = out.clone().multiplyScalar(0.5).add(new V3((r() - 0.5) * 0.5, 0.9, (r() - 0.5) * 0.5)).normalize(), d = new V3(r() - 0.5, 0, r() - 0.5).cross(f).normalize(); card(o.addScaledVector(d, -0.055), d, f, 0.11, 0.11, FLOWER, 1, [0.625, 0.5, 0.875, 1], 0.08); }
        else { const ripe = Math.min(1, Math.max(0, r() * 1.35 - 0.12)), R = 0.0145 + ripe * 0.0075, g = new THREE.OctahedronGeometry(1, 1), v = g.attributes.position, b = pos.length / 3; for (let i = 0; i < v.count; i++) { const e = new V3().fromBufferAttribute(v, i); add(new V3(e.x * R, e.y * R * 1.22, e.z * R).add(o), e, SOLID, BERRY, ripe, o); idx.push(b + i); }
          const b2 = pos.length / 3; add(p, UP, SOLID, CANE, 0.9, p); add(p.clone().add(new V3(0.006, 0, 0.004)), UP, SOLID, CANE, 0.9, p); add(o, UP, SOLID, CANE, 0.9, o); idx.push(b2, b2 + 1, b2 + 2); }
      } }
  });
  const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n); g.setAttribute('position', f(pos, 3)); g.setAttribute('normal', f(nor, 3)); g.setAttribute('uv', f(uv, 2)); g.setAttribute('aPart', f(part, 2)); g.setAttribute('aMid', f(mid, 3)); g.setIndex(idx); return g;
}

export const bushMat = cut => toon({ map: sheet(), alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide }, {
  up: true, vPars: 'attribute vec2 aPart; attribute vec3 aMid; varying vec2 vPt; varying vec3 vSeed,vL,vB;',
  // Canes rock from the root, and each leaf trembles as one piece.
  vPos: `vPt=aPart; vL=position; vB=(position-aMid)*vec3(1.,.82,1.); vSeed=instanceMatrix[3].xyz+floor(aMid*9.)*.37; vec3 ip=instanceMatrix[3].xyz; float gust=vnoise(ip.xz*.05-uTime*.4+aMid.xz*.3);
    transformed+=(vec3(.5,-.12,.3)*(gust-.4)*.20*aMid.y+vec3(sin(uTime*3.1+aMid.x*9.),cos(uTime*3.7+aMid.z*8.),sin(uTime*2.7+aMid.y*9.))*.007*step(aPart.x,.5))*uWind;`,
  fPars: 'varying vec2 vPt; varying vec3 vSeed,vL,vB; float bead;',
  fColor: `float kind=floor(vPt.x+.5), one=h31(floor(vSeed*3.)); vec3 t=diffuseColor.rgb;
    if(kind<1.5){ ${cut.replace('TEXELS', 'vec2(1024.,512.)')} t=diffuseColor.rgb; }
    if(kind<.5){ float l=t.r; vec3 top=mix(vec3(.050,.105,.022),vec3(.185,.300,.060),clamp(l*1.5-.25,0.,1.)); top=mix(top,vec3(.30,.31,.07),smoothstep(.72,1.,l)*.6);
      top=mix(top,vec3(.34,.10,.045)*(.5+l),step(.955,one)*.75); top=mix(top,vec3(.36,.29,.06)*(.5+l),step(.915,one)*step(one,.955)*.65);      // a few leaves turn early, red or yellow
      vec3 back=vec3(.21,.28,.15)*(.45+.75*l); diffuseColor.rgb=mix(back,top,gl_FrontFacing?1.:.25)*mix(.34,1.45,vPt.y); }
    else if(kind<1.5) diffuseColor.rgb=t*vec3(.92,.88,.90);
    else if(kind<2.5){ float n=vnoise3(vL*30.); diffuseColor.rgb=mix(vec3(.20,.055,.055),vec3(.17,.20,.07),smoothstep(.35,.75,n))*min(vPt.y,1.)*(vPt.y>1.2?1.7:1.); }
    else { vec3 c=mix(vec3(.24,.30,.07),vec3(.46,.035,.030),smoothstep(.12,.45,vPt.y)); c=mix(c,vec3(.060,.024,.075),smoothstep(.60,.80,vPt.y));
      // A berry is a cluster of little beads. Work out which bead this is, and how near its middle.
      vec3 e=normalize(vB); float row=(e.y*.5+.5)*4.4, y0=floor(row), num=max(3.,floor(7.*sqrt(max(.1,1.-pow((y0+.5)/2.2-1.,2.))))); vec2 q=vec2(fract(atan(e.z,e.x)/6.2832*num+y0*.5)-.5,row-y0-.5)*2.; bead=clamp(1.-dot(q,q)*.62,0.,1.);
      diffuseColor.rgb=c*mix(.25,1.45,bead); }`,
  fLight: `float k2=floor(vPt.x+.5), back2=pow(max(dot(normalize(vW-cameraPosition),uSun),0.),4.); if(k2<1.5) outgoingLight+=diffuseColor.rgb*uSunCol*back2*.6*clamp(vPt.y,0.,1.);
    if(k2>2.5) outgoingLight+=uSunCol*1.1*smoothstep(.55,.95,bead)*pow(saturate(dot(normal,normalize(normalize(vViewPosition)+mat3(viewMatrix)*uSun))),14.);      // fruit shines`,
});
