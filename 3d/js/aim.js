// The targeting system: finding targets, locking on, working out the arc, and flying arrows.
import * as THREE from 'three';
import { arrowMesh } from '../ranger/ranger.js';
import { clamp, dampAngle, damp, wrapAngle } from './util.js';
import { CAVES, EDGE, heightAt, solidsNear, WATER, toLocal } from './world.js';
import { cragAt, caveInside, mouthPoint, hollow } from './cavesdf.js';

export const SPEED = 64, DROP = 9.5, RANGE = 120;
const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);

/**
 * The upward angle that lands an arrow on a target. It is the projectile equation solved for the angle:
 *   tan(angle) = (v^2 - sqrt(v^4 - g(g d^2 + 2 h v^2))) / (g d)
 * d is the flat distance, h the height difference. No real answer means it is out of range.
 */
export function solveArc(from, to, speed, out) {
  const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz), h = to.y - from.y, v2 = speed * speed, q = v2 * v2 - DROP * (DROP * d * d + 2 * h * v2);
  if (q < 0) return null;
  const t = Math.atan((v2 - Math.sqrt(q)) / (DROP * Math.max(d, 0.01)));
  return out.set(dx / d * Math.cos(t), Math.sin(t), dz / d * Math.cos(t)).multiplyScalar(speed);
}

export class Archery {
  constructor(scene, player, camera) {
    Object.assign(this, { scene, player, camera, flying: [], stuck: [], target: null, lock: null, draw: 0, verdict: 'none', timer: 0, flick: 0, on: false, beast: null, events: {} });
    this.pool = [];
    const g = new THREE.CylinderGeometry(0.012, 0.035, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.5);
    this.trailMat = new THREE.MeshBasicMaterial({ color: '#c9fff4', transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide }); this.trailGeo = g;
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: '#dffcf6', fog: false, transparent: true, opacity: 0.85 }), 26); this.dots.frustumCulled = false; this.dots.visible = false; scene.add(this.dots);
    this.targets = CAVES.map(c => ({ kind: 'cave', i: c.i, pos: new THREE.Vector3(...mouthPoint(c, 9.6, 2.3)) }));
  }
  reset() { for (const s of [...this.flying, ...this.stuck]) this.scene.remove(s.mesh); this.flying = []; this.stuck = []; this.release(); this.on = false; }
  release() { this.lock = null; this.target = null; this.draw = 0; this.drawing = false; }
  bow(out) { const p = this.player; return out.set(p.pos.x + Math.sin(p.camYaw) * 0.6 - Math.cos(p.camYaw) * 0.12, p.pos.y + 1.45, p.pos.z + Math.cos(p.camYaw) * 0.6 + Math.sin(p.camYaw) * 0.12); }

  // Every target in front of the camera, with how far it is from the middle of the view.
  scan() {
    const p = this.player, list = [...this.targets]; if (this.beast) list.push(this.beast);
    p.forward(a);
    return list.map(t => {
      b.subVectors(t.pos, this.camera.position); const dist = Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z); b.normalize();
      const turn = wrapAngle(Math.atan2(b.x, b.z) - p.camYaw); return { t, dist, off: Math.acos(clamp(a.dot(b), -1, 1)), turn };
    }).filter(c => c.dist < RANGE && c.dist > 4 && c.off < 1.1);
  }
  cycle(dir = 0) {
    const c = this.scan(); if (!c.length) return null;
    const score = q => q.off + q.dist * 0.004 - (q.t.kind === 'beast' ? 0.25 : 0);
    if (!this.lock || !dir) { const others = this.lock && c.length > 1 ? c.filter(q => q.t !== this.lock) : c; if (this.lock) others.sort((x, y) => x.turn - y.turn); else others.sort((x, y) => score(x) - score(y));
      const cur = c.find(q => q.t === this.lock); this.lock = (cur && others.find(q => q.turn < cur.turn) ? others.filter(q => q.turn < cur.turn).pop() : cur ? others[others.length - 1] : others[0]).t; }
    else { const cur = c.find(q => q.t === this.lock), side = c.filter(q => q.t !== this.lock && Math.sign(q.turn - (cur?.turn || 0)) === dir).sort((x, y) => Math.abs(x.turn - (cur?.turn || 0)) - Math.abs(y.turn - (cur?.turn || 0))); if (side.length) this.lock = side[0].t; }
    this.timer = 0; return this.lock;
  }
  // Where to aim: a moving wumpus is led by its travel time.
  lead(t, from, out) { out.copy(t.pos); if (t.vel) { const time = from.distanceTo(t.pos) / SPEED; out.addScaledVector(t.vel, time); } return out; }

  update(dt, input, canShoot) {
    const p = this.player; this.home = caveInside(p.pos.x, p.pos.y + 1.4, p.pos.z, 14);
    // ---- putting the arrow away ----
    // Forget any held buttons too, or the bow would come straight back up.
    if (input.hit('cancel') && p.aiming) {
      for (const k of ['shoot', 'aimHold']) { input.held.delete(k); input.pressed.delete(k); input.released.delete(k); }
      this.release(); this.on = false; p.aiming = false; this.dots.visible = false; this.events.away?.(); return;
    }
    // ---- raising the bow ----
    if (input.hit('aim')) this.on = !this.on;
    if (input.hit('lock')) { this.on = true; const t = this.cycle(); if (t) this.events.lock?.(t); else this.events.nothing?.(); }
    if (this.on && input.wheel) { const t = this.cycle(input.wheel > 0 ? -1 : 1); if (t) this.events.lock?.(t); }
    if (input.up('aimHold')) { this.on = false; }
    const aiming = canShoot && (this.on || input.is('aimHold') || input.is('shoot') || this.drawing);
    if (!aiming && p.aiming) this.release();
    p.aiming = aiming; if (aiming) p.route = null;
    if (!aiming) { this.on = false; this.dots.visible = false; return; }

    // ---- choosing a target ----
    const seen = this.scan();
    if (this.lock) {
      const gone = this.lock.kind === 'beast' ? !this.beast : Math.hypot(this.lock.pos.x - p.pos.x, this.lock.pos.z - p.pos.z) > RANGE + 10; if (gone) this.lock = null;
      this.flick = this.flick * Math.exp(-4 * dt) + input.dx; if (Math.abs(this.flick) > 190) { const t = this.cycle(this.flick > 0 ? -1 : 1); if (t) this.events.lock?.(t); this.flick = 0; }
    }
    const before = this.target;
    this.target = this.lock || seen.filter(c => c.off < 0.2).sort((x, y) => (x.off + x.dist * 0.0012) - (y.off + y.dist * 0.0012))[0]?.t || null;
    if (this.target !== before) this.timer = 0;
    if (this.lock) {                                            // the camera swings round to hold a locked target
      b.subVectors(this.lock.pos, this.camera.position); const yaw = Math.atan2(b.x, b.z), pitch = Math.atan2(b.y, Math.hypot(b.x, b.z));
      p.camYaw = dampAngle(p.camYaw, yaw, 13, dt); p.camPitch = damp(p.camPitch, clamp(pitch, -1.1, 1), 13, dt);
    }
    // ---- would this shot land? ----
    this.timer -= dt;
    if (this.timer <= 0) { this.timer = 0.12; this.verdict = this.target ? this.judge(this.target) : 'none'; }

    // ---- drawing and loosing ----
    if (input.hit('shoot') && canShoot) { if (this.events.canDraw()) { this.drawing = true; this.draw = 0; this.events.draw?.(); } }
    if (this.drawing) {
      this.draw = Math.min(1, this.draw + dt / 0.6);
      if (input.up('shoot')) { if (this.draw > 0.22) this.shoot(); this.drawing = false; this.draw = 0; }
      else if (!input.is('shoot')) { this.drawing = false; this.draw = 0; }      // the game was paused mid-draw: keep the arrow
    }
    this.preview();
  }
  // Will the arrow go for the target? Yes if it is locked, or if the reticle is over it.
  onTarget() { if (!this.target) return false; if (this.lock) return true; const c = this.scan().find(c => c.t === this.target); return !!c && c.off < Math.max(0.045, Math.atan(2.9 / c.dist)); }
  velocity(out, power = 1) {
    const s = SPEED * (0.5 + 0.5 * power), t = this.target, near = this.onTarget();
    this.bow(a);
    if (near) { const v = solveArc(a, this.lead(t, a, b), s, out); if (v) return v; }
    // No target: aim at whatever is under the reticle.
    this.player.forward(n); let d = 3; b.copy(this.camera.position);
    for (; d < 180; d += d < 40 ? 0.7 : 2) { b.copy(this.camera.position).addScaledVector(n, d); if (b.y < heightAt(b.x, b.z) || cragAt(b.x, b.y, b.z) < 0) break; }
    return out.subVectors(b, a).normalize().multiplyScalar(s);
  }
  judge(t) {
    this.bow(a); if (!solveArc(a, this.lead(t, a, b), SPEED, n)) return 'far';
    const r = this.trace(a.clone(), n.clone(), 3); return t.kind === 'cave' ? (r.hit === 'cave' && r.i === t.i ? 'clear' : 'blocked') : (r.hit === 'beast' ? 'clear' : 'blocked');
  }
  // Fly an imaginary arrow. Returns what it hits first.
  trace(p, v, seconds, dots) {
    const h = 1 / 90; let r = null, k = 0;
    for (let t = 0; t < seconds; t += h) { r = this.step(p, v, h, true); if (dots && Math.round(t / h) % 4 === 3 && k < 26) dots(k++, p); if (r) return r; }
    return { hit: 'none' };
  }
  step(p, v, h, imagine = false) {
    v.y -= DROP * h; p.addScaledVector(v, h);
    if (this.beast) { const q = this.beast;                      // he is tall, so test against an upright capsule
      let dx = p.x - q.pos.x, dy = Math.max(0, Math.abs(p.y - q.pos.y) - 1.5), dz = p.z - q.pos.z; if (imagine && q.vel) { const t = q.pos.distanceTo(this.bow(tmp)) / SPEED; dx -= q.vel.x * t; dz -= q.vel.z * t; } if (dx * dx + dy * dy + dz * dz < 1.7 * 1.7) return { hit: 'beast' }; }
    const i = caveInside(p.x, p.y, p.z, 9); if (i >= 0 && i !== this.home) {     // home: the cave the archer is standing in
      const c = CAVES[i], [lx, lz] = toLocal(c, p.x, p.z); if (hollow(lx, p.y - c.y, lz, c.variant) < -0.15) return { hit: 'cave', i }; }
    if (cragAt(p.x, p.y, p.z) < 0) return { hit: 'rock' };
    const g = heightAt(p.x, p.z); if (g < WATER && p.y < WATER) return { hit: 'water' }; if (p.y < g) return { hit: 'ground' };
    for (const s of solidsNear(p.x, p.z)) if (p.y < s.h && Math.hypot(p.x - s.x, p.z - s.z) < s.r) return { hit: 'tree' };
    return null;
  }
  preview() {
    const show = this.drawing && this.draw > 0.2; this.dots.visible = show; if (!show) return;
    const m = new THREE.Matrix4(); for (let k = 0; k < 26; k++) this.dots.setMatrixAt(k, m.makeScale(0, 0, 0));
    this.velocity(n2, this.draw); this.trace(this.bow(tmp2), n2, 2, (k, p) => { const s = 0.4 + p.distanceTo(this.camera.position) * 0.05; this.dots.setMatrixAt(k, m.makeScale(s, s, s).setPosition(p)); }); this.dots.instanceMatrix.needsUpdate = true;
  }
  // Loose an arrow. aim remembers the cave it was meant for, or -1.
  shoot() {
    const mesh = this.pool.pop() || arrowMesh(), v = this.velocity(new THREE.Vector3(), this.draw), p = this.bow(new THREE.Vector3());
    mesh.position.copy(p); mesh.quaternion.setFromUnitVectors(Z, n.copy(v).normalize()); mesh.scale.setScalar(1.25); this.scene.add(mesh);
    const tail = new THREE.Mesh(this.trailGeo, this.trailMat); tail.scale.z = 0.01; mesh.add(tail);
    this.flying.push({ mesh, tail, p, v, age: 0, aim: this.target?.kind === 'cave' && this.onTarget() ? this.target.i : -1 }); this.player.shake = Math.max(this.player.shake, 0.22); this.events.shot?.(this.draw);
  }
  // Move real arrows. Runs even when the bow is down.
  fly(dt) {
    for (const f of [...this.flying]) {
      f.age += dt; let r = null; const steps = Math.max(1, Math.ceil(dt * 120)); for (let k = 0; k < steps && !r; k++) r = this.step(f.p, f.v, dt / steps);
      f.mesh.position.copy(f.p); f.mesh.quaternion.setFromUnitVectors(Z, n.copy(f.v).normalize()); f.tail.scale.set(1, 1, Math.min(4.5, f.age * 40));
      if (!r && f.age > 6) r = { hit: 'water' };
      if (!r) continue;
      if (Math.hypot(f.p.x, f.p.z) > EDGE + 2.5) r = { hit: 'away' };                  // out in the mountains, where nobody can fetch it
      this.flying.splice(this.flying.indexOf(f), 1); f.mesh.remove(f.tail);
      if (r.hit === 'ground' || r.hit === 'rock' || r.hit === 'tree') { f.mesh.position.addScaledVector(n, -0.55); this.stuck.push({ mesh: f.mesh, p: f.p.clone(), t: 0 }); } else { this.scene.remove(f.mesh); }
      this.events.landed(r, f.p, f.aim);
    }
    // Walk near a spent arrow to pick it up, wherever it stuck.
    for (const s of [...this.stuck]) { s.t += dt; if (s.t > 0.5 && Math.hypot(s.p.x - this.player.pos.x, s.p.z - this.player.pos.z) < 3) { this.stuck.splice(this.stuck.indexOf(s), 1); this.scene.remove(s.mesh); this.events.picked(); } }
  }
}
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), n2 = new THREE.Vector3();
