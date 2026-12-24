// A super bat. The wing is a hand: an upper arm, a forearm, a hooked thumb and four long fingers with skin stretched between them.
import * as THREE from 'three';
import { merge, tube } from '../ranger/shapes.js';
import { lerp } from './util.js';

const V3 = THREE.Vector3, v = (x, y, z) => new V3(x, y, z);
export const FUR = 0, SKIN = 1, BONE = 2, EYE = 3, CLAW = 4, EAR = 5;
// aPart says what a point is made of, then its place on a stretch of skin: across (0 to 1 between two bones) and out from the wrist.
const part = (g, kind, uv) => { const p = g.attributes.position, n = p.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = kind; if (uv) { a[i * 3 + 1] = uv[i * 2]; a[i * 3 + 2] = uv[i * 2 + 1]; } } g.setAttribute('aPart', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); if (!g.attributes.normal) g.computeVertexNormals(); if (!g.index) g.setIndex([...Array(n).keys()]); return g; };
// Skin between two edges, each given as points from its root to its tip. The free edge is pulled in by the stretch.
function skin(A, B, pull, sag, U = 7, W = 7) {
  const along = (L, t) => { const k = Math.min(L.length - 2, Math.floor(t * (L.length - 1))), f = t * (L.length - 1) - k; return new V3().lerpVectors(L[k], L[k + 1], f); }, pos = [], uv = [], idx = [];
  for (let i = 0; i <= U; i++) for (let j = 0; j <= W; j++) { const u = i / U, bow = Math.sin(Math.PI * u), t = j / W * (1 - pull * bow), p = along(A, t).lerp(along(B, t), u); p.y -= sag * bow * Math.sin(Math.PI * Math.min(1, t * 0.9)); pos.push(p.x, p.y, p.z); uv.push(u, j / W); if (i < U && j < W) { const a = i * (W + 1) + j, b = a + W + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return part(g, SKIN, uv);
}
// A lump of flesh through rings of [z, y, half width, half height].
function loft(rings, sides) {
  const pos = [], idx = [], n = 3, all = []; for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n; k++) { const t = k / n, e = t * t * (3 - 2 * t) * 0.35 + t * 0.65; all.push(rings[i].map((a, j) => lerp(a, rings[i + 1][j], j ? e : t))); } all.push(rings[rings.length - 1]);
  all.forEach(([z, y, w, h], i) => { for (let k = 0; k < sides; k++) { const a = k / sides * 6.28318; pos.push(Math.cos(a) * w, y + Math.sin(a) * h, z); if (i < all.length - 1) { const p = i * sides + k, q = i * sides + (k + 1) % sides; idx.push(p, p + sides, q, q, p + sides, q + sides); } } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const BODY = [[.268, .030, .004, .004], [.245, .028, .044, .042], [.185, .014, .080, .080], [.10, .008, .108, .108], [0, 0, .112, .112], [-.12, -.008, .086, .082], [-.22, -.010, .048, .044], [-.27, -.010, .012, .012]];
const HEAD = [[.390, .040, .006, .005], [.378, .042, .026, .022], [.345, .050, .038, .034], [.300, .066, .066, .062], [.245, .068, .083, .078], [.190, .052, .078, .072], [.140, .028, .056, .056], [.105, .020, .006, .006]];
// The parts that grow fur, in thin layers for the shader to cut into hairs.
export function batFur(layers) {
  const out = []; for (const rings of [BODY, HEAD]) { const g = loft(rings, 16), p = g.attributes.position; for (let i = 0; i < layers; i++) { const c = g.clone(), n = p.count, s = new Float32Array(n), l = new Float32Array(n); s.fill(i / (layers - 1)); for (let k = 0; k < n; k++) l[k] = rings === HEAD ? Math.max(0, Math.min(1, (.362 - p.getZ(k)) / .05)) * .60 : 1; c.setAttribute('aShell', new THREE.BufferAttribute(s, 1)); c.setAttribute('aTrim', new THREE.BufferAttribute(l, 1)); out.push(c); } }
  return merge(out);
}
export function batShape() {
  const list = [];
  list.push(part(loft(HEAD.slice(0, 4).map(a => [a[0], a[1], a[2] * 1.03, a[3] * 1.03]), 18), BONE));                                                                                  // bare muzzle
  // Nose leaf, nostrils' ridge, lips and needle teeth.
  { const s = new THREE.Shape(); s.moveTo(-.012, 0); s.quadraticCurveTo(-.017, .016, 0, .044); s.quadraticCurveTo(.017, .016, .012, 0); list.push(part(new THREE.ExtrudeGeometry(s, { depth: .007, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 1, curveSegments: 6 }).rotateX(-.45).translate(0, .056, .371), EAR)); }
  for (const s of [1, -1]) {
    list.push(part(tube([v(0, .050, .392), v(s * .022, .046, .385), v(s * .026, .060, .372)], [.007, .008, .005], 6), BONE));
    list.push(part(tube([v(0, .020, .384), v(s * .024, .022, .362), v(s * .046, .030, .312)], [.007, .008, .006], 6), BONE));
    for (const [x, z, h] of [[.013, .377, .034], [.006, .381, .012], [.022, .362, .014], [.029, .348, .013]]) list.push(part(new THREE.ConeGeometry(h > .03 ? .0055 : .0035, h, 6).rotateX(Math.PI).translate(s * x, .026 - h / 2, z - .004), CLAW));
    for (const [x, z, h] of [[.011, .366, .024], [.020, .352, .010]]) list.push(part(new THREE.ConeGeometry(.0045, h, 6).translate(s * x, -.004 + h / 2, z), CLAW));
    list.push(part(new THREE.SphereGeometry(.0135, 10, 8).translate(s * .045, .088, .320), EYE), part(tube([v(s * .032, .098, .332), v(s * .046, .105, .322), v(s * .060, .092, .306)], [.005, .007, .005], 5), BONE));
    // A tall ear: a cupped sheet, ribbed inside, with a small spike (the tragus) in front of the opening.
    { const pos = [], uv = [], idx = [], N = 9, M = 9; for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { const t = i / N, a = (j / M - .5) * 2, w = .056 * Math.sin(Math.min(1, t * 1.15 + .22) * 2.6) ** .8 * (1 - t ** 3 * .92); pos.push(s * (.050 + t * .070 + a * w * .86), .098 + t * .185 - a * a * .010, .262 - (1 - a * a) * .036 * (1 - t * .5) - t * .012 + a * s * .012); uv.push(j / M, t); if (i < N && j < M) { const p = i * (M + 1) + j, q = p + M + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); list.push(part(g, EAR, uv), part(tube([v(s * .052, .100, .278), v(s * .058, .128, .284), v(s * .062, .150, .280)], [.009, .007, .002], 5), BONE)); }

    // Arm and hand. Each finger is three bones with knuckles.
    const X = (x, y, z) => v(s * x, y, z), shoulder = X(.085, .035, .085), elbow = X(.330, .062, -.055), wrist = X(.640, .036, .175), hip = X(.050, -.012, -.235), foot = X(.085, -.020, -.325);
    const finger = (tip, bend) => { const L = []; for (let k = 0; k <= 6; k++) { const t = k / 6, p = new V3().lerpVectors(wrist, tip, t); p.y += .030 * Math.sin(t * 3.14); p.x += s * bend[0] * Math.sin(t * 3.14); p.z += bend[1] * Math.sin(t * 3.14); L.push(p); } return L; };
    const F2 = finger(X(1.02, .004, .262), [.0, .030]), F3 = finger(X(1.335, -.012, -.030), [.035, .085]), F4 = finger(X(1.045, -.012, -.395), [.060, .035]), F5 = finger(X(.700, -.012, -.455), [.045, .0]);
    list.push(part(tube([shoulder, elbow], [.026, .017], 7), BONE), part(tube([elbow, wrist], [.018, .013], 7), BONE), part(new THREE.SphereGeometry(.020, 8, 6).translate(elbow.x, elbow.y, elbow.z), BONE), part(new THREE.SphereGeometry(.018, 8, 6).translate(wrist.x, wrist.y, wrist.z), BONE));
    for (const [F, w] of [[F2, .0085], [F3, .0095], [F4, .0088], [F5, .0085]]) { list.push(part(tube(F, [w, w * .85, w * 1.05, w * .7, w * .85, w * .5, w * .22], 6), BONE)); for (const k of [2, 4]) list.push(part(new THREE.SphereGeometry(w * 1.35, 6, 5).translate(F[k].x, F[k].y, F[k].z), BONE)); }
    list.push(part(tube([wrist, X(.665, .052, .235), X(.690, .050, .262)], [.010, .009, .007], 6), BONE), part(tube([X(.688, .050, .262), X(.708, .042, .282), X(.708, .022, .292)], [.007, .005, .001], 6), CLAW));       // the thumb and its hook
    const body = [shoulder, X(.098, .010, -.02), hip, foot], mid = [elbow, X(.360, .030, -.14), X(.395, .000, -.26), X(.410, -.014, -.385)];
    list.push(skin([shoulder, X(.16, .05, .115)], [X(.60, .038, .165), wrist], 0, 0, 5, 2), skin(F2, F3, .10, .012, 6, 8), skin(F3, F4, .17, .030, 9, 9), skin(F4, F5, .15, .030, 7, 9), skin(F5, [wrist, elbow, ...mid.slice(1)], .12, .045, 8, 9), skin([elbow, ...mid.slice(1)], body, .10, .045, 7, 8));
    { const g = new THREE.BufferGeometry(), q = [shoulder, X(.33, .056, .125), wrist, elbow]; g.setAttribute('position', new THREE.Float32BufferAttribute(q.flatMap(p => [p.x, p.y, p.z]), 3)); g.setIndex([0, 1, 3, 1, 2, 3]); list.push(part(g, SKIN, [0, .3, .3, .3, .6, .3, .6, .5])); }      // the skin in front of the arm
    // Leg, toes, and half of the skin between the legs.
    list.push(part(tube([hip, X(.095, .010, -.275), foot], [.017, .012, .008], 6), BONE)); for (let k = -1; k <= 1; k++) list.push(part(tube([foot, X(.085 + k * .010, -.030, -.350), X(.085 + k * .014, -.046, -.352)], [.0045, .0035, .0008], 4), CLAW));
    list.push(skin([hip, foot], [v(0, -.012, -.25), v(0, -.018, -.36)], .10, .010, 4, 4));
  }
  list.push(part(tube([v(0, -.010, -.24), v(0, -.014, -.31), v(0, -.020, -.375)], [.010, .006, .001], 5), BONE));
  return merge(list);
}
// Shared by the fur and the rest: the body bobs, the arm beats, and the hand follows late and folds on the way up.
export const FLY = `float ph=uTime*17.+float(gl_InstanceID)*1.7, beat=sin(ph), bx=abs(position.x), sd=sign(position.x);
  if(bx>.12){ float i=min(bx,.36)-.12, o=max(0.,bx-.36), in1=.10+.72*beat, in2=in1-.08+.62*sin(ph-.95), fold=max(0.,cos(ph)); o*=1.-.24*fold; vec3 q=transformed; q.x=sd*(.12+i*cos(in1)+o*cos(in2)); q.y+=i*sin(in1)+o*sin(in2); q.z-=o*fold*.34; transformed=q; }
  transformed.y-=beat*.045;`;
