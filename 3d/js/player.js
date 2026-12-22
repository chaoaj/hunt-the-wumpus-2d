// Moving the ranger and the camera that follows.
import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp, smooth, wrapAngle } from './util.js';
import { heightAt, normalAt, solidsNear, EDGE, WATER } from './world.js';
import { cragAt, cragNormal } from './cavesdf.js';

const R = 0.42, WALK = 5.4, SPRINT = 9.6, AIMWALK = 2.6, GRAVITY = 15, JUMP = 6.2;
const v = new THREE.Vector3(), want = new THREE.Vector3(), pivot = new THREE.Vector3(), back = new THREE.Vector3(), side = new THREE.Vector3();

// A tall phone screen needs a taller view, or you could hardly see to the sides.
export const widen = (fov, aspect) => aspect > 1.2 ? fov : 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.min(1.5, 1.2 / aspect)) * 180 / Math.PI;

export class Player {
  constructor(camera) {
    this.camera = camera; this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.reset(0, 0, 0);
    this.sensitivity = 1; this.invert = false; this.calm = false;
  }
  reset(x, z, yaw) {
    this.pos.set(x, heightAt(x, z), z); this.vel.set(0, 0, 0); this.yaw = this.camYaw = yaw; this.camPitch = -0.12;
    this.grounded = true; this.gliding = false; this.stamina = 1; this.tired = false; this.aim = 0; this.aiming = false; this.dist = 5.4; this.route = null; this.hole = null; this.shake = 0; this.fov = 58; this.air = 0; this.kick = 0; this.speed = 0;
  }
  // Look direction of the camera.
  forward(out) { const c = Math.cos(this.camPitch); return out.set(Math.sin(this.camYaw) * c, Math.sin(this.camPitch), Math.cos(this.camYaw) * c); }

  look(dt, input) {
    const zoom = lerp(1, 0.55, this.aim), s = 0.0023 * this.sensitivity * zoom, k = 1.9 * this.sensitivity * zoom * dt, iv = this.invert ? -1 : 1;
    this.camYaw -= input.dx * s + ((input.is('lookRight') ? 1 : 0) - (input.is('lookLeft') ? 1 : 0)) * k;
    this.camPitch = clamp(this.camPitch - input.dy * s * iv + ((input.is('lookUp') ? 1 : 0) - (input.is('lookDown') ? 1 : 0)) * k * 0.7 * iv, -1.15, 1.0);
  }

  move(dt, input) {
    let ix = (input.is('right') ? 1 : 0) - (input.is('left') ? 1 : 0), iz = (input.is('up') ? 1 : 0) - (input.is('down') ? 1 : 0);
    if (input.mx || input.my) { ix = input.mx; iz = input.my; }
    const fx = Math.sin(this.camYaw), fz = Math.cos(this.camYaw);
    want.set(fx * iz - fz * ix, 0, fz * iz + fx * ix); if (want.lengthSq() > 1) want.normalize();
    if (ix || iz || input.hit('jump')) this.route = null;
    let auto = false;
    if (this.route) auto = this.follow(want, dt);

    const moving = want.lengthSq() > 0.01;
    // On touch there is no spare finger for running, so auto-walk runs while there is breath for it.
    if (auto && input.touch) this.jog = this.stamina > (this.jog ? 0.3 : 0.85);
    let sprint = (input.is('sprint') || (auto && input.touch && this.jog)) && moving && !this.aiming && !this.tired;
    let top = this.aiming ? AIMWALK : sprint ? SPRINT : WALK;
    if (auto && !this.aiming) top = sprint ? SPRINT : 6.4;
    const wet = clamp((WATER - this.pos.y) / 1.2); top *= 1 - wet * 0.55;
    const grip = this.grounded ? 11 : this.gliding ? 2.6 : 1.8, glideTop = this.gliding ? 9 : top;
    this.vel.x = damp(this.vel.x, want.x * glideTop, grip, dt); this.vel.z = damp(this.vel.z, want.z * glideTop, grip, dt);

    // Jump, then hold jump in the air to open the sail.
    if (input.hit('jump') && (this.grounded || this.air < 0.12)) { this.vel.y = JUMP; this.grounded = false; this.air = 1; this.onJump?.(); }
    this.air = this.grounded ? 0 : this.air + dt;
    const glide = !this.grounded && input.is('jump') && this.vel.y < 0.5 && !this.tired && this.pos.y - this.floor() > 0.7 && !this.hole;
    if (glide !== this.gliding) { this.gliding = glide; this.onGlide?.(glide); }
    this.vel.y -= GRAVITY * dt; if (glide) this.vel.y = Math.max(this.vel.y, damp(this.vel.y, -1.7, 9, dt), -30);

    const use = (sprint && this.grounded ? 0.13 : 0) + (glide ? 0.075 : 0);
    this.stamina = clamp(this.stamina + (use ? -use : this.grounded ? 0.32 : 0) * dt); if (this.stamina <= 0) this.tired = true; if (this.stamina > 0.35) this.tired = false;

    const ox = this.pos.x, oz = this.pos.z;
    this.pos.addScaledVector(this.vel, dt);
    // Deep water and the high rim of the valley turn you back.
    if (heightAt(this.pos.x, this.pos.z) < -1.15) { if (heightAt(this.pos.x, oz) >= -1.15) this.pos.z = oz; else if (heightAt(ox, this.pos.z) >= -1.15) this.pos.x = ox; else { this.pos.x = ox; this.pos.z = oz; } }
    const d = Math.hypot(this.pos.x, this.pos.z); if (d > EDGE) { this.pos.x *= EDGE / d; this.pos.z *= EDGE / d; this.onEdge?.(); }
    for (const s of solidsNear(this.pos.x, this.pos.z)) {
      const dx = this.pos.x - s.x, dz = this.pos.z - s.z, m = Math.hypot(dx, dz), r = s.r + R * 0.8;
      if (m < r && this.pos.y < s.h && !(this.vel.y <= 0 && this.pos.y > s.h - 0.35 && s.r > 0.8)) { const f = r / (m || 1); this.pos.x = s.x + dx * f; this.pos.z = s.z + dz * f; }
    }
    let stood = false;
    for (let it = 0; it < 2; it++) for (const h of [0.42, 1.25]) {                      // two balls against the cave rock
      const dd = cragAt(this.pos.x, this.pos.y + h, this.pos.z); if (dd >= R) continue;
      const n = cragNormal(this.pos.x, this.pos.y + h, this.pos.z), push = Math.min(R - dd, 0.35);
      this.pos.x += n[0] * push; this.pos.y += n[1] * push; this.pos.z += n[2] * push;
      if (n[1] > 0.55 && h < 1) stood = true; else if (n[1] < -0.3) this.vel.y = Math.min(this.vel.y, 0);
      const into = this.vel.x * n[0] + this.vel.z * n[2]; if (into < 0) { this.vel.x -= n[0] * into; this.vel.z -= n[2] * into; }
    }
    const inHole = this.hole && Math.hypot(this.pos.x - this.hole.x, this.pos.z - this.hole.z) < this.hole.r, g = inHole ? -999 : heightAt(this.pos.x, this.pos.z);
    const was = this.grounded, fall = this.vel.y;
    if (this.pos.y <= g + (was && this.vel.y <= 0.1 ? 0.35 : 0.02) && this.vel.y <= 0.1) { this.pos.y = was ? Math.max(g, damp(this.pos.y, g, 30, dt)) : g; stood = true; }
    else if (this.pos.y < g) { this.pos.y = g; stood = true; }
    this.grounded = stood && this.vel.y <= 0.5;
    if (this.grounded) { if (!was && fall < -4) this.onLand?.(-fall); this.vel.y = Math.max(this.vel.y, -1.5); if (this.gliding) { this.gliding = false; this.onGlide?.(false); } }
    if (this.grounded && normalAt(this.pos.x, this.pos.z)[1] < 0.62 && cragAt(this.pos.x, this.pos.y + 0.4, this.pos.z) > 1) { const n = normalAt(this.pos.x, this.pos.z); this.vel.x += n[0] * 26 * dt; this.vel.z += n[2] * 26 * dt; }

    this.speed = Math.hypot(this.pos.x - ox, this.pos.z - oz) / Math.max(dt, 1e-4);
    if (this.aiming) this.yaw = dampAngle(this.yaw, this.camYaw, 18, dt); else if (moving) this.yaw = dampAngle(this.yaw, Math.atan2(want.x, want.z), 10, dt);
  }
  floor() { return heightAt(this.pos.x, this.pos.z); }

  // Auto-walk along a trail: steer for a point a few steps ahead.
  follow(out, dt) {
    const r = this.route; while (r.i < r.pts.length - 1 && Math.hypot(r.pts[r.i][0] - this.pos.x, r.pts[r.i][1] - this.pos.z) < 3.2) r.i++;
    const [x, z] = r.pts[r.i], dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz);
    r.stuck = this.speed < 0.6 ? (r.stuck || 0) + dt : 0;
    if ((r.i === r.pts.length - 1 && d < 1.2) || r.stuck > 2.5) { this.route = null; r.done?.(r.stuck <= 2.5); return false; }
    out.set(dx / d, 0, dz / d);
    if (r.i > 2 || r.i === r.pts.length - 1) this.camYaw = dampAngle(this.camYaw, r.i >= r.pts.length - 2 && r.face !== undefined ? r.face : Math.atan2(dx, dz), 1.5, dt); else this.camYaw = dampAngle(this.camYaw, Math.atan2(dx, dz), 2.2, dt);
    return true;
  }

  follow3(dt) {
    const a = this.aim = damp(this.aim, this.aiming ? 1 : 0, 11, dt), c = this.camera;
    const cp = Math.cos(this.camPitch); back.set(-Math.sin(this.camYaw) * cp, -Math.sin(this.camPitch), -Math.cos(this.camYaw) * cp); side.set(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw));
    this.py = this.py === undefined || Math.abs(this.py - this.pos.y) > 3 ? this.pos.y : damp(this.py, this.pos.y, 14, dt);
    pivot.set(this.pos.x, this.py + lerp(1.62, 1.6, a), this.pos.z).addScaledVector(side, lerp(0.12, 0.95 * Math.min(1, 0.22 + c.aspect * 0.6), a));
    const far = lerp(5.2 + this.runBlend() * 0.6, 3.05, a); let hit = far;
    for (let t = 0.3; t <= far; t += 0.22) { v.copy(pivot).addScaledVector(back, t); if (cragAt(v.x, v.y, v.z) < 0.3 || v.y < heightAt(v.x, v.z) + 0.28) { hit = Math.max(0.35, t - 0.22); break; } }
    this.dist = hit < this.dist ? damp(this.dist, hit, 30, dt) : damp(this.dist, hit, 5, dt);
    c.position.copy(pivot).addScaledVector(back, this.dist); c.position.y = Math.max(c.position.y, heightAt(c.position.x, c.position.z) + 0.25);
    c.rotation.set(this.camPitch, this.camYaw + Math.PI, 0, 'YXZ');
    this.shake = Math.max(0, this.shake - dt * 1.4);
    if (this.shake > 0 && !this.calm) { const s = this.shake * this.shake * 0.16, t = performance.now() / 1000; c.position.x += Math.sin(t * 71) * s; c.position.y += Math.sin(t * 83 + 1) * s; c.rotation.z = Math.sin(t * 59) * s * 0.15; }
    this.fov = damp(this.fov, lerp(this.calm ? 58 : 58 + this.runBlend() * 7, 37, a), 9, dt); const fov = widen(this.fov, c.aspect); if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }
  runBlend() { return this.rb = damp(this.rb || 0, smooth(6, 9.4, this.speed) * (this.aiming ? 0 : 1), 5, 1 / 60); }
}
export { wrapAngle };
