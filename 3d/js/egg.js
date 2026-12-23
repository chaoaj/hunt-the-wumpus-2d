// A hidden extra. The signpost where you wake up has a carving of the wumpus, and looking closer opens a stereogram of him:
// a row of outlines on brown fur that turn into his real 3D shape.
import * as THREE from 'three';
import { clamp, rng, smooth } from './util.js';

// Photograph the wumpus as a height map: 0 is the background, up to 1 at the point nearest to you.
export function relief(renderer, wumpus, w, h, { y, tall, roar }) {
  const g = wumpus.group, home = g.parent, scene = new THREE.Scene(), wide = tall * w / h, cam = new THREE.OrthographicCamera(-wide / 2, wide / 2, tall / 2, -tall / 2, 0.1, 6.1);
  const was = { visible: g.visible, pos: g.position.clone(), rot: g.rotation.clone(), roar: wumpus.roar, speed: wumpus.speed, pace: wumpus.pace, yaw: wumpus.yaw, dying: wumpus.dying, low: wumpus.low, crouch: wumpus.crouch, t: wumpus.t }, hidden = [];
  scene.add(g); g.visible = true; g.position.set(0, 0, 0); Object.assign(wumpus, { roar, speed: 0, pace: 0, yaw: 0, dying: 0, low: 0, crouch: 0, t: 0 }); wumpus.update(0.0001);
  g.traverse(o => { if (o.isMesh && o.geometry.attributes.aFlow && o.visible) { o.visible = false; hidden.push(o); } });      // the thin shadow layer has the same shape as the coat
  scene.overrideMaterial = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); cam.position.set(0, y, 3.4); cam.lookAt(0, y, 0); scene.updateMatrixWorld(true);
  const target = new THREE.WebGLRenderTarget(w, h), px = new Uint8Array(w * h * 4), back = renderer.getRenderTarget(), colour = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), auto = renderer.autoClear, shadows = renderer.shadowMap.enabled;
  renderer.shadowMap.enabled = false; renderer.autoClear = true; renderer.setClearColor(0x000000, 1); renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(target, 0, 0, w, h, px);
  const eyes = wumpus.eyes.map(e => { const p = e.getWorldPosition(new THREE.Vector3()).project(cam); return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h]; });
  renderer.setRenderTarget(back); renderer.setClearColor(colour, alpha); renderer.autoClear = auto; renderer.shadowMap.enabled = shadows; target.dispose(); scene.overrideMaterial.dispose();
  hidden.forEach(o => { o.visible = true; }); home.add(g); g.visible = was.visible; g.position.copy(was.pos); g.rotation.copy(was.rot); for (const k of ['roar', 'speed', 'pace', 'yaw', 'dying', 'low', 'crouch', 't']) wumpus[k] = was[k];
  let z = new Float32Array(w * h), lo = 255, hi = 0; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = px[((h - 1 - j) * w + i) * 4]; z[j * w + i] = v; if (v) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  for (let i = 0; i < z.length; i++) z[i] = z[i] ? 0.30 + 0.70 * (z[i] - lo) / Math.max(1, hi - lo) : 0;
  for (let pass = 0; pass < 7; pass++) { const o = z.slice(); for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i; if (!z[k]) continue; let s = 0, n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const v = z[k + b * w + a]; if (v && Math.abs(v - z[k]) < 0.06) { s += v; n++; } } o[k] = s / n; } z = o; }      // smooth the steps, not the edges
  return { z, w, h, eyes };
}

// A strip of brown fur that joins up with itself left to right. Every repeat in the stereogram comes from this.
function furStrip(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), r = rng(26); x.fillStyle = '#2b1a10'; x.fillRect(0, 0, w, h); x.lineCap = 'round';
  const N = Math.round(w * h / 26); for (let i = 0; i < N; i++) {
    const t = i / N, X = r() * w, Y = (r() * 1.08 - 0.06) * h, len = 13 + r() * 20, lock = Math.sin(X / w * 12.566 + Y * 0.035) * 0.35 + (r() - 0.5) * 0.5, tone = r(), k = 0.42 + t * 0.62, base = tone < 0.12 ? [214, 168, 112] : tone < 0.55 ? [139, 88, 50] : tone < 0.82 ? [104, 62, 35] : [62, 36, 21];
    x.strokeStyle = `rgb(${base.map(v => Math.round(Math.min(255, v * k * (0.85 + r() * 0.3)))).join()})`; x.lineWidth = 0.8 + r() * 1.3;
    for (const o of [-w, 0, w]) { x.beginPath(); x.moveTo(X + o, Y); x.quadraticCurveTo(X + o + lock * len * 0.25, Y + len * 0.55, X + o + lock * len * 0.8, Y + len); x.stroke(); }
  }
  return x.getImageData(0, 0, w, h).data;
}
// Line drawing of a height map: bright round the outline, fainter along brows, chest, limbs and fingers. 0 to 1 at each point.
function lines({ z, w, h, eyes }) {
  const out = new Float32Array(w * h), at = (i, j) => i < 0 || j < 0 || i >= w || j >= h ? 0 : z[j * w + i];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const v = at(i, j); if (!v) continue; let rim = 0, bend = 0, dip = 0, n = 0;
    for (let a = 0; a < 16; a++) { const c = Math.cos(a * 0.3927), s = Math.sin(a * 0.3927); if (!at(Math.round(i + c * 4), Math.round(j + s * 4))) rim++; const p = at(Math.round(i + c * 3), Math.round(j + s * 3)); const f = at(Math.round(i + c * 7), Math.round(j + s * 7)); if (p) bend = Math.max(bend, p - v); if (f) { dip += f - v; n++; } }      // a line falls just behind anything that stands in front
    out[j * w + i] = Math.max(smooth(0, 3, rim), smooth(0.022, 0.050, bend) * 0.95, n > 13 ? smooth(0.0045, 0.0105, dip / n) * 0.75 : 0);      // outline, overlap, crease
  }
  for (const [x, y] of eyes) for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) { const d = Math.hypot(i, j), k = Math.round(y + j) * w + Math.round(x + i); if (d < 7) out[k] = d < 2.2 ? 0 : 1; }
  return out;
}
/**
 * Make a stereogram from a row of outlines. Look through the page and each eye settles on a different copy, and the brain takes
 * the two for one thing. Copies set closer together look nearer. The two in the middle lean towards each other, more so wherever he
 * stands out further, so together they make one solid wumpus. The copies on each side repeat their neighbour exactly, so those stay flat.
 */
export function stereogram(shape, w, h, gap, detail) {
  const S = 4, NEAR = 26, W = w * S, strip = furStrip(gap, h), ink = lines(shape), out = new ImageData(w, h), D = out.data, first = w / 2 - gap / 2, top = Math.round((h - shape.h / detail) / 2), many = Math.ceil(w / gap / 2) + 1;      // S: work on slivers of a pixel, for smooth depth
  const row = new Float32Array(W * 3), depth = new Float32Array(W);
  for (let y = 0; y < h; y++) {
    const v = Math.floor((y - top) * detail), inside = v >= 0 && v < shape.h; depth.fill(-1);
    const dab = (X, d, u, line) => { if (X < 0 || X >= W || depth[X] >= d) return; depth[X] = d; const p = (y * gap + u) * 4, k = X * 3; for (let c = 0; c < 3; c++) row[k + c] = strip[p + c] * (1 - line) + [255, 214, 150][c] * line; };
    for (let n = -many + 0.5; n <= many; n++) for (let u = 0; u < gap * S; u++) {
      const x = (first + n * gap) * S + u, U = u / S | 0; dab(x, 0, U, 0); if (!inside) continue;
      const k = v * shape.w + Math.min(shape.w - 1, Math.round((u / S - gap / 2) * detail + shape.w / 2)), z = shape.z[k] || 0; if (!z) continue;
      const X = Math.round(x - Math.sign(n) * 0.5 * z * NEAR * S), pen = Math.abs(n) < 2 ? LINE : 0; for (let a = -1; a <= 2; a++) dab(X + a, z - Math.abs(a) * 1e-4, U, ink[k] * pen);
    }
    for (let i = 0; i < w; i++) for (let c = 0; c < 3; c++) { let t = 0; for (let k = 0; k < S; k++) t += row[(i * S + k) * 3 + c]; D[(y * w + i) * 4 + c] = t / S; }
    for (let i = 0; i < w; i++) D[(y * w + i) * 4 + 3] = 255;
  }
  return out;
}
// The answer: the same shape, lit from the side, for anyone whose eyes don't do stereograms.
export function plain({ z, w, h, eyes }) {
  const out = new ImageData(w, h), D = out.data; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i, v = z[k], gx = v && i && i < w - 1 ? (z[k + 1] || v) - (z[k - 1] || v) : 0, gy = v && j && j < h - 1 ? (z[k + w] || v) - (z[k - w] || v) : 0, l = v ? clamp((0.55 - gx * 34 - gy * 34) / Math.hypot(1, gx * 60, gy * 60) + 0.22) * (0.45 + 0.65 * v) : 0, c = v ? [232, 176, 118] : [36, 24, 16], o = k * 4; for (let a = 0; a < 3; a++) D[o + a] = v ? c[a] * l * 1.25 : c[a]; D[o + 3] = 255; }
  return { image: out, eyes };
}
// Burn his head and shoulders into the plaque: dark where the shape turns away from the light, darkest round the outline.
export function carving({ z, w, h, eyes }) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), im = x.createImageData(w, h), D = im.data, at = (i, j) => z[clamp(j, 0, h - 1) * w + clamp(i, 0, w - 1)];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const v = at(i, j); let rim = 0; for (const [a, b] of [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, -2], [2, -2], [-2, 2]]) rim += Math.abs(!!at(i + a, j + b) - !!v); const e = Math.abs(at(i + 2, j) - at(i - 2, j)) + Math.abs(at(i, j + 2) - at(i, j - 2)), slope = (at(i + 2, j) - at(i - 2, j)) + (at(i, j + 2) - at(i, j - 2));
    let ink = Math.max(smooth(0, 4, rim), v ? smooth(0.02, 0.16, e) * 0.85 : 0, v ? 0.20 + smooth(-0.01, 0.05, slope) * 0.55 : 0); const edge = Math.min(i, j, w - 1 - i, h - 1 - j) / w; ink *= smooth(0.04, 0.10, edge) * (0.8 + 0.2 * Math.sin(i * 0.9 + j * 0.13)); // The wood under him was planed smooth and pale first.
    const grain = 0.86 + 0.10 * Math.sin(j * 0.55 + Math.sin(i * 0.021) * 5) + 0.05 * Math.sin(j * 2.1 + i * 0.03), o = (j * w + i) * 4, k = Math.min(1, ink * 1.1); [[206, 34], [164, 18], [110, 9]].forEach(([a, b], n) => { D[o + n] = a * grain * (1 - k) + b * k; }); D[o + 3] = 255 * smooth(0.0, 0.05, edge + 0.012 * Math.sin(i * 0.2) * Math.sin(j * 0.17));
  }
  x.putImageData(im, 0, 0); for (const [a, b] of eyes) { x.fillStyle = '#f0a020'; x.beginPath(); x.arc(a, b, w * 0.017, 0, 6.3); x.fill(); x.fillStyle = '#140a05'; x.beginPath(); x.arc(a, b, w * 0.007, 0, 6.3); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// LINE: how strongly the outlines show, from 0 (hidden in the fur) to 1.
const GAP = 256, DETAIL = 2, STAND = { y: 2.78, tall: 6.5, roar: 0 }, LINE = 0.62, BUST = { y: 4.72, tall: 2.35, roar: 0 };
export function makeEgg(renderer, wumpus, plaque) {
  const $ = id => document.getElementById(id), at = new THREE.Vector3(), ray = new THREE.Vector3(), p = new THREE.Vector3(); let shape = null, picture = null, shown = false;
  plaque.face.material.map = carving(relief(renderer, wumpus, 384, 384, BUST)); plaque.face.material.needsUpdate = true;
  const draw = () => { const c = $('stereoview'); c.getContext('2d').putImageData(shown ? plain(shape).image : picture, 0, 0); c.setAttribute('aria-label', shown ? 'The 3D shape: the wumpus from the front, standing with his long arms at his sides.' : 'A stereogram. Four pale outlines of the wumpus stand in a row on a sheet of brown fur. Seen with relaxed eyes, the middle two merge into one solid 3D wumpus.'); $('stereoshow').textContent = shown ? 'Back to the stereogram' : 'Show the 3D shape'; };
  $('stereoshow').addEventListener('click', () => { shown = !shown; draw(); });
  return {
    ready() { if (!picture) { const c = $('stereoview'); shape = relief(renderer, wumpus, c.width, c.height, STAND); picture = stereogram(relief(renderer, wumpus, GAP * DETAIL, c.height * DETAIL, { ...STAND, tall: 7.75 }), c.width, c.height, GAP, DETAIL); } shown = false; draw(); },
    near: pos => plaque.group.getWorldPosition(at).distanceTo(p.set(pos.x, pos.y + 1, pos.z)),
    // Does a line from the camera through this point on the screen (-1 to 1) meet the carving?
    hit(camera, x, y) { plaque.group.getWorldPosition(at); ray.set(x, y, 0.5).unproject(camera).sub(camera.position).normalize(); p.copy(at).sub(camera.position); const along = p.dot(ray); return along > 0 && along < 14 && p.addScaledVector(ray, -along).length() < 0.42; },
  };
}
