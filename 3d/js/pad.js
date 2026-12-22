// Game controllers: Xbox pads, the Logitech F310 and anything else the browser calls a "standard" gamepad.
// Like touch.js, this only feeds the Input object, so the rest of the game doesn't know the difference.
import { clamp } from './util.js';

const TURN = 1250;         // how fast the right stick turns the view, as mouse pixels per second
const DEAD = 0.16;         // ignore this much stick, because worn sticks never quite rest at zero

// Standard button numbers -> what they do in play. Triggers are 6 and 7.
const PLAY = { 0: 'jump', 1: 'sprint', 2: 'cancel', 3: 'map', 4: 'aimHold', 5: 'lock', 6: 'aimHold', 7: 'shoot', 8: 'map', 9: 'pause', 11: 'repeat', 12: 'trail2', 13: 'time', 14: 'trail1', 15: 'trail3' };

// Some browsers hand over the raw buttons in the controller's own order. These lists put them back:
// position = standard button, value = raw button.
const RAW_D = [1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11];                    // Logitech with the switch at D
const RAW_X = [0, 1, 2, 3, 4, 5, -1, -1, 6, 7, 9, 10];                   // Xbox style; its triggers are axes 2 and 5
function hat(v) {                                                        // a d-pad reported as one axis, clockwise from up
  if (v === undefined || v > 1.05 || v < -1.05) return [0, 0]; const a = Math.round((v + 1) * 3.5) * Math.PI / 4; return [Math.round(Math.sin(a)), Math.round(-Math.cos(a))];
}
export function readPad(p) {
  const b = i => i < 0 || !p.buttons[i] ? 0 : Math.max(p.buttons[i].value, p.buttons[i].pressed ? 1 : 0), ax = p.axes;
  if (p.mapping === 'standard') return { buttons: [...Array(16).keys()].map(b), lx: ax[0] || 0, ly: ax[1] || 0, rx: ax[2] || 0, ry: ax[3] || 0 };
  const d = /c21[689]|dual action|rumblepad/i.test(p.id), map = d ? RAW_D : RAW_X, out = map.map(b);
  const trig = v => v === undefined ? 0 : (v + 1) / 2;
  if (!d) { out[6] = ax.length > 5 && ax[2] ? trig(ax[2]) : 0; out[7] = ax.length > 5 && ax[5] ? trig(ax[5]) : 0; }
  const [hx, hy] = d ? (ax.length > 9 ? hat(ax[9]) : [ax[4] || 0, ax[5] || 0]) : [ax[6] || 0, ax[7] || 0];
  out[12] = +(hy < -0.5); out[13] = +(hy > 0.5); out[14] = +(hx < -0.5); out[15] = +(hx > 0.5);
  return { buttons: out, lx: ax[0] || 0, ly: ax[1] || 0, rx: (d ? ax[2] : ax[3]) || 0, ry: (d ? ax[3] : ax[4]) || 0 };
}
// Round dead zone, then an easy curve: small pushes are precise, a full push is fast.
function stick(x, y, power) { const d = Math.hypot(x, y); if (d < DEAD) return [0, 0]; const k = clamp((d - DEAD) / (0.95 - DEAD)) ** power / d; return [x * k, y * k]; }

export class Pad {
  constructor(input, touch, on) {
    Object.assign(this, { input, touch, on, was: [], fast: false, flicked: false, nav: 0, index: null });
    addEventListener('gamepaddisconnected', e => { if (e.gamepad.index === this.index) { this.index = null; this.drop(); if (input.pad) { this.use(false); on.lost(); } } });
    // Any other control takes over again.
    addEventListener('keydown', () => this.use(false), true); addEventListener('pointerdown', () => this.use(false), true);
    addEventListener('mousemove', e => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) this.use(false); }, true);
  }
  use(v) { const i = this.input; if (!!i.pad === v) return; i.pad = v; document.body.classList.toggle('padmode', v); if (v) this.touch.use(false); else { this.drop(); } }
  // Let go of everything this controller was holding.
  drop() { const i = this.input; if (this.moving) { i.mx = i.my = 0; this.moving = false; } for (const k of Object.values(PLAY)) if (this.holds?.has(k)) i.held.delete(k); this.holds = new Set(); this.fast = false; }

  // Called every frame, also while a menu is open. Browsers only show a controller after one of its buttons is pressed.
  poll(dt, locked) {
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(p => p?.connected) : []; if (!pads.length) return;
    const busy = p => p.buttons.some(b => b.pressed);
    let p = pads.find(q => q.index === this.index); if (!p || (!busy(p) && pads.some(busy))) p = pads.find(busy) || p; if (!p) return;
    if (p.index !== this.index) { this.index = p.index; this.was = []; } this.now = p;
    const r = readPad(p), i = this.input, [mx, my] = stick(r.lx, r.ly, 1), [rx, ry] = stick(r.rx, r.ry, 1.9);
    const down = r.buttons.map((v, k) => v > (this.was[k] ? 0.25 : 0.4)), hit = k => down[k] && !this.was[k], up = k => !down[k] && this.was[k];
    if (down.some((d, k) => d && !this.was[k]) || mx || my || rx || ry) this.use(true);
    if (i.pad) { if (i.active) this.play(dt, { mx, my, rx, ry, hit, up, locked }); else this.menu(dt, { x: mx, y: my, ry, hit, down }); }
    this.was = down;
  }
  play(dt, { mx, my, rx, ry, hit, up, locked }) {
    const i = this.input; this.holds ??= new Set();
    for (const [b, k] of Object.entries(PLAY)) {
      if (hit(b)) { i.held.add(k); i.pressed.add(k); this.holds.add(k); if (+b === 6) i.pressed.add('lock'); }        // the left trigger aims and locks on in one go
      if (up(b)) { this.holds.delete(k); if (i.held.delete(k)) i.released.add(k); }
    }
    if (mx || my || this.moving) { i.mx = mx; i.my = -my; this.moving = !!(mx || my); }
    // Click the left stick to run until you let the stick go.
    if (hit(10)) this.fast = !this.fast; if (!this.moving) this.fast = false; if (this.fast) i.held.add('sprint'); else if (!this.holds.has('sprint')) i.held.delete('sprint');
    if (locked) { if (Math.abs(rx) > 0.45 && !this.flicked) { i.wheel = Math.sign(rx); this.flicked = true; } if (Math.abs(rx) < 0.15) this.flicked = false; }     // flick to the next target
    else { i.dx += rx * TURN * dt; i.dy += ry * TURN * 0.62 * dt; this.flicked = Math.abs(rx) > 0.15; }
  }
  // In menus the d-pad or left stick moves between buttons, A presses, B goes back, and the right stick scrolls.
  menu(dt, { x, y, ry, hit, down }) {
    const box = document.querySelector('dialog[open]:last-of-type') || [...document.querySelectorAll('dialog[open]')].pop() || (document.getElementById('title').hidden ? null : document.getElementById('title')); if (!box) return;
    const top = [...document.querySelectorAll('dialog[open]')].find(d => d.contains(document.activeElement)) || box;
    if (ry) top.scrollTop += ry * 900 * dt;
    const vy = down[12] ? -1 : down[13] ? 1 : Math.abs(y) > 0.5 && Math.abs(y) >= Math.abs(x) ? Math.sign(y) : 0, vx = down[14] ? -1 : down[15] ? 1 : Math.abs(x) > 0.5 && !vy ? Math.sign(x) : 0;
    const list = [...top.querySelectorAll('button,a[href],input,select,[tabindex="0"]')].filter(e => !e.disabled && e.offsetParent), at = document.activeElement, n = list.indexOf(at);
    if (!vx && !vy) this.nav = 0; else if ((this.nav -= dt) <= 0) {
      this.nav = this.navOnce ? 0.14 : 0.38; this.navOnce = true;
      if (vx && at?.matches?.('input[type=range]')) { vx > 0 ? at.stepUp() : at.stepDown(); at.dispatchEvent(new Event('input', { bubbles: true })); }
      else if (vx && at?.matches?.('select')) { at.selectedIndex = clamp(at.selectedIndex + vx, 0, at.options.length - 1); at.dispatchEvent(new Event('input', { bubbles: true })); }
      else if (list.length) { const e = list[n < 0 ? 0 : (n + (vx || vy) + list.length) % list.length]; e.focus(); e.scrollIntoView({ block: 'nearest' }); }
    }
    if (!vx && !vy) this.navOnce = false;
    if (hit(0)) { if (n >= 0) at.click(); else list.find(e => e.matches('.big'))?.click(); }
    const open = top.matches('dialog') && top.id !== 'end'; if (open && (hit(1) || (hit(9) && top.id === 'pause') || ((hit(3) || hit(8)) && top.id === 'map'))) top.close();
  }
  // A short rumble, on controllers that have motors. (The F310 has none.)
  rumble(strong, weak, ms) { if (this.input.pad && !this.quiet) this.now?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak })?.catch?.(() => {}); }
}
