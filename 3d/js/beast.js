// The wumpus's body, sculpted as one solid shape and then attached to his joints.
// Muscles and bones are simple volumes. A smooth minimum melts each into its neighbours, so there are no seams between parts.
import * as THREE from 'three';
import { surfaceNets } from './cavesdf.js';
import { clamp, lerp, noise3, smooth } from './util.js';

export const SPREAD = 0.75;      // his arms are held out from his sides while he is sculpted, so they don't fuse with his chest
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
// An egg: middle, radii, and an optional tilt about x then z. Close to true distance, which is all the blending needs.
const egg = (c, r, rx = 0, rz = 0) => { const cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz); return (x, y, z) => { x -= c[0]; y -= c[1]; z -= c[2]; let X = x * cz + y * sz, Y = -x * sz + y * cz; const Y2 = Y * cx + z * sx, Z = -Y * sx + z * cx; const a = X / r[0], b = Y2 / r[1], d = Z / r[2], k0 = Math.hypot(a, b, d), k1 = Math.hypot(a / r[0], b / r[1], d / r[2]); return k1 > 1e-6 ? k0 * (k0 - 1) / k1 : -Math.min(...r); }; };
// A limb: thick at one end, thinner at the other.
const cone = (a, b, r1, r2) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2; return (x, y, z) => { const t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / l2); return Math.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t, z - a[2] - d[2] * t) - lerp(r1, r2, t); }; };
const at = (o, d, t, x = 0, y = 0, z = 0) => [o[0] + d[0] * t + x, o[1] + d[1] * t + y, o[2] + d[2] * t + z];

// ---------- BODY ----------
// Joint order: 0 hips, 1 torso, 2 neck, 3 head, then for the left and the right: upper arm, forearm, hand, thigh, shin, foot.
const S = [1.34, 4.02, 0.06], D = [Math.sin(SPREAD), -Math.cos(SPREAD), 0], OUT = [Math.cos(SPREAD), Math.sin(SPREAD)], E = at(S, D, 1.28), W = at(S, D, 2.58), HP = [0.56, 2.28, 0], KN = [0.56, 1.18, 0], AN = [0.56, 0.16, 0.02];
const HALF = [      // joint, how softly it blends, volume. Only his left side: the right is its mirror image
  [0, .30, egg([0, 2.40, -.02], [.74, .42, .50])], [0, .22, egg([.34, 2.20, -.30], [.40, .44, .34], .25)], [0, .20, egg([.62, 2.42, .02], [.26, .30, .36])],
  [1, .34, egg([0, 2.92, .16], [.76, .62, .58])], [1, .30, egg([0, 3.52, .02], [.96, .88, .70])], [1, .12, egg([.47, 3.70, .50], [.55, .40, .31], -.30, .16)],                              // belly, ribs, chest
  [1, .22, egg([.80, 3.38, -.22], [.30, .82, .42], .05, -.20)], [1, .20, egg([.44, 4.02, -.42], [.50, .46, .36], .35, .1)], [1, .22, egg([.62, 3.62, -.52], [.42, .40, .20], .1, .3)],      // lats, upper back, shoulder blade
  [1, .30, cone([0, 4.62, .02], [1.12, 4.26, -.04], .38, .30)], [1, .16, cone([.10, 4.28, .44], [1.05, 4.24, .34], .09, .10)], [1, .16, cone([.17, 2.5, -.44], [.20, 3.9, -.62], .16, .20)],   // the slope from neck to shoulder, collarbone, back muscle beside the spine
  [2, .30, cone([0, 4.24, .16], [0, 4.86, .46], .52, .42)], [2, .16, cone([.16, 4.30, .50], [.30, 4.84, .42], .12, .12)],
  [3, .20, egg([0, 5.02, .50], [.46, .50, .52])], [3, .16, cone([0, 5.50, .40], [0, 5.16, -.04], .13, .24)], [3, .16, egg([.30, 4.72, .56], [.20, .32, .32])], [3, .14, egg([0, 4.62, .76], [.34, .24, .28])],      // skull, crest, jaw muscle
  [4, .22, cone(at(S, D, -.02, 0, .04), at(S, D, .52, OUT[0] * .10, OUT[1] * .10), .42, .24)], [4, .16, cone(S, E, .34, .26)], [4, .12, egg(at(S, D, .66, 0, 0, .16), [.23, .44, .21], 0, SPREAD)], [4, .12, egg(at(S, D, .58, 0, 0, -.18), [.25, .54, .22], 0, SPREAD)],      // shoulder cap, biceps, triceps
  [5, .16, cone(at(E, D, -.02), at(E, D, 1.24), .25, .145)], [5, .10, egg(at(E, D, .02, 0, 0, -.17), [.13, .17, .13])], [5, .14, egg(at(E, D, .36, OUT[0] * .10, OUT[1] * .10, .06), [.20, .46, .22], 0, SPREAD)], [5, .14, egg(at(E, D, .34, -OUT[0] * .09, -OUT[1] * .09, -.05), [.18, .42, .22], 0, SPREAD)],      // elbow and the two forearm muscles
  [6, .10, egg(at(W, D, .06), [.13, .16, .17], 0, SPREAD)],
  [7, .22, cone(HP, KN, .47, .29)], [7, .16, egg([.62, 1.82, .18], [.36, .56, .32], -.10)], [7, .14, egg([.46, 1.76, -.20], [.30, .50, .27], .12)], [7, .10, egg([.40, 1.42, .14], [.18, .26, .18])],      // thigh: front, back, and the teardrop above the knee
  [8, .10, egg([.56, 1.20, .19], [.20, .22, .16])], [8, .16, cone(KN, AN, .27, .165)], [8, .13, egg([.61, .84, -.15], [.21, .40, .22], .1)], [8, .13, egg([.48, .80, -.13], [.18, .34, .20], .1)], [8, .10, cone([.56, 1.05, .15], [.56, .30, .13], .11, .08)],      // kneecap, calf, shin
  [9, .12, egg([.56, .10, .03], [.18, .15, .22])],
];
const GROOVE = [[.09, .16, cone([0, 2.55, -.62], [0, 4.25, -.98], .07, .10)], [.06, .12, cone([0, 3.35, .86], [0, 4.05, .80], .035, .05)]];      // spine and breastbone
const sided = j => j > 3;
function bodySDF(x, y, z) {
  const X = Math.abs(x); let d = 9; for (const [, k, f] of HALF) d = smin(d, f(X, y, z), k); for (const [r, k, f] of GROOVE) d = -smin(-d, f(X, y, z) + r * 0.2, k);
  return d + noise3(x * 1.9 + 5, y * 1.9, z * 1.9) * 0.030;      // nobody is perfectly symmetrical
}
// One mesh for the whole coat. aLen is hair length, aFlow which way hair lies, aCoat the place on a body with its arms down.
export function sculptBody(coarse) {
  const s = coarse ? 0.105 : 0.078, m = surfaceNets(bodySDF, -3.45, -0.12, -1.5, Math.ceil(6.9 / s), Math.ceil(5.95 / s), Math.ceil(2.85 / s), s), n = m.pos.length / 3, P = m.pos, nor = new Float32Array(n * 3), len = new Float32Array(n), flow = new Float32Array(n * 3), coat = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const cs = Math.cos(-SPREAD), sn = Math.sin(-SPREAD);
  for (let i = 0; i < n; i++) {
    let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], g; const e = 0.03;
    for (let it = 0; it < 3; it++) { g = [bodySDF(x + e, y, z) - bodySDF(x - e, y, z), bodySDF(x, y + e, z) - bodySDF(x, y - e, z), bodySDF(x, y, z + e) - bodySDF(x, y, z - e)]; const l = Math.hypot(...g) || 1; g = g.map(v => v / l); if (it < 2) { const d = bodySDF(x, y, z) * 0.9; x -= g[0] * d; y -= g[1] * d; z -= g[2] * d; } }
    P.set([x, y, z], i * 3); nor.set(g, i * 3);
    // How strongly each joint pulls on this point: the nearer a joint's own muscles, the stronger.
    const X = Math.abs(x), near = new Float32Array(10).fill(9); for (const [j, , f] of HALF) near[j] = Math.min(near[j], f(X, y, z)); const low = Math.min(...near);
    let best = [...near].map((d, j) => [Math.exp(-(d - low) * 11), j]).sort((a, b) => b[0] - a[0]).slice(0, 4); const sum = best.reduce((a, b) => a + b[0], 0); best = best.map(([w, j]) => [w / sum, j]);
    best.forEach(([w, j], k) => { si[i * 4 + k] = sided(j) && x < 0 ? j + 6 : j; sw[i * 4 + k] = w; });
    const W2 = j => best.reduce((a, b) => a + (b[1] === j ? b[0] : 0), 0), arm = W2(4) + W2(5) + W2(6), leg = W2(7) + W2(8) + W2(9), head = W2(3), side = Math.sign(x) || 1;
    const f = [side * D[0] * arm, -1 + arm * (1 + D[1]), -0.22 * (1 - arm) * (z < 0.2 ? 1 : -0.2)], fl = Math.hypot(...f); flow.set(f.map(v => v / fl), i * 3);
    const dx = X - S[0], dy = y - S[1]; coat.set([lerp(x, side * (S[0] + dx * cs - dy * sn), arm), lerp(y, S[1] + dx * sn + dy * cs, arm), z], i * 3);
    // Long on the shoulders, forearms and back; short on the chest, belly and inner limbs; none on the face, palms or feet.
    const front = smooth(0.25, 0.75, z) * (1 - head) * (1 - arm) * (1 - leg), under = smooth(-0.2, -0.9, g[1]) * (arm > 0.5 ? 1 : 0);
    let L = 0.27 + 0.10 * smooth(3.7, 4.3, y) * (1 - head) + 0.10 * W2(5) + 0.10 * under * W2(5) + 0.05 * smooth(-0.3, -0.8, z) - 0.15 * front * smooth(2.6, 3.4, y) - 0.05 * leg;
    const fx = X / 0.365, fy = (y - 4.86) / (y > 4.86 ? 0.20 : 0.50), face = head > 0.2 || W2(2) > 0.5 ? smooth(1.12, 0.92, Math.hypot(fx, fy)) * smooth(0.62, 0.80, z) : 0;
    L = lerp(L, 0.16 + 0.05 * smooth(5.2, 5.5, y), head * 0.85) * (1 - face) * smooth(0.10, 0.24, y); if (W2(6) > 0.4) L *= smooth(1, 0.4, W2(6));
    len[i] = Math.max(0, L); if (face > 0) { const k = face * 0.10; P[i * 3] -= g[0] * k; P[i * 3 + 1] -= g[1] * k; P[i * 3 + 2] -= g[2] * k; }      // tuck in behind the face
  }
  return { pos: P, idx: m.idx, nor, len, flow, coat, si, sw };
}

// ---------- BARE SKIN ----------
// Mesh a small shape finely. add: volumes to melt together. cut: volumes to press in. Both are [softness, volume].
export function sculptPart(add, cut, box, s, rough = 0.004, late = []) {
  const f = (x, y, z) => { let d = 9; for (const [k, v] of add) d = smin(d, v(x, y, z), k); for (const [k, v] of cut) d = -smin(-d, v(x, y, z), k); for (const [k, v] of late) d = smin(d, v(x, y, z), k); return d + noise3(x * 9, y * 9 + 3, z * 9) * rough; };
  const [x0, y0, z0, x1, y1, z1] = box, m = surfaceNets(f, x0, y0, z0, Math.ceil((x1 - x0) / s) + 1, Math.ceil((y1 - y0) / s) + 1, Math.ceil((z1 - z0) / s) + 1, s), n = m.pos.length / 3, nor = new Float32Array(n * 3), e = s * 0.4;
  for (let i = 0; i < n; i++) { let [x, y, z] = m.pos.subarray(i * 3, i * 3 + 3), g; for (let it = 0; it < 3; it++) { g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]; const l = Math.hypot(...g) || 1; g = g.map(v => v / l); if (it < 2) { const d = clamp(f(x, y, z), -s, s); x -= g[0] * d; y -= g[1] * d; z -= g[2] * d; } } m.pos.set([x, y, z], i * 3); nor.set(g, i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(new THREE.BufferAttribute(m.idx, 1)); return g;
}
const both = f => (x, y, z) => f(Math.abs(x), y, z);
// The upper face, in the head's own space: heavy brow over deep sockets, wide cheekbones, flat broad nose and a muzzle.
export const face = s => sculptPart([
  [.10, egg([0, .06, .16], [.43, .46, .40])], [.10, egg([0, -.10, .32], [.34, .40, .24])], [.07, both(cone([.03, .118, .605], [.23, .180, .575], .072, .090))], [.07, both(cone([.23, .180, .575], [.40, .05, .33], .090, .06))],
  [.08, both(cone([.24, -.085, .50], [.40, -.02, .28], .105, .10))], [.06, cone([0, .11, .60], [0, -.06, .655], .055, .066)], [.05, egg([0, -.115, .695], [.080, .066, .062])], [.035, both(egg([.080, -.135, .660], [.058, .050, .062]))],
  [.09, egg([0, -.235, .47], [.30, .15, .24])], [.05, both(cone([0, -.268, .700], [.16, -.290, .645], .050, .050))], [.05, both(cone([.16, -.290, .645], [.265, -.325, .50], .050, .045))],
], [[.05, both(egg([.180, .035, .665], [.098, .058, .095]))], [.018, both(egg([.046, -.168, .725], [.028, .020, .040], .5))], [.035, both(cone([.115, -.10, .665], [.245, -.27, .60], .010, .014))], [.02, cone([0, -.19, .735], [0, -.25, .745], .012, .010)], [.03, both(cone([.02, .245, .56], [.22, .285, .48], .010, .010))], [.03, cone([0, .22, .62], [0, .13, .67], .012, .010)], [.03, egg([0, -.46, .52], [.30, .125, .34])]], [-.56, -.46, -.10, .56, .60, .86], s, .005, [[.022, both(cone([.090, .044, .606], [.270, .074, .548], .028, .030))], [.022, both(cone([.105, .008, .598], [.255, .000, .550], .020, .020))], [.018, both(cone([.12, -.030, .605], [.235, -.045, .565], .012, .010))]]);      // lids, and the bags under his eyes
// The lower jaw, in its own space.
export const mandible = s => sculptPart([[.07, both(cone([.31, .02, .02], [.21, -.165, .30], .075, .095))], [.07, both(cone([.21, -.165, .30], [0, -.200, .42], .095, .105))], [.05, both(cone([0, -.128, .515], [.15, -.130, .45], .046, .044))], [.05, both(cone([.15, -.130, .45], [.24, -.10, .30], .044, .040))], [.06, egg([0, -.245, .43], [.11, .085, .09])]], [[.025, both(cone([0, -.175, .56], [.12, -.18, .50], .012, .010))]], [-.46, -.42, -.12, .46, .16, .66], s);
// A hand with a long palm, knuckles, and a thumb pad. A foot with a heel, an arch and five toes.
export const palm = (side, s) => sculptPart([[.05, cone([0, .06, 0], [0, -.04, 0], .115, .12)], [.07, cone([0, -.06, -.10], [0, -.24, -.135], .085, .075)], [.07, cone([0, -.06, 0], [0, -.26, 0], .090, .078)], [.07, cone([0, -.06, .09], [0, -.24, .13], .085, .075)], [.045, cone([side * .025, -.27, -.158], [side * .025, -.28, .158], .052, .055)], [.05, cone([-side * .03, -.02, .13], [-side * .05, -.10, .23], .080, .068)]], [[.03, egg([-side * .13, -.15, 0], [.07, .11, .10])]], [-.28, -.42, -.32, .28, .24, .36], s, .005);
export const sole = (side, s) => { const toes = [0, 1, 2, 3, 4].map(k => { const x = -side * (.215 - k * .112), r = .098 - k * .013, z = .76 - k * k * .017; return [.03, cone([x * .92, -.075 + (.098 - r) * -.6, z - .16], [x, -.105 + (r - .06) * .4, z + .02], r * .92, r)]; });
  return sculptPart([[.09, cone([0, .16, -.02], [0, .02, -.02], .155, .165)], [.08, egg([0, -.06, -.13], [.155, .125, .17])], [.10, cone([side * .05, .0, .06], [-side * .02, -.04, .46], .145, .125)], [.08, cone([-side * .15, -.065, .48], [side * .17, -.085, .40], .115, .095)], ...toes], [[.05, egg([-side * .20, -.19, .16], [.10, .075, .20])], [.02, (x, y, z) => y + .180]], [-.46, -.30, -.42, .46, .42, 1.0], s, .006); };

// ---------- TEETH ----------
// One tooth, standing on the gum with its crown up: a rounded box in cross-section whose size changes with height.
// kind 0 is a chisel-edged incisor, 1 a curved canine, 2 a grinding tooth with cusps. chip breaks off the end.
function tooth(kind, w, d, h, seed, chip = 0) {
  const S = 14, R = 12, pos = [], at = [], idx = [], top = 1 - chip;
  for (let j = 0; j <= R; j++) for (let k = 0; k < S; k++) {
    const t = j / R * top, a = k / S * 6.28318, c = Math.cos(a), s = Math.sin(a), sq = kind === 2 ? 0.55 : 0.8; let x = Math.sign(c) * Math.abs(c) ** sq, z = Math.sign(s) * Math.abs(s) ** sq, y = t * h, W, D, lean = 0;
    if (kind === 0) { W = w * (0.74 + 0.30 * Math.sin(Math.min(1, t * 1.2) * 1.5)) * (t > 0.94 ? 1 - (t - 0.94) * 3 : 1); D = d * (1 - 0.80 * t ** 1.25); lean = -d * 0.55 * t * t; }
    else if (kind === 1) { const q = Math.sqrt(Math.max(0, 1 - t ** 1.7)); W = w * (0.86 + 0.24 * Math.sin(t * 2.6)) * q; D = d * (0.90 + 0.20 * Math.sin(t * 2.4)) * q * (s < 0 ? 1.1 : 0.95); lean = -h * 0.16 * t * t; if (Math.abs(s) < 0.35) z *= 1.15; }
    else { const e = t > 0.86 ? 1 - ((t - 0.86) / 0.14) ** 2 * 0.42 : 1; W = w * (0.80 + 0.24 * Math.sin(t * 2.4)) * e; D = d * (0.84 + 0.20 * Math.sin(t * 2.4)) * e; if (t > 0.7) y += h * 0.20 * Math.max(0, Math.sin(a * 2 + 0.8)) * (t - 0.7) / 0.3; }
    const n = 1 + noise3(x * 1.6 + seed * 5, t * 3, z * 1.6) * 0.05; if (chip && j === R) y += noise3(x * 3 + seed, 1, z * 3) * h * 0.10;
    pos.push(x * W * n, y, z * D * n + lean); at.push(t, seed, a);
    if (j < R) { const p = j * S + k, q = j * S + (k + 1) % S; idx.push(p, p + S, q, q, p + S, q + S); }
  }
  const c = pos.length / 3, o = R * S; let x = 0, y = 0, z = 0; for (let k = 0; k < S; k++) { x += pos[(o + k) * 3] / S; y += pos[(o + k) * 3 + 1] / S; z += pos[(o + k) * 3 + 2] / S; idx.push(o + k, c, o + (k + 1) % S); } pos.push(x, y - (kind === 2 ? h * 0.10 : 0), z); at.push(top, seed, 0);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aTooth', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// A whole row on a horseshoe-shaped arch, with gums that climb between the teeth. Upper teeth are in the head's space, lower in the jaw's.
export function dentition(lower) {
  const [rx, rz, z0, gy] = lower ? [.180, .235, .222, -.098] : [.205, .262, .398, -.322], up = lower ? 1 : -1, teeth = [], gumsAdd = [];
  const ROW = lower ? [[5, 0, .024, .020, .064], [15.5, 0, .025, .021, .062], [30, 1, .034, .038, .142], [44, 2, .031, .034, .060], [56, 2, .035, .038, .054], [69, 2, .037, .042, .050]]
    : [[6.4, 0, .035, .024, .082], [19.5, 0, .029, .023, .070], [34.5, 1, .038, .043, .172], [49, 2, .032, .036, .062], [60.5, 2, .036, .040, .056], [72.5, 2, .038, .044, .050]];
  const point = a => [Math.sin(a) * rx, z0 + Math.cos(a) * rz];
  for (const side of [1, -1]) ROW.forEach(([deg, kind, w, d, h], i) => {
    const a = side * deg * Math.PI / 180, [x, z] = point(a), seed = i * 1.7 + (side > 0 ? 0.3 : 4.1) + (lower ? 9 : 0), wob = noise3(seed * 3.1, 2, 5), g = tooth(kind, w, d, h * (1 + wob * 0.10), seed, !lower && side < 0 && kind === 1 ? 0.16 : lower && side > 0 && i === 1 ? 0.22 : 0);
    if (!lower) g.rotateZ(Math.PI).rotateY(Math.PI);                       // hang the upper ones; the hollow of the curve faces back
    const flare = kind === 1 ? 0.13 : 0.05; g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((lower ? 1 : -1) * flare + wob * 0.06, a * 0.92 + wob * 0.12, side * (kind === 1 ? 0.05 : 0.0) + wob * 0.05, 'YXZ')).setPosition(x, gy - up * 0.010, z)); teeth.push(g);
    gumsAdd.push([.018, egg([x, gy - up * 0.016, z], [w * 1.02, 0.022, d * 1.12])], [.016, egg([x * 1.012, gy - up * 0.030, z + 0.004], [w * 0.95, 0.034, d * 1.18])]);      // the root bulges under the gum
  });
  for (let k = -9; k <= 9; k++) { const [x, z] = point(k / 9 * 1.36); gumsAdd.push([.022, egg([x, gy - up * 0.024, z], [.030, .017, .030])]); }
  const gums = sculptPart(gumsAdd, [], [-.27, gy - .085, z0 - .02, .27, gy + .075, z0 + rz + .08], 0.0125, .003);
  return { teeth: merge3(teeth), gums };
}
const merge3 = list => { const pos = [], nor = [], at = [], idx = []; for (const g of list) { const b = pos.length / 3; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); at.push(...g.attributes.aTooth.array); for (const i of g.index.array) idx.push(i + b); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aTooth', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(idx); return g; };
export const tongue = s => sculptPart([[.05, egg([0, -.112, .24], [.105, .036, .17])], [.05, egg([0, -.104, .36], [.080, .026, .080], -.12)]], [[.03, cone([0, -.070, .12], [0, -.072, .42], .010, .006)]], [-.16, -.18, .02, .16, -.03, .48], s, .007);
