// Keyboard and mouse. The game asks "is sprint held?" or "was jump just pressed?" and never sees raw events.
const KEYS = {
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', ArrowUp: 'lookUp', ArrowDown: 'lookDown', ArrowLeft: 'lookLeft', ArrowRight: 'lookRight',
  ShiftLeft: 'sprint', ShiftRight: 'sprint', Space: 'jump', KeyF: 'aim', KeyX: 'cancel', KeyQ: 'lock', KeyE: 'shoot', Enter: 'shoot',
  Digit1: 'trail1', Digit2: 'trail2', Digit3: 'trail3', KeyM: 'map', KeyR: 'repeat', KeyT: 'time', KeyH: 'help', KeyP: 'pause', Escape: 'pause', KeyN: 'new', KeyV: 'mute',
};
export class Input {
  constructor(canvas) {
    this.canvas = canvas; this.held = new Set(); this.pressed = new Set(); this.released = new Set();
    this.dx = this.dy = this.wheel = 0; this.mx = this.my = 0; this.touch = this.pad = false; this.active = false;      // mx, my: the touch stick, -1 to 1
    this.drag = false; this.locked = false; this.onUnlock = null;
    addEventListener('keydown', e => {
      if (!this.active || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = KEYS[e.code]; if (!k || e.target.closest?.('button,input,select,a,summary,dialog')) return;
      e.preventDefault(); if (e.repeat) return;
      this.held.add(k); this.pressed.add(k);
    });
    addEventListener('keyup', e => { const k = KEYS[e.code]; if (k && this.held.delete(k)) this.released.add(k); });
    addEventListener('blur', () => this.clear());
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('mousedown', e => {
      if (!this.active) return;
      e.preventDefault(); canvas.focus({ preventScroll: true });
      if (!this.locked && e.button === 0 && !this.noLock) { this.grab(true); return; }       // the first click only captures the mouse
      const k = e.button === 0 ? 'shoot' : e.button === 2 ? 'aimHold' : 'lock';
      this.held.add(k); this.pressed.add(k); this.drag = true;
    });
    addEventListener('mouseup', e => { this.drag = false; const k = e.button === 0 ? 'shoot' : e.button === 2 ? 'aimHold' : 'lock'; if (this.held.delete(k)) this.released.add(k); });
    addEventListener('mousemove', e => {
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 260) return;      // browsers sometimes report one huge false jump
      if (this.active && (this.locked || this.noLock)) { this.dx += e.movementX; this.dy += e.movementY; } });
    canvas.addEventListener('wheel', e => { if (this.active) { e.preventDefault(); this.wheel += Math.sign(e.deltaY); } }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked; this.locked = document.pointerLockElement === canvas; if (this.locked) this.ever = true;
      if (was && !this.locked) { this.clear(); if (this.active) this.onUnlock?.(); }
    });
    document.addEventListener('pointerlockerror', () => this.refused());
  }
  // Capture the mouse. Browsers may refuse for a second after Esc, and some embedded pages always refuse.
  // If a click has never managed it, the mouse steers whenever it is over the game instead.
  grab(clicked = false) { if (this.touch || this.pad) return; this.clicked = clicked; try { this.canvas.requestPointerLock()?.catch?.(() => this.refused()); } catch { this.refused(); } }
  refused() { if (this.clicked && !this.ever) this.noLock = true; }
  release() { if (this.locked) document.exitPointerLock(); }
  clear() { this.mx = this.my = 0; this.held.clear(); this.pressed.clear(); this.released.clear(); this.dx = this.dy = this.wheel = 0; }
  is(k) { return this.held.has(k); }
  hit(k) { return this.pressed.has(k); }
  up(k) { return this.released.has(k); }
  endFrame() { this.pressed.clear(); this.released.clear(); this.dx = this.dy = this.wheel = 0; }
}
