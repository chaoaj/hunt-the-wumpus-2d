// Hunt the Wumpus 3D. This file starts everything, runs the frame loop and tells the story:
// what happens when you walk into a cave, when an arrow lands, and how a hunt ends.
import * as THREE from 'three';
import { G } from './materials.js';
import { Rules, ADJ, ARROWS } from './rules.js';
import { CAVES, heightAt, toWorld, trail, paintAt, DIRT, solidsNear } from './world.js';
import { makeMaps, makeGround, makeLake, makeGrass, makeTrees, makeBoulders, makeCaves, groundUniforms } from './land.js';
import { makeSky } from './sky.js';
import { cull } from './cull.js';
import { makeEgg } from './egg.js';
import { makePost } from './post.js';
import { makeTextures } from './textures.js';
import { Wumpus, Bats, Puffs } from './actors.js';
import { Ranger } from '../ranger/ranger.js';
import { indoor } from '../ranger/shapes.js';
import { caveInside, mouthPoint, cragAt } from './cavesdf.js';
import { Input } from './input.js';
import { Player, widen } from './player.js';
import { Touch, PHONE } from './touch.js';
import { Pad } from './pad.js';
import { Archery } from './aim.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';
import { clamp, damp, dampAngle, lerp, smooth, wrapAngle } from './util.js';

const $ = id => document.getElementById(id), V3 = THREE.Vector3;
const canvas = $('view');

// The game's version, shown on the title screen. Raise it with every update you publish, and say what changed in release-notes.html.
export const VERSION = '1.2';
$('version').textContent = `Version ${VERSION}`;

// ---------- OPTIONS ----------
const options = { quality: 'auto', sens: 1, vol: 0.7, invert: false, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, names: false, clock: true };
try { Object.assign(options, JSON.parse(localStorage.getItem('wumpus-3d') || '{}')); } catch { /* private browsing */ }
const TIERS = {
  low: { grass: 0.25, msaa: 0, ratio: 0.8, shadow: 1024, contact: false }, medium: { grass: 0.4, msaa: 2, ratio: 1, shadow: 2048, shadowEvery: 2 },
  phone: { grass: 0.4, msaa: 2, ratio: 1.5, shadow: 1024, contact: false, shadowEvery: 2 },      // what Automatic starts with on a phone or tablet
  high: { grass: 0.6, msaa: 4, ratio: 1.1, shadow: 2048, shadowEvery: 2 },                         // meant to run cool on a laptop
  ultra: { grass: 1, msaa: 4, ratio: 2, shadow: 4096, free: true },                                // free: as many frames a second as the screen can show
};

// ---------- SET THE STAGE ----------
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); }
catch (e) { $('loading').textContent = 'This browser could not start WebGL 2. Try updating it, or turn on hardware acceleration.'; throw e; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 1, 0.1, 2200);
const breathe = () => new Promise(r => setTimeout(r, 0));            // let the page redraw between heavy steps

const rules = new Rules(), input = new Input(canvas), player = new Player(camera), sound = new Sound(), hud = new Hud(rules), touch = new Touch(input), pad = new Pad(input, touch, { lost: () => { if (state === 'play' && !paused) { openDialog('pause'); $('live').textContent = 'The controller was unplugged. The game is paused.'; } } });
scene.onBeforeRender = (r, s, view) => cull(view);      // skip whatever this view can't see
let grass, caves, sky, post, hero, wumpus, bats, puffs, archery;
async function build() {
  const step = async (t, f) => { $('loading').textContent = t; await breathe(); f(); };
  await step('Weathering the stone…', () => makeTextures(renderer, options.quality === 'low' || PHONE ? 512 : 1024));
  await step('Raising the hills…', () => { makeMaps(); scene.add(makeGround(PHONE), makeLake()); });
  await step('Planting the woods…', () => { scene.add(makeTrees(PHONE), makeBoulders(PHONE)); grass = makeGrass(1); scene.add(grass); });
  await step('Carving the caves…', () => { caves = makeCaves(PHONE); scene.add(caves.group); });
  await step('Waking the wumpus…', () => {
    sky = makeSky(scene); post = makePost(renderer); hero = new Ranger(scene, { ground: heightAt }); wumpus = new Wumpus(scene, PHONE); bats = new Bats(scene, PHONE); puffs = new Puffs(scene); egg = makeEgg(renderer, wumpus, caves.plaque); archery = new Archery(scene, player, camera);
    connect();
  });
  try { await document.fonts.load('700 92px "Atkinson Hyperlegible"'); await document.fonts.load('40px "Pirata One"'); } catch { /* fall back to system fonts */ }
}

// ---------- GRAPHICS SETTINGS ----------
const tier = () => TIERS[options.quality] || (PHONE ? TIERS.phone : TIERS.high);
let last = 0, frameNo = 0, drawn = -1e4;                             // drawn: when the last picture was finished
let scaleNow = 1, grassNow = 1, frameMs = 16, sinceTune = 0;
function applyQuality() {
  const t = tier(), ratio = Math.min(devicePixelRatio || 1, t.ratio) * (options.quality === 'low' ? 0.8 : 1) * scaleNow;
  const w = Math.max(320, Math.round(innerWidth * ratio)), h = Math.max(200, Math.round(innerHeight * ratio));
  renderer.setSize(w, h, false); post.setSize(w, h, t.msaa, t.contact !== false && scaleNow > 0.7); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  grass.userData.set(t.grass * grassNow); drawn = -1e4;
  if (sky.sun.shadow.mapSize.x !== t.shadow) { sky.sun.shadow.mapSize.set(t.shadow, t.shadow); sky.sun.shadow.map?.dispose(); sky.sun.shadow.map = null; }
}
// Automatic graphics: if frames are slow, draw fewer pixels, then less grass. Climb back when there is room.
function tune(ms, dt) {
  frameMs = lerp(frameMs, Math.min(ms, 100), 0.05); sinceTune += dt; if (options.quality !== 'auto' || sinceTune < 1.6 || document.hidden) return;
  if (frameMs > 21 && (scaleNow > 0.56 || grassNow > 0.3)) { if (scaleNow > 0.72) scaleNow -= 0.1; else if (grassNow > 0.5) grassNow -= 0.25; else if (scaleNow > 0.56) scaleNow -= 0.08; else grassNow = 0.25; }
  else if (frameMs < 17.5 && scaleNow < 1 && sinceTune > 15) scaleNow = Math.min(1, scaleNow + 0.06); else return;
  sinceTune = 0; applyQuality();
}
function applyOptions() {
  player.sensitivity = +options.sens; player.invert = options.invert; player.calm = pad.quiet = options.calm; sound.setVolume(+options.vol); G.uWind.value = options.calm ? 0.35 : 1;
  try { localStorage.setItem('wumpus-3d', JSON.stringify(options)); } catch { /* private browsing */ }
  scaleNow = grassNow = 1; if (post) applyQuality();
}

// ---------- STATE ----------
let state = 'title';                 // title | play | scene | over
let egg, flail = 0, paused = false, hour = 16.6, hourTo = null, cine = null, inside = -1, near = -1, beast = null, duel = null, chaseRest = 0, edgeSaid = 0, tip = 0, introT = 0;
const LOOK = new V3(), EYE = new V3(), t1 = new V3(), t2 = new V3();

function newHunt() {
  rules.newGame(); caves.reset(rules); archery.reset(); bats.stop(); wumpus.group.visible = false; wumpus.dying = 0; wumpus.roar = 0; beast = duel = null; archery.beast = null; cine = null; puffs.life.fill(0);
  const c = CAVES[rules.start], [x, z] = toWorld(c, 0, 19); player.reset(x, z, c.yaw); hero.show(true); hero.fresh = true; inside = -1;
  caves.explore(rules.start); hero.setQuiver(rules.arrows); hud.vitals(); post.u.fade.value = 0; post.u.hurt.value = 0; state = 'play'; tip = 0;
  hud.card(`Cave ${rules.label(rules.start)}`);
  hud.say(['You wake at the mouth of a cave with five arrows.', ...rules.tell(rules.start)], 8);
}
// Run a short scripted scene. fn gets the time so far and may take over the camera.
function play(seconds, fn, done) { cine = { t: 0, seconds, fn, done }; state = 'scene'; player.aiming = false; player.route = null; archery.release(); archery.on = false; player.vel.set(0, 0, 0); player.gliding = false; }

// ---------- WALKING INTO CAVES ----------
function enterCave(i) {
  const c = CAVES[i], n = rules.label(i), first = !rules.visited.has(i), r = rules.enter(i);
  if (first) hud.card(`Cave ${n}`);
  if (r.type === 'wumpus') { wumpus.pos.set(...(([x, z]) => [x, c.y, z])(toWorld(c, 0, -3.4))); wumpus.yaw = c.yaw; return faceHim(i); }
  if (r.type === 'pit') return fallIn(c, n);
  if (r.type === 'bat') return carried(c, n, r.to);
  if (!caves.isLit(i)) { caves.explore(i); sound.explore(); } 
  senseAloud(r.senses); hud.say([first ? `Cave ${n} is safe.` : `Cave ${n}.`, ...rules.tell(i)]);
}
function senseAloud(s) { if (s.includes('wumpus')) sound.smell(); if (s.includes('bat')) sound.rustle(); if (s.includes('pit')) sound.cold(); }

// Face to face in his cave. You have a few seconds to shoot him or get out before he attacks.
function faceHim(i) {
  const c = CAVES[i]; caves.unveil(i); caves.glow(i, 0.55); player.route = null; wumpus.group.visible = true; wumpus.dying = wumpus.speed = 0; wumpus.crouch = wumpus.low = 0; beast = null; near = i;
  duel = { i, t: 0, limit: input.touch ? 8 : 6, foe: { kind: 'beast', pos: new V3(), vel: new V3() } }; archery.beast = duel.foe; duel.foe.pos.set(wumpus.pos.x, c.y + 2.7, wumpus.pos.z); if (archery.lock) archery.lock = duel.foe;
  sound.roar(0.1); player.shake = 0.8; hud.say(`The wumpus is in cave ${rules.label(i)}, and he is awake! Shoot him or run. You have ${duel.limit} seconds.`, 4);
}
function runDuel(dt) {
  const d = duel, c = CAVES[d.i], p = wumpus.pos, dx = player.pos.x - p.x, dz = player.pos.z - p.z, gap = Math.hypot(dx, dz) || 1; d.t += dt;
  if (inside !== d.i) {                                       // you got out: he comes after you, and you can shoot him in the open
    duel = null; rules.wake(); hud.say('You get out, and the wumpus comes charging after you!', 4); loose(0); beast.hit = 2.2; chaseRest = 5; return lastArrow();
  }
  // He rears up and roars, then closes in slowly.
  wumpus.roar = damp(wumpus.roar, d.t < 1.6 || d.t > d.limit - 0.8 ? 1 : 0.35, 5, dt); wumpus.yaw = dampAngle(wumpus.yaw, Math.atan2(dx, dz), 4, dt);
  wumpus.speed = damp(wumpus.speed, d.t > 1.6 && gap > 5 ? 0.8 : 0, 5, dt); p.x += Math.sin(wumpus.yaw) * wumpus.speed * dt; p.z += Math.cos(wumpus.yaw) * wumpus.speed * dt; p.y = c.y;
  d.foe.pos.set(p.x, p.y + 2.7, p.z); if (d.t >= d.limit) { duel = null; archery.beast = null; rules.end('lost'); eaten(c, rules.label(d.i)); }
}

function eaten(c, n) {
  hero.show(false); const from = wumpus.pos.clone(); wumpus.speed = 0; wumpus.yaw = Math.atan2(player.pos.x - from.x, player.pos.z - from.z); indoor.value = 1; const to = player.pos.clone();
  play(2.2, (t, dt) => {      // he springs
    if (cine.last < 0.1 && t >= 0.1) { sound.roar(); player.shake = 1.2; }
    EYE.set(to.x, to.y + 1.5, to.z); LOOK.copy(wumpus.pos); LOOK.y += 3; aimCamera(EYE, LOOK, 9, dt);
    const k = smooth(0.35, 1.0, t); wumpus.pos.lerpVectors(from, to, k * k * 0.7); wumpus.pos.y = c.y + Math.sin(k * Math.PI) * 0.4; wumpus.roar = 1; wumpus.crouch = 0.8 * k;
    post.u.fade.value = smooth(0.8, 1.1, t);
  }, () => finish('lost', 'The wumpus ate you', `You found him in cave ${n}, but he was faster than you.`));
}
function fallIn(c, n) {
  caves.unveil(c.i); caves.glow(c.i, 0.55); const k = groundUniforms.uPits.value.find(p => Math.hypot(p.x - c.x, p.y - c.z) < 4), [hx, hz] = toWorld(c, 0, -1), pits = caves.pits, calm = options.calm; k.z = 0.01; pits.open(hx, c.y, hz);
  player.hole = { x: hx, z: hz, r: 4.2 }; rules.known.set(c.i, 'pit'); hud.say([`You walk into cave ${n}.`, 'The floor gives way!'], 4); sound.cold(); player.shake = 0.5;
  const from = player.pos.clone(), DROP = 0.95, TOP = 25, soon = TOP / 10.5, off = new V3(), end = calm ? 2.8 : 6.6;
  play(end, (t, dt) => {
    const hit = at => cine.last < at && t >= at; if (t > 0.12) k.z = 4.45;                      // from here the floor is loose slabs, still sitting in place
    if (hit(0.15)) { sound.stomp(0.5); player.shake = 0.6; } if (hit(0.5)) { sound.stomp(0.75); player.shake = 0.9; } if (hit(DROP)) { sound.stomp(1); sound.fall(); player.shake = 1.3; }
    if (t > 0.15 && t < 1.7 && Math.random() < 0.55) puffs.burst(t1.set(hx + (Math.random() - 0.5) * 8, c.y - Math.max(0, t - 1) * 4, hz + (Math.random() - 0.5) * 8), 2, 1.5, 0.6, 1.3, [0.24, 0.2, 0.17]);
    // He drops with the middle slab, and stops gaining speed after a couple of seconds.
    const g = smooth(0.1, 0.8, t), f = Math.max(0, t - DROP), P = player.pos; P.x = lerp(from.x, hx, g); P.z = lerp(from.z, hz, g); P.y = c.y - (f < soon ? 5.25 * f * f : 5.25 * soon * soon + TOP * (f - soon)); player.grounded = f <= 0; player.vel.y = -Math.min(TOP, 10.5 * f); flail = smooth(0.05, 0.5, f);
    if (f > 0.7 && !calm) for (let i = 0; i < 2; i++) { const a = Math.random() * 6.28, d = 1.5 + Math.random() * 2; puffs.add(t1.set(hx + Math.cos(a) * d, P.y - 6 - Math.random() * 6, hz + Math.sin(a) * d), t2.set(0, 0, 0), 0.05 + Math.random() * 0.07, 1.6, [0.55, 0.75, 0.8], 0); }
    pits.update(t, camera);
    // The camera watches from the edge, dives after him, then drops past him to look back up at the shrinking way out.
    const dive = calm ? 0 : smooth(DROP + 0.1, DROP + 1.0, t), pass = smooth(2.7, 3.9, t), sink = smooth(3.9, 6.4, t);
    const rel = (x, y, z) => { const [ax, az] = toWorld(c, x, z); return off.set(ax - c.x, y, az - c.z); };
    rel(lerp(lerp(1.0, -1.0, pass), -0.4, sink) + 2.3 * Math.sin(Math.PI * pass), lerp(lerp(3.9, -2.9, pass), -6.0, sink), lerp(lerp(2.0, -1.7, pass), -0.9, sink)).add(P); const [ex, ez] = toWorld(c, 1.5, 4.3); EYE.set(ex, c.y + 3.0, ez).lerp(off, dive);
    LOOK.copy(P); LOOK.y += lerp(1, 0.75, dive); if (calm) LOOK.y = Math.max(LOOK.y, c.y - 9); aimCamera(EYE, LOOK, t < DROP + 0.15 ? 7 : lerp(9, 50, smooth(DROP + 0.15, DROP + 0.9, t)) + (dive >= 1 ? 9 : 0), dt);
    post.u.fade.value = calm ? smooth(1.5, 2.5, t) : smooth(5.2, 6.4, t);
  }, () => { flail = 0; finish('lost', 'You fell into a bottomless pit', `Cave ${n} had no floor. You are still falling.`); });
}
function carried(c, n, to) {
  caves.unveil(c.i); caves.glow(c.i, 0.42); const d = CAVES[to], [mx, mz] = toWorld(c, 0, 14), [ex, ez] = toWorld(d, 0, 20), m = rules.label(to), start = player.pos.clone();
  hud.say([`Super bats in cave ${n} grab you and whisk you away!`], 4); sound.bats(); bats.start(t1.copy(start).setY(start.y + 2));
  const A = new V3(mx, c.y + 3, mz), B = new V3(ex, heightAt(ex, ez), ez), high = Math.max(A.y, B.y) + 34, len = A.distanceTo(B), seconds = options.calm ? 2.4 : 3.2 + len / 48;
  play(seconds, (t, dt) => {
    const p = player.pos, k = smooth(0.9, seconds, t), was = t2.copy(p).clone();
    if (t < 1) p.lerpVectors(start, A, smooth(0.1, 1, t)); else { p.lerpVectors(A, B, k); p.y = lerp(A.y, B.y, k) + Math.sin(k * Math.PI) * (high - Math.max(A.y, B.y)); }
    p.y = Math.max(p.y, heightAt(p.x, p.z)); player.grounded = false; player.yaw = dampAngle(player.yaw, Math.atan2(B.x - A.x, B.z - A.z), 4, dt); if (Math.floor(t * 1.3) !== Math.floor((t - dt) * 1.3)) sound.bats();
    t2.copy(p); t2.y += 2.5; bats.update(dt, t2, 0.7, 0, was.subVectors(p, was)); caves.glow(c.i, t > 1.5 ? 0 : 0.42);
    if (options.calm) { post.u.fade.value = smooth(0.3, 0.8, t) * smooth(seconds, seconds - 0.5, t); LOOK.copy(t > 1 ? B : p); LOOK.y += 1.5; EYE.set(...(t > 1 ? toWorld(d, 2, 28) : toWorld(c, 3, 24)).flatMap((q, i) => i ? [LOOK.y + 3, q] : [q])); aimCamera(EYE, LOOK, 99, dt); return; }
    const a = Math.atan2(B.x - A.x, B.z - A.z) + 0.5; EYE.set(p.x - Math.sin(a) * 9, p.y + 3.2, p.z - Math.cos(a) * 9); EYE.y = Math.max(EYE.y, heightAt(EYE.x, EYE.z) + 1); for (let k = 0; k < 20 && cragAt(EYE.x, EYE.y, EYE.z) < 2; k++) EYE.y += 0.8; LOOK.set(p.x + Math.sin(a) * 5, p.y + 0.4, p.z + Math.cos(a) * 5); aimCamera(EYE, LOOK, 5, dt);
  }, () => {
    const s = rules.dropAt(to); player.reset(ex, ez, d.yaw); player.camYaw = d.yaw + Math.PI; player.yaw = d.yaw + Math.PI; post.u.fade.value = 0; caves.explore(to); state = 'play'; inside = -1; flyOff = 1.6; flyAt.copy(player.pos).setY(player.pos.y + 3);
    puffs.burst(player.pos, 14, 3, 0.7, 1, [0.42, 0.33, 0.22]); sound.land(8); hud.card(`Cave ${m}`); senseAloud(s); hud.say([`The bats drop you at cave ${m}.`, ...rules.tell(to)], 7);
  });
}
let flyOff = 0; const flyAt = new V3();
let burst = null;                    // bats fleeing a cave after a hit: { at, t }

// ---------- ARROWS LANDING ----------
function connect() {
  Object.assign(archery.events, {
    canDraw: () => { if (rules.arrows > 0) return true; hud.say('Your quiver is empty.'); return false; },
    draw: () => sound.draw(), away: () => hud.say('You put the arrow away.', 2), lock: () => sound.lock(), nothing: () => hud.say('Nothing to lock on to in that direction.', 2),
    shot: p => { rules.arrows--; hero.setQuiver(rules.arrows); hud.vitals(); sound.shoot(p); pad.rumble(0.25, 0.6, 90); },
    picked: () => { rules.arrows = Math.min(ARROWS, rules.arrows + 1); hero.setQuiver(rules.arrows); hud.vitals(); sound.pick(); hud.say(`Arrow recovered. You have ${rules.arrows}.`, 2.5); },
    landed: (r, p, aim = -1) => {
      if (rules.result) return;
      if (r.hit === 'cave') return arrowInCave(r.i);
      if (r.hit === 'beast') return duel ? slayInside() : slayOutside();
      if (r.hit === 'away') hud.say('Your arrow is lost in the mountains.', 3);
      else if (r.hit === 'water') { puffs.burst(p, 8, 2.5, 0.4, 0.7, [0.7, 0.85, 0.9], -4); hud.say('Your arrow is lost in the water.', 3); } else { sound.thunk(); puffs.burst(p, 5, 1.2, 0.3, 0.6, [0.45, 0.38, 0.28]); }
      // A shot at the right cave always disturbs him, even if it hits the rocks, or something on the way.
      const rocks = CAVES.findIndex(c => Math.hypot(c.x - p.x, c.z - p.z) < 23), i = rules.hz[aim] === 'wumpus' ? aim : rocks; if (!duel && !rules.roaming && i >= 0 && rules.hz[i] === 'wumpus') { rules.wake(); hud.say(`${i === rocks ? `Your arrow clatters off cave ${rules.label(i)}` : `Your arrow misses cave ${rules.label(i)}`}, and something roars. He was in there! The wumpus is running for a new cave.`, 7); loose(); }
      lastArrow();
    },
  });
  hero.stepSound = run => { const stone = inside >= 0; sound.step(run, stone); if (run > 0.6 && player.grounded && paintAt(DIRT, player.pos.x, player.pos.z) > 0.4) puffs.burst(player.pos, 2, 0.7, 0.35, 0.8, [0.42, 0.33, 0.22]); };
  player.onJump = () => sound.jump(); player.onGlide = on => sound.sail(on); player.onLand = v => { sound.land(v); if (v > 7) puffs.burst(player.pos, 10, 2.4, 0.5, 0.9, [0.42, 0.36, 0.24]); };
  player.onEdge = () => { if (edgeSaid <= 0) { hud.say('The mountains are too steep. The hunt is back in the valley.', 3); edgeSaid = 12; } };
  wumpus.stomp = p => { const d = p.distanceTo(player.pos), k = clamp(1 - d / 90); sound.stomp(k * k); if (d < 45) pad.rumble(0.7 * (1 - d / 45), 0.1, 90); player.shake = Math.max(player.shake, 0.55 * clamp(1 - d / 40)); puffs.burst(p, 5, 2.6, 1.5, 1.5, [0.40, 0.32, 0.22]); };
  input.onUnlock = () => { if (state === 'play' && !paused) openDialog('pause'); };
}
function lastArrow() { if (!duel && rules.arrows === 0 && !archery.flying.length && !archery.stuck.length && !rules.result && state === 'play') { rules.end('lost'); setTimeout(() => finish('lost', 'You ran out of arrows', 'The wumpus is still out there, and you have nothing left to shoot.'), 1400); } }

function arrowInCave(i) {
  const n = rules.label(i), r = rules.arrowInto(i), at = new V3(...mouthPoint(CAVES[i], 11, 2)); near = -1;
  if (r.type === 'wumpus') return slayInCave(i);
  if (r.type === 'bat') { caves.unveil(i); bats.start(at); burst = { at, t: 0 }; sound.bats(); puffs.burst(at, 22, 5, 1.1, 1.4, [0.24, 0.18, 0.36]); hud.say(`Your arrow scatters the super bats in cave ${n}. That cave is safe now.`); return lastArrow(); }
  sound.thunk(); const lines = [r.type === 'pit' ? `Your arrow flies into cave ${n}, and falls, and falls. There is a bottomless pit in there.` : `Your arrow flies into cave ${n} and hits nothing.`];
  if (r.woke) { lines.push('Something roars. The wumpus is awake and running for a new cave!'); loose(); }
  else if (rules.trace.has(rules.cave)) lines.push(`In cave ${rules.label(rules.cave)} you smelled him. ${rules.clue(rules.cave)}`);
  hud.say(lines, 7); lastArrow();
}

// ---------- THE WUMPUS IN THE OPEN ----------
function loose(start = 8) {
  const { from, to } = rules.roaming, c = CAVES[from], [x, z] = toWorld(c, 0, start), d = Math.hypot(x - player.pos.x, z - player.pos.z); wumpus.group.visible = true; wumpus.pos.set(x, c.y, z); wumpus.yaw = c.yaw; wumpus.dying = 0; wumpus.speed = 0;
  beast = { kind: 'beast', pos: new V3(x, c.y + 2.7, z), vel: new V3(), to, phase: 'out', t: 0, hit: 0, chase: 0 }; wumpus.crouch = wumpus.low = 1; archery.beast = beast; sound.roar(clamp(d / 220)); chaseRest = 0; caves.unveil(from);
}
function runBeast(dt) {
  if (!beast) return;
  const b = beast, p = wumpus.pos, dest = CAVES[b.to], home = CAVES[rules.roaming.from]; b.t += dt; b.hit = Math.max(0, b.hit - dt); chaseRest = Math.max(0, chaseRest - dt);
  const gap = Math.hypot(player.pos.x - p.x, player.pos.z - p.z); let gx, gz, top = 10.5;
  if (b.phase === 'out') { [gx, gz] = toWorld(home, 0, 21); if (Math.hypot(gx - p.x, gz - p.z) < 2.5) b.phase = 'run'; }
  if (b.phase === 'run') {
    [gx, gz] = toWorld(dest, 0, 21); if (Math.hypot(gx - p.x, gz - p.z) < 3.5) b.phase = 'in';
    // If you get close he comes for you, for a while. Caves are too tight for him to follow you into.
    if (gap < 24 && inside < 0 && chaseRest <= 0 && state === 'play') { b.chase += dt; if (b.chase > 7) { chaseRest = 9; b.chase = 0; } gx = player.pos.x; gz = player.pos.z; top = 8.2; if (!b.warned) { b.warned = true; hud.say('The wumpus has seen you. Run, or shoot!', 3); sound.roar(0.1); } } else if (chaseRest <= 0) b.chase = 0;
  }
  if (b.phase === 'in') { [gx, gz] = toWorld(dest, 0, -1.5); top = 7; if (Math.hypot(gx - p.x, gz - p.z) < 1.6 || b.t > 90) return settleBeast(); }
  let dx = gx - p.x, dz = gz - p.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
  if (b.phase === 'run') for (const c of CAVES) {                           // steer round crags and the lake
    const cx = c.x - p.x, cz = c.z - p.z, q = Math.hypot(cx, cz); if (q > 27 || (c === dest && d < 24) || (c === home && b.t < 4)) continue; const ahead = (cx * dx + cz * dz) / q; if (ahead < -0.1) continue; const sgn = Math.sign(cx * dz - cz * dx) || 1, w = smooth(27, 17, q) * 1.9; dx += (-cz / q * -sgn) * -w - cx / q * w * 0.45; dz += (cx / q * -sgn) * -w - cz / q * w * 0.45;
  }
  const lake = Math.hypot(p.x, p.z); if (b.phase === 'run' && lake < 36) { const w = smooth(36, 26, lake) * 1.6; dx += p.x / lake * w; dz += p.z / lake * w; }
  const mouth = b.phase === 'in' ? Math.hypot(p.x - dest.x, p.z - dest.z) < 24 : b.phase === 'out'; wumpus.crouch = mouth ? 1 : 0;      // duck to fit through a cave mouth
  wumpus.yaw = dampAngle(wumpus.yaw, Math.atan2(dx, dz), 4.5, dt); wumpus.speed = damp(wumpus.speed, b.hit > 2.6 ? 0 : top, 2.5, dt);
  const vx = Math.sin(wumpus.yaw) * wumpus.speed, vz = Math.cos(wumpus.yaw) * wumpus.speed; p.x += vx * dt; p.z += vz * dt; p.y = damp(p.y, heightAt(p.x, p.z), 14, dt); b.pos.set(p.x, p.y + 2.7, p.z); b.vel.set(vx, 0, vz); wumpus.roar = damp(wumpus.roar, b.t < 1.4 || b.hit > 2.4 ? 0.9 : 0, 6, dt);
  if (gap < 3.3 && b.hit <= 0 && state === 'play' && inside < 0 && Math.abs(player.pos.y - p.y) < 3.2) {
    b.hit = 3.6; chaseRest = 6; b.chase = 0; const h = rules.hurt(); hud.vitals(); sound.hurt(); pad.rumble(1, 0.8, 320); player.shake = 1; post.u.hurt.value = 1; const k = 1 / (gap || 1); player.vel.set((player.pos.x - p.x) * k * 13, 6, (player.pos.z - p.z) * k * 13); player.grounded = false; player.air = 1;
    if (!h) { play(1.8, t => { post.u.fade.value = smooth(0.7, 1.6, t); player.follow3(0.016); }, () => finish('lost', 'The wumpus caught you', 'He was faster than he looks.')); } else hud.say(`The wumpus knocks you down! ${h} ${h === 1 ? 'heart' : 'hearts'} left.`, 3);
  }
}
function settleBeast() {
  const to = beast.to, n = rules.label(to); beast = null; archery.beast = null; if (archery.lock?.kind === 'beast') archery.release();
  if (rules.settle(inside)) return faceHim(to);
  wumpus.group.visible = false; near = -1; const far = Math.hypot(CAVES[to].x - player.pos.x, CAVES[to].z - player.pos.z);
  if (inside >= 0) { const s = rules.senses.get(inside); senseAloud(s); hud.say(['You hear a rumbling, then silence. He has settled in a new cave.', ...rules.tell(inside)]); } else hud.say(far < 95 ? 'The wumpus squeezes into a new cave. Did you see which one? The smells on your map have changed.' : 'You hear a rumbling, then silence. The wumpus has a new cave, and the smells on your map have changed.');
}

// ---------- WINNING ----------
function slayInCave(i) {
  const c = CAVES[i]; beast = null; archery.beast = null; caves.unveil(i); wumpus.group.visible = true; wumpus.dying = 0; wumpus.crouch = wumpus.low = 1; sound.roar(0.1); hud.say(`Your arrow flies into cave ${rules.label(i)}. Something very large is upset about it.`, 4);
  const [fx, fz] = toWorld(c, 0, 17.5); if (Math.hypot(player.pos.x - fx, player.pos.z - fz) < 8) { const [px, pz] = toWorld(c, -9, 20); player.pos.set(px, heightAt(px, pz), pz); }
  const [sx, sz] = toWorld(c, 0, 4); wumpus.pos.set(sx, heightAt(sx, sz), sz); wumpus.yaw = c.yaw; wumpus.speed = wumpus.pace = 0;
  topple(13.5, 7, 0.4, viewOf(fx, fz, c.yaw));
}
// Killed face to face: he drops where he stands.
function slayInside() {
  const c = CAVES[duel.i], p = wumpus.pos; duel = null; archery.beast = null; rules.end('won'); sound.roar(0.1); hud.say('Your arrow hits him square in the chest!', 4); hero.show(false);
  wumpus.pace = 0; const [ex, ez] = toWorld(c, 2.2, 6.8); topple(0.3, 0, 0, [ex, ez], c.y);
}
function slayOutside() {
  rules.shotRoamingWumpus(); const p = wumpus.pos, yaw = wumpus.yaw, top = Math.max(3, wumpus.speed), far = Math.max(2.5, top * 0.8); beast = null; archery.beast = null; sound.roar(0.1); hud.say('Your arrow finds the wumpus on the run!', 4);
  topple(far, top, 0, viewOf(p.x + Math.sin(yaw) * far, p.z + Math.cos(yaw) * far, yaw));
}
// Find a good place to film from: level or higher ground in front, with nothing in the way.
function viewOf(x, z, yaw) {
  let best = null, bs = 1e9; const y = heightAt(x, z) + 2.4;
  for (const o of [0.45, -0.45, 0, 0.9, -0.9, 1.4, -1.4, 2.2, -2.2]) for (const d of [15, 11.5]) {
    const ex = x + Math.sin(yaw + o) * d, ez = z + Math.cos(yaw + o) * d, ey = heightAt(ex, ez) + 2.8; let s = Math.abs(Math.abs(o) - 0.9) * 1.5 + Math.max(0, y - ey) * 4 + Math.max(0, ey - y - 3) + (d < 15 ? 1 : 0);
    for (let k = 0.1; k < 0.95; k += 0.08) { const px = lerp(ex, x, k), py = lerp(ey, y, k), pz = lerp(ez, z, k); if (cragAt(px, py, pz) < 0.4 || py < heightAt(px, pz) + 0.6) s += 4; for (const q of solidsNear(px, pz)) if (Math.hypot(q.x - px, q.z - pz) < q.r + 1.4) s += 1.5; }
    if (s < bs) { bs = s; best = [ex, ez]; }
  }
  return best;
}
// He staggers on for `left` metres, slowing down, then collapses. He moves only as far as his feet carry him, so nothing slides.
// floor: the height of a cave floor, if he falls indoors.
function topple(left, top, wait, eye, floor) {
  let first = true; const yaw = wumpus.yaw, p = wumpus.pos, long = left; wumpus.dying = 0;
  play(10, (t, dt) => {
    const go = wumpus.pace * dt, was = wumpus.dying; if (t > wait) left -= go; if (!was) wumpus.yaw = yaw + Math.sin(t * 3.4) * 0.13 * smooth(0, 1.5, left) * smooth(long, long - 2, left);
    p.x += Math.sin(wumpus.yaw) * go; p.z += Math.cos(wumpus.yaw) * go; p.y = floor ?? heightAt(p.x, p.z);
    wumpus.speed = t < wait || was || left < 0.35 ? 0 : clamp(left * 1.5, 2.6, top); wumpus.crouch = long > 12 && left > 6.5 ? 1 : 0;
    if (was || (t > wait && left < 0.35) || t > 4) wumpus.dying += dt;
    const T = wumpus.dying, hit = at => was < at && T >= at, sx = Math.sin(wumpus.yaw), cz = Math.cos(wumpus.yaw);
    if (T && !was && floor !== undefined) wumpus.slope = wumpus.tilt = 0;
    else if (T && !was) { const rise = (x, z, r) => Math.atan((heightAt(p.x + x * r, p.z + z * r) - heightAt(p.x - x, p.z - z)) / (r + 1)); wumpus.slope = rise(sx, cz, 3.4); wumpus.tilt = rise(cz, -sx, 1); }
    wumpus.roar = smooth(0.1, 0.5, t) * (1 - smooth(0, 0.5, T)) * smooth(0, 3, left + 0.8);
    if (hit(Wumpus.KNEES)) { sound.stomp(0.6); player.shake = 0.5; puffs.burst(t1.set(p.x + sx, p.y, p.z + cz), 16, 4, 1.2, 1.4, [0.46, 0.38, 0.27]); }
    if (hit(Wumpus.GROUND)) { sound.stomp(1); player.shake = 1.1; puffs.burst(t1.set(p.x + sx * 3, p.y, p.z + cz * 3), 40, 7, 2.2, 2, [0.46, 0.38, 0.27]); }
    if (hit(4.2)) sound.win(); if (T > 3.9 && Math.random() < 0.4) puffs.add(t1.set(p.x + sx * 2.4, p.y, p.z + cz * 2.4).add(t2.set((Math.random() - 0.5) * 6, Math.random() * 2, (Math.random() - 0.5) * 6)), t2.set(0, 1.5, 0), 0.22, 2.4, [1.6, 1.25, 0.5], 0.8);
    const [ex, ez] = eye; EYE.set(ex, (floor ?? heightAt(ex, ez)) + (floor === undefined ? 2.4 + smooth(2, 5.5, T) * 2.6 : 2.6), ez); const lie = smooth(0.8, 3.4, T); LOOK.set(p.x + sx * 2 * lie, p.y + lerp(3, 0.8, lie), p.z + cz * 2 * lie); aimCamera(EYE, LOOK, first ? 99 : 3, dt); first = false;
  }, () => finish('won', 'You killed the wumpus', 'Good job, buddy! The valley can sleep tonight.'));
}
function finish(result, title, text) {
  state = 'over'; rules.result = result; hud.vitals(); if (result === 'lost') sound.lose(); $('endh').textContent = title; $('endtext').textContent = text;
  const w = rules.hz.indexOf('wumpus'), where = result === 'won' || w < 0 ? '' : `The wumpus was in cave ${rules.label(w)}. `; $('endfacts').textContent = `${where}You explored ${rules.visited.size} of 20 caves and had ${rules.arrows} ${rules.arrows === 1 ? 'arrow' : 'arrows'} left.`; openDialog('end');
}

// Ease the camera toward a place and a point to look at. Used by scripted scenes.
const camAt = new V3(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
function aimCamera(eye, look, rate, dt) {
  const k = rate > 50 ? 1 : 1 - Math.exp(-rate * dt); camera.position.lerp(eye, k); m4.lookAt(camera.position, look, camAt.set(0, 1, 0)); q.setFromRotationMatrix(m4); camera.quaternion.slerp(q, Math.min(1, k * 1.6));
  if (player.shake > 0 && !options.calm) { const s = player.shake ** 2 * 0.1; camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; } player.shake = Math.max(0, player.shake - dt * 1.4);
  const fov = widen(52, camera.aspect); if (Math.abs(camera.fov - fov) > 0.1) { camera.fov = damp(camera.fov, fov, 5, dt); camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
}

// ---------- MENUS ----------
const anyOpen = () => document.querySelector('dialog[open]');
function openDialog(id) {
  paused = true; input.active = false; input.clear(); touch.reset(); input.release(); if (id === 'options') fillOptions();
  const d = $(id); d.dataset.from = anyOpen()?.id || ''; if (!d.open) d.showModal(); if (id === 'map') hud.draw($('bigmap'), player, true, beast);
}
function resume() { paused = false; input.active = state !== 'title'; input.clear(); last = 0; if (state !== 'title') { canvas.focus({ preventScroll: true }); if (!input.noLock) input.grab(); } }
// Sound may only start from a real press, and some browsers don't count a controller button, so try again on the next one that does.
for (const t of ['keydown', 'pointerup']) addEventListener(t, () => { if (state !== 'title') sound.start(); });
document.addEventListener('click', e => { const o = e.target.closest('[data-open]'), c = e.target.closest('[data-close]'); if (o) openDialog(o.dataset.open); if (c) c.closest('dialog').close(); });
document.querySelectorAll('dialog').forEach(d => {
  d.addEventListener('close', () => { if (!anyOpen()) { if (state === 'over') openDialog('end'); else resume(); } });
  d.addEventListener('cancel', e => { if (d.id === 'end') e.preventDefault(); });
  // The key that opened a panel closes it too.
  d.addEventListener('keydown', e => { if (e.target.matches('input,select')) return; const k = { map: 'KeyM', help: 'KeyH', pause: 'KeyP', stereo: 'KeyX' }[d.id]; if (e.code === k) { e.preventDefault(); d.close(); } if (d.id === 'end' && e.code === 'KeyN') again(); });
});
function again() { state = 'play'; paused = false; document.querySelectorAll('dialog[open]').forEach(d => d.close()); newHunt(); }
$('again').onclick = again; $('restart').onclick = again;
const FIELDS = { quality: 'quality', sens: 'sens', vol: 'vol', invert: 'invert', calm: 'calm', names: 'names', clock: 'clock' };
function fillOptions() { for (const [id, k] of Object.entries(FIELDS)) { const e = $(id); e.type === 'checkbox' ? (e.checked = options[k]) : (e.value = options[k]); } }
for (const [id, k] of Object.entries(FIELDS)) $(id).addEventListener('input', e => { options[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; applyOptions(); });
addEventListener('resize', () => post && applyQuality());
// Phones switch apps and drop the graphics card without warning. Pause when hidden, and repaint the textures if they are lost.
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play' && !paused) openDialog('pause'); });
canvas.addEventListener('webglcontextrestored', () => makeTextures(renderer, PHONE ? 512 : 1024));
// Full screen, where the browser allows it. iPhones only offer it from the home screen.
const full = document.documentElement, canFull = !!(full.requestFullscreen || full.webkitRequestFullscreen);
document.querySelectorAll('[data-full]').forEach(b => { b.hidden = !canFull || !PHONE; b.onclick = () => { if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document); else (full.requestFullscreen || full.webkitRequestFullscreen).call(full)?.catch?.(() => {}); }; });

// ---------- EACH FRAME ----------
function takeInput(dt) {
  if (input.hit('cancel') && atCarving()) return lookCloser();
  if (input.hit('pause')) return openDialog('pause'); if (input.hit('map')) return openDialog('map'); if (input.hit('help')) return openDialog('help');
  if (input.hit('repeat')) { const i = inside >= 0 ? inside : near; hud.say(i >= 0 && rules.visited.has(i) ? [inside >= 0 ? '' : `In cave ${rules.label(i)}:`, ...rules.tell(i)] : 'You sense nothing out here. Step into a cave.'); }
  if (input.hit('time')) { const hours = [6.6, 10.5, 16.6, 18.5, 22.5], k = hours.findIndex(n => n > hour + 0.3); hourTo = k < 0 ? hours[0] + 24 : hours[k]; hud.say(['Sunrise.', 'Morning.', 'Golden hour.', 'Sunset.', 'Night.'][Math.max(k, 0)], 2); }
  if (input.hit('mute')) { options.vol = options.vol > 0 ? 0 : 0.7; applyOptions(); hud.say(options.vol > 0 ? 'Sound on.' : 'Sound off.', 2); }
  for (let k = 0; k < 3; k++) if (input.hit(`trail${k + 1}`)) walkTrail(k);
}
// The carving on the first signpost. Click or tap it, or press X beside it.
const atCarving = () => state === 'play' && !player.aiming && egg.near(player.pos) < 4.2;
function lookCloser() { openDialog('stereo'); $('stereoshow').textContent = 'One moment…'; setTimeout(() => egg.ready(), 40); }
const onCarving = (x, y) => state === 'play' && !paused && !player.aiming && egg.near(player.pos) < 9 && egg.hit(camera, x, y);
addEventListener('mousedown', e => { if (e.target === canvas && e.button === 0 && !input.touch && (input.locked ? onCarving(0, 0) : onCarving(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2))) { e.preventDefault(); e.stopImmediatePropagation(); lookCloser(); } }, true);
let tap = null; addEventListener('pointerdown', e => { tap = e.pointerType !== 'mouse' && e.target.id === 'touch' ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null; }, true);
addEventListener('pointerup', e => { if (tap && e.timeStamp - tap.t < 400 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 14 && onCarving(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2)) lookCloser(); tap = null; }, true);
// The cave whose front step you are nearest to, or -1 out in the open.
function besideCave() { let best = -1, bd = 24; for (const c of CAVES) { const [x, z] = toWorld(c, 0, 13), d = Math.hypot(x - player.pos.x, z - player.pos.z); if (d < bd) { bd = d; best = c.i; } } return best; }
function walkTrail(k) {
  if (rules.result) return; if (near < 0) return hud.say('No signpost close by. Walk to a cave first.', 3);
  const j = ADJ[near][k], pts = [...trail(near, j)]; if (inside >= 0) pts.unshift(toWorld(CAVES[near], 0, 6), toWorld(CAVES[near], 0, 12));
  let i = 0, best = 1e9; if (inside < 0) pts.forEach((p, n) => { const d = Math.hypot(p[0] - player.pos.x, p[1] - player.pos.z); if (d < best && n < pts.length / 2) { best = d; i = n; } });
  const goal = rules.label(j); hud.say(`Following the trail to cave ${goal}. ${input.pad ? 'Hold B to run. Use the stick to stop.' : input.touch ? 'Use the stick to stop.' : 'Hold Shift to run. Move to stop.'}`, 3);
  player.route = { pts, i, face: CAVES[j].yaw + Math.PI, done: ok => { if (ok) player.settleYaw = CAVES[j].yaw + Math.PI; hud.say(ok ? `You are outside cave ${goal}.` : 'Something is in the way.', 3); } };
}
function hints() {
  if (atCarving()) return hud.hint(input.touch ? 'Something is carved here. <b>Tap</b> it to look closer' : `Something is carved here. ${input.pad ? '' : 'Click it, or press '}<kbd>X</kbd> to look closer`);
  if (input.pad) return hud.hint(player.aiming ? (archery.lock ? 'Hold <kbd>RT</kbd>, let go to shoot. <kbd>RB</kbd> next target. <kbd>X</kbd> put away' : '<kbd>RB</kbd> locks on. Hold <kbd>RT</kbd>, let go to shoot. <kbd>X</kbd> put away')
    : tip < 9 ? '<kbd>Left stick</kbd> walk. Hold <kbd>B</kbd> to run. <kbd>A</kbd> jump, hold to glide' : tip < 22 ? 'Hold <kbd>LT</kbd> to aim and lock on, then <kbd>RT</kbd> to shoot' : tip < 32 ? '<kbd>D-pad</kbd> follows a trail. <kbd>Y</kbd> map. <kbd>Start</kbd> pause' : '');
  if (input.touch) return hud.hint(player.aiming ? (archery.lock ? '<b>Tap</b> Shoot, or <b>hold</b> it and let go' : 'Drag to aim. <b>Lock on</b> does it for you')
    : tip < 8 ? '<b>Left thumb</b> walks. Push further to run' : tip < 15 ? '<b>Drag</b> on the right to look around' : tip < 23 ? 'Tap <b>Lock on</b>, then <b>Shoot</b>' : tip < 31 ? 'Tap a trail button to walk there' : '');
  const flat = player.aiming ? (archery.lock ? 'Hold <kbd>left button</kbd> or <kbd>E</kbd> to draw. <kbd>Q</kbd> next target. <kbd>X</kbd> put away' : '<kbd>Q</kbd> locks on. Hold <kbd>left button</kbd> or <kbd>E</kbd> to draw. <kbd>X</kbd> put away')
    : !input.locked && !input.noLock && (input.ever || tip < 25) ? 'Click the view to steer with the mouse' : tip < 9 ? '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk. <kbd>Shift</kbd> run. <kbd>Space</kbd> jump, hold to glide' : tip < 22 ? 'Hold <kbd>right button</kbd> to aim. <kbd>Q</kbd> locks on to a cave' : tip < 32 ? '<kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> follow a trail. <kbd>H</kbd> all controls' : '';
  hud.hint(flat);
}
function update(dt) {
  G.uTime.value += dt; if (hourTo !== null) { hour = Math.min(hour + dt * 2.6, hourTo); if (hour >= hourTo) hourTo = null; } else if (options.clock) hour += dt / 45; if (hour >= 24) { hour -= 24; if (hourTo !== null) hourTo -= 24; } sky.setTime(hour);
  edgeSaid -= dt;
  if (state === 'title') { flyover(dt); return; } sky.escort.hide();
  if (state === 'play') {
    tip += dt; touch.update(dt, player.aiming, !!archery.lock, archery.draw); takeInput(dt); if (paused) return;
    archery.update(dt, input, true); if (!archery.lock) player.look(dt, input);
    if (player.settleYaw !== undefined) { player.camYaw = dampAngle(player.camYaw, player.settleYaw, 4, dt); if (Math.abs(wrapAngle(player.camYaw - player.settleYaw)) < 0.03 || input.dx || player.aiming) player.settleYaw = undefined; }
    // Time runs slowly while you aim in mid-air.
    const slow = player.aiming && !player.grounded && player.pos.y - player.floor() > 1.5 ? 0.3 : 1; player.move(dt * slow, input);
    const now = caveInside(player.pos.x, player.pos.y + 0.9, player.pos.z, 5.8), still = inside >= 0 && caveInside(player.pos.x, player.pos.y + 0.9, player.pos.z, 9) === inside;
    if (now >= 0 && now !== inside && !rules.result) { inside = now; enterCave(now); } else if (now < 0 && !still) inside = -1;
    near = inside >= 0 ? inside : besideCave();
    if (state === 'play') { if (duel) runDuel(dt); else runBeast(dt); } if (state === 'play') { archery.fly(dt * slow); }
    if (state === 'play') player.follow3(dt);
    hints();
  } else if (state === 'scene') { cine.last = cine.t; cine.t += dt; const s = cine; s.fn(s.t, dt); archery.fly(dt); if (s.t >= s.seconds && cine === s) { cine = null; s.done(); } }
  indoor.value = damp(indoor.value, inside >= 0 ? 1 : 0, 4, dt); post.u.hurt.value = damp(post.u.hurt.value, 0, 1.6, dt); post.u.focus.value = player.aim * 0.8; post.u.expo.value = lerp(1, 1.28, indoor.value);
  hero.update(dt, { pos: player.pos, yaw: player.yaw, speed: state === 'play' ? player.speed : 0, vy: player.vel.y, indoors: inside >= 0, ...heading(), grounded: player.grounded, gliding: player.gliding, aiming: player.aiming, draw: archery.draw, hasArrow: rules.arrows > 0, pitch: player.camPitch, flail });
  wumpus.update(dt); if (burst) { burst.t += dt; bats.update(dt, burst.at, 0.7, smooth(0.25, 2.6, burst.t)); if (burst.t > 2.7) { burst = null; bats.stop(); } } if (flyOff > 0) { flyOff -= dt; bats.update(dt, flyAt, 0.9, smooth(1.6, 0, flyOff)); if (flyOff <= 0) bats.stop(); }
  puffs.update(dt); caves.update(dt); caves.pits.near(camera.position); G.uPlayer.value.copy(player.pos); sky.follow(state === 'scene' ? LOOK : player.pos); sound.update(clamp((camera.position.y - 6) / 45), indoor.value, !!(beast || duel), state === 'play' && near >= 0 ? rules.senses.get(near) : []);
  $('hud').classList.toggle('cinema', state !== 'play'); hud.touch = input.touch; hud.pad = input.pad; hud.tick(dt); hud.place(near, inside >= 0); hud.targeting(player, archery, camera); hud.stamina(player.stamina, player.tired); hud.beast(duel?.foe || beast, player, duel ? duel.limit - duel.t : undefined); hud.names(options.names, camera, caves);
  if ((miniT -= dt) <= 0) { miniT = 0.08; hud.draw($('mini'), player, false, beast); }
}
// Which way the ranger is moving, measured from the way he faces.
function heading() { const v = player.vel, m = Math.hypot(v.x, v.z); if (m < 0.3) return { ahead: 1, side: 0 }; const s = Math.sin(player.yaw), c = Math.cos(player.yaw); return { ahead: (v.x * s + v.z * c) / m, side: (v.x * c - v.z * s) / m }; }
let miniT = 0;
// The title screen: a slow flight over the valley.
function flyover(dt) {
  introT += options.calm ? 0 : dt * 0.028; const a = introT + 0.55, r = 118; EYE.set(Math.cos(a) * r, 0, Math.sin(a) * r); EYE.y = heightAt(EYE.x, EYE.z) + 17; const b = a + 1.15; LOOK.set(Math.cos(b) * 60, 9, Math.sin(b) * 60); camera.position.copy(EYE); camera.lookAt(LOOK); const fov = widen(50, camera.aspect); if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); } camera.updateMatrixWorld(); if (options.calm) sky.escort.hide(); else sky.escort.ride(camera, t2.set(-Math.sin(a), 0, Math.cos(a))); caves.update(dt); sky.follow(t1.lerpVectors(EYE, LOOK, 0.4)); G.uPlayer.value.set(0, -99, 0);
}
function frame(now) {
  requestAnimationFrame(frame); if (game.manual) return; const ms = last ? now - last : 16;
  if (ms < 10.5 && !tier().free) return; last = now;                  // about 60 pictures a second is plenty, even on a 120 Hz screen
  pad.poll(Math.min(ms / 1000, 0.05), !!archery.lock);
  if (!paused || state === 'title') { const dt = Math.min(ms / 1000, 0.05); update(dt); tune(ms, dt); } input.endFrame();
  if (paused && state !== 'title' && now - drawn < 500) return; drawn = now;      // nothing moves behind a menu, so rest
  renderer.info.reset(); const every = tier().shadowEvery || 1; renderer.shadowMap.autoUpdate = every === 1; if (every > 1 && frameNo++ % every === 0) renderer.shadowMap.needsUpdate = true; post.render(scene, camera);
}

$('start').onclick = () => { sound.start(); $('title').hidden = true; $('hud').hidden = false; newHunt(); resume(); };
// For tinkering in the browser console, for example: wumpus.hour(22) or wumpus.rules.hz
export const game = window.wumpus = { rules, player, input, archery: null, options, manual: false, hour: h => { hour = h; hourTo = null; }, pad, step: dt => { pad.poll(dt, !!archery.lock); update(dt); input.endFrame(); }, draw: () => post.render(scene, camera), get state() { return state; }, get near() { return near; }, get inside() { return inside; }, get beast() { return beast; }, get duel() { return duel; }, stats: () => ({ ms: +frameMs.toFixed(1), scale: scaleNow, grass: grassNow, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }), scene, camera, renderer, get post() { return post; }, CAVES, toWorld, enter: enterCave, ground: heightAt, get beastModel() { return wumpus; }, get heroModel() { return hero; } };

build().then(() => { game.archery = archery; caves.reset(rules); hero.show(false); applyOptions(); post.u.fade.value = 0; $('loading').textContent = 'Ready.'; $('start').disabled = false; $('start').focus(); game.ready = true; requestAnimationFrame(frame); })
  .catch(e => { console.error(e); $('loading').textContent = `Something went wrong while building the valley: ${e.message}`; });
