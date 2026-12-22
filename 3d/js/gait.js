// How legs walk. A foot is either planted, sliding back under the body at exactly walking speed, or swinging forward.
// The knee and hip angles are then worked out from where the foot has to be, so feet don't skate over the ground.
import { clamp, lerp, smooth } from './util.js';

/**
 * Stride for a given speed. size scales it from the ranger (1) to the wumpus (about 2.6).
 *   length   metres covered in one full cycle (two steps)
 *   planted  share of the cycle each foot spends on the ground: over half when walking, far less when running
 *   run      0 walking, 1 flat out
 */
export function stride(speed, size = 1) {
  const v = speed / Math.sqrt(size), length = Math.min(0.72 + 0.2 * Math.min(v, 2.6) + 0.46 * Math.max(0, v - 2.6), 3.9) * size, reach = lerp(0.62, 0.80, smooth(1.5, 6, v)) * size;
  return { length, planted: clamp(reach / length, 0.2, 0.62), run: smooth(2.8, 6.5, v), fast: smooth(5.5, 9.5, v), size };
}
// Where the ankle is at point t (0 to 1) of its cycle, relative to the hip on the ground: z forward, y up. pitch: toe down is positive.
export function step(t, g, out) {
  const { planted: p, size: k } = g, span = g.length * p, front = span * lerp(0.46, 0.38, g.run), back = front - span;
  t -= Math.floor(t);
  if (t < p) {
    const u = t / p, off = smooth(0.52, 1, u);                            // the heel peels off in the second half
    out.z = front - span * u; out.y = off * off * lerp(0.10, 0.15, g.run) * k; out.pitch = off * lerp(0.75, 0.95, g.run) - smooth(0.22, 0, u) * lerp(0.32, 0.10, g.run); out.weight = Math.sin(Math.PI * u);
    return out;
  }
  const u = (t - p) / (1 - p), u2 = u * u, u3 = u2 * u, follow = -g.length * (1 - p) * lerp(0.30, 0.20, g.run);      // leaves and lands moving backwards, like a real foot
  out.z = (2 * u3 - 3 * u2 + 1) * back + (u3 - 2 * u2 + u) * follow + (-2 * u3 + 3 * u2) * front + (u3 - u2) * follow;
  const start = lerp(0.10, 0.15, g.run) * k, kick = Math.sin(Math.PI * Math.min(1, u ** 0.72));
  out.y = start * (1 - smooth(0, 0.7, u)) + kick * lerp(0.055, 0.27 + 0.09 * g.fast, g.run) * k;
  out.pitch = lerp(lerp(0.75, 0.95, g.run), -lerp(0.32, 0.10, g.run), smooth(0.05, 0.9, u)) + kick * 0.35 * g.run; out.weight = 0;
  return out;
}
// Two-bone leg: bend hip and knee so the ankle lands at (x, y, z) from the hip joint. y is negative.
export function reachLeg(x, y, z, thigh, shin, out) {
  const most = (thigh + shin) * 0.997; let d = Math.hypot(x, y, z); if (d > most) { const s = most / d; x *= s; y *= s; z *= s; d = most; } d = Math.max(d, Math.abs(thigh - shin) + 0.08 * thigh);
  const knee = Math.PI - Math.acos(clamp((thigh * thigh + shin * shin - d * d) / (2 * thigh * shin), -1, 1)), lead = Math.acos(clamp((thigh * thigh + d * d - shin * shin) / (2 * thigh * d), -1, 1));
  out.side = Math.asin(clamp(x / d, -1, 1)); out.hip = Math.atan2(-z, -y) - lead; out.knee = knee; return out;
}
