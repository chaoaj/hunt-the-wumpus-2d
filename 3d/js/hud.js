// Everything drawn over the 3D view: hearts, senses, messages, target bracket and both maps.
import * as THREE from 'three';
import { ADJ, ARROWS, HEARTS, WARN } from './rules.js';
import { CAVES, TRAILS, SCALE } from './world.js';

const $ = id => document.getElementById(id);
export const ICON = {
  pit: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#a6d4ff" stroke-width="2.4" stroke-linecap="round"><path d="M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h8"/></svg>',
  wumpus: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#ff9585" stroke-width="2.4" stroke-linecap="round"><path d="M7 20c-2-3 2-5 0-8s2-5 0-8M12 20c-2-3 2-5 0-8s2-5 0-8M17 20c-2-3 2-5 0-8s2-5 0-8"/></svg>',
  bat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#d2bcff" d="M12 8.5l1.3-2.3.9 2.6c2-1.5 5-2.2 8.8-1-2 1-3 2.6-3 4.6-1.5-1-3-.8-4 .6-.8-.8-2.2-.9-3 1.5h-2c-.8-2.4-2.2-2.3-3-1.5-1-1.4-2.5-1.6-4-.6 0-2-1-3.6-3-4.6 3.8-1.2 6.8-.5 8.8 1l.9-2.6z"/></svg>',
};
const NAME = { wumpus: 'Wumpus', bat: 'Bats', pit: 'Pit', clear: 'Empty' }, COL = { wumpus: '#ff9585', bat: '#d2bcff', pit: '#a6d4ff' };
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

export class Hud {
  constructor(rules) {
    this.rules = rules; this.sayTimer = 0; this.v = new THREE.Vector3();
    const key = Object.keys(WARN).map(k => `<li>${ICON[k]}<span><b>${{ wumpus: 'Wumpus', bat: 'Super bats', pit: 'Bottomless pit' }[k]}:</b> "${WARN[k]}"</span></li>`).join('');
    $('senseskey').innerHTML = key;
    $('mapkey').innerHTML = `<li><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="#ffd27a" stroke="#f3ecdf" stroke-width="2"/></svg>Explored</li><li><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="#120f0b" stroke="#d3c5b0" stroke-width="2" stroke-dasharray="4 3"/></svg>Not explored</li>${['wumpus', 'bat', 'pit'].map(k => `<li>${ICON[k]}${NAME[k]} one trail away</li>`).join('')}`;
    this.labels = CAVES.map(() => { const s = document.createElement('span'); s.hidden = true; $('labels').append(s); return s; });
    this.vitals();
  }
  // Say something on screen and to screen readers.
  say(lines, seconds = 5.5) {
    const t = [].concat(lines).join(' '); $('say').textContent = t; $('say').classList.add('on'); this.sayTimer = seconds + t.length * 0.02;
    $('live').textContent = ''; setTimeout(() => { $('live').textContent = t; }, 40);
  }
  hint(html) { if (this.hinted !== html) { this.hinted = html; $('hint').innerHTML = html; } }
  card(t) { const c = $('titlecard'); c.textContent = t; c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); }
  tick(dt) { if (this.sayTimer > 0 && (this.sayTimer -= dt) <= 0) $('say').classList.remove('on'); }

  vitals() {
    const { hearts, arrows } = this.rules;
    $('hearts').innerHTML = [...Array(HEARTS).keys()].map(i => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21C5 15.5 2 12 2 8a5 5 0 0 1 10-1.6A5 5 0 0 1 22 8c0 4-3 7.5-10 13z" fill="${i < hearts ? '#e5533f' : '#1c1612'}" stroke="#f3ecdf" stroke-width="1.8"/></svg>`).join('');
    $('hearts').setAttribute('aria-label', `${hearts} of ${HEARTS} hearts`);
    $('arrows').textContent = arrows; $('arrowword').textContent = arrows === 1 ? 'arrow' : 'arrows';
    $('quiver').innerHTML = [...Array(ARROWS).keys()].map(i => `<svg viewBox="0 0 10 34" class="${i < arrows ? '' : 'spent'}"><path d="M5 9v23" stroke="#f3ecdf" stroke-width="2"/><path d="M1 10L5 1l4 9z" fill="#5ee0c8"/><path d="M5 26l-4 6M5 26l4 6" stroke="#ff9585" stroke-width="2"/></svg>`).join('');
  }
  // near: the cave you are beside. inside: whether you are in it.
  place(near, inside) {
    const r = this.rules, key = [this.touch, this.pad, near, inside, r.arrows, r.roaming?.from, [...r.senses].join('|'), JSON.stringify([...r.trace]), r.visited.size, r.known.size, r.perm.join()].join(); if (key === this.placeKey) return; this.placeKey = key;
    if (near < 0) { $('place').textContent = 'The open valley'; $('place').parentElement.classList.add('away'); $('senses').innerHTML = '<li>Follow a trail or a signpost to a cave.</li>'; $('trails').innerHTML = ''; return; }
    const seen = r.senses.get(near), k = r.known.get(near); $('place').innerHTML = `<span class="words">${inside ? 'In' : 'By'} cave </span>${r.label(near)}`; $('place').parentElement.classList.remove('away');
    const say = t => `<span class="words">${t}</span>`, sign = t => `<b class="sign" aria-hidden="true">${t}</b>`;      // sideways on a phone, words are for screen readers and signs take their place
    $('senses').innerHTML = inside && r.hz[near] === 'wumpus' ? `<li>${sign('!')}${ICON.wumpus}${say('The wumpus is in here with you!')}</li>` : k === 'bat' ? `<li>${sign('!')}${ICON.bat}${say('Super bats live here.')}</li>` : k === 'pit' ? `<li>${sign('!')}${ICON.pit}${say('There is a bottomless pit in here.')}</li>`
      : r.visited.has(near) && seen ? (seen.length ? seen.map(s => `<li>${ICON[s]}${say(s === 'wumpus' ? `${WARN[s]} <b>${r.clue(near)}</b>` : WARN[s])}</li>`).join('') : `<li>${say(r.roaming ? 'The wumpus is on the move.' : 'All is quiet one trail away.')}</li>`) : k === 'clear' ? `<li>${sign('–')}${say('Your arrow found nothing here.')}</li>` : `<li>${sign('?')}${say('Not explored. Step inside to sense what is nearby.')}</li>`;
    // The smell's symbol marks the trail he seems to be down: with ! if he must be there, with ? if not.
    const tr = r.trace.get(near), whiff = n => tr?.guess === n ? `<span class="whiff" aria-hidden="true">${ICON.wumpus}${tr.left === 1 ? '!' : '?'}</span>` : '';
    $('trails').innerHTML = ADJ[near].map((n, i) => this.touch ? `<li><button data-trail="trail${i + 1}" aria-label="Walk the trail to cave ${r.label(n)}${tr?.guess === n ? '. The smell is strongest there' : ''}"><span class="words">To </span>${r.label(n)}${whiff(n)}</button></li>` : `<li><kbd>${this.pad ? '←↑→'[i] : i + 1}</kbd> to cave ${r.label(n)}${whiff(n)}</li>`).join('');
  }
  sensesText(i) {
    const s = this.rules.sensesAt(i); return [`You are in cave ${this.rules.label(i)}.`, ...(s.length ? s.map(k => WARN[k]) : ['All is quiet.']), `Trails lead to caves ${list(ADJ[i].map(n => this.rules.label(n)))}.`];
  }

  project(p, camera) { const v = this.v.copy(p).project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, on: v.z < 1 && Math.abs(v.x) < 1.02 && Math.abs(v.y) < 1.02 }; }
  targeting(player, archery, camera) {
    const on = player.aiming, t = archery.target, mark = $('mark'); $('reticle').toggleAttribute('hidden', !on); $('reticle').hidden = !on;
    if (on) { $('power').style.strokeDasharray = `${archery.draw * 100} 100`; $('ring').setAttribute('r', 26 - archery.draw * 10); }
    if (!on || !t) { mark.hidden = true; this.markFor = null; return; }
    const p = this.project(t.pos, camera); mark.hidden = !p.on; if (!p.on) return;
    const dist = Math.round(Math.hypot(t.pos.x - player.pos.x, t.pos.z - player.pos.z)), px = (t.kind === 'cave' ? 6.4 : 6.2) / (2 * Math.tan(camera.fov * Math.PI / 360) * camera.position.distanceTo(t.pos)) * innerHeight;
    mark.style.transform = `translate(${p.x}px,${p.y}px)`; const size = Math.max(54, Math.min(420, innerHeight * 0.5, px)); mark.style.setProperty('--s', `${size}px`); const above = p.y + size / 2 + 44 > $('say').offsetTop - 6 && p.y - size / 2 > 80;      // keep the label clear of the message box
    const on2 = archery.onTarget(), clear = archery.verdict === 'clear', locked = archery.lock === t; mark.className = `${!on2 ? '' : clear ? 'clear' : 'blocked'}${locked ? ' locked' : ''}${above ? ' above' : ''}`;
    const who = t.kind === 'cave' ? `Cave ${this.rules.label(t.i)}` : 'The wumpus', state = !on2 ? (this.touch ? 'Lock on to aim' : this.pad ? 'RB locks on' : 'Q locks on') : clear ? 'Clear shot' : archery.verdict === 'far' ? 'Too far' : 'No clear shot', text = `${who}, ${dist} m. ${state}${locked ? ', locked on' : ''}`;
    if (this.markText !== text) { $('marktext').textContent = this.markText = text; this.markWide = $('marktext').offsetWidth; }
    const edge = this.markWide / 2 + 10, slide = Math.max(edge, Math.min(innerWidth - edge, p.x)) - p.x; $('marktext').style.marginLeft = `${innerWidth > edge * 2 ? slide : 0}px`;      // keep the label on screen
    const said = `${who}|${state}|${locked}`; if (locked && this.markFor !== said) { this.markFor = said; $('live').textContent = `${who}, ${dist} metres. ${state}.`; }
  }
  stamina(s, tired) { const e = $('stamina'); e.toggleAttribute('hidden', s >= 0.999); e.classList.toggle('tired', tired); $('stam').style.strokeDasharray = `${s * 100} 100`; }
  // left: seconds until he attacks, if you are face to face in his cave.
  beast(b, player, left) {
    $('beast').hidden = !b; if (!b) return; const d = Math.hypot(b.pos.x - player.pos.x, b.pos.z - player.pos.z), a = Math.atan2(b.pos.x - player.pos.x, b.pos.z - player.pos.z) - player.camYaw; const q = Math.atan2(Math.sin(a), Math.cos(a));
    $('beastdir').setAttribute('transform', `rotate(${-q * 180 / Math.PI} 12 12)`); const where = Math.abs(q) < 0.6 ? 'ahead' : Math.abs(q) > 2.4 ? 'behind you' : q > 0 ? 'to your left' : 'to your right';
    const m = Math.round(d / 5) * 5, t = left !== undefined ? `Shoot or run! ${Math.max(1, Math.ceil(left))}` : this.touch && innerWidth > innerHeight ? `Wumpus ${m} m` : `Wumpus on the run, ${m} m ${where}`;      // the arrow beside it already shows the way
    if (this.bt !== t) $('beasttext').textContent = this.bt = t;
  }
  names(on, camera, caves) {
    this.labels.forEach((s, i) => { if (!on) { s.hidden = true; return; } const c = CAVES[i], p = this.project(tmp.set(c.x, c.y + 13.5, c.z), camera); s.hidden = !p.on; if (p.on) { s.textContent = this.rules.label(i); s.className = caves.isLit(i) ? 'lit' : ''; s.style.transform = `translate(calc(${p.x}px - 50%),${p.y}px)`; } });
  }

  // ---------- MAPS ----------
  draw(canvas, player, big, beast) {
    const x = canvas.getContext('2d'), W = canvas.width, r = this.rules, over = big && r.result, k = big ? W / (SCALE * 2.24) : W / 150, ox = big ? 0 : player.pos.x, oz = big ? 0 : player.pos.z;
    const P = (a, b) => [W / 2 + (a - ox) * k, W / 2 + (b - oz) * k + (big ? W * 0.045 : 0)];
    x.clearRect(0, 0, W, W); x.fillStyle = big ? '#241d15' : '#241d15e8'; x.fillRect(0, 0, W, W); x.lineCap = x.lineJoin = 'round'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#2c5a66'; x.beginPath(); x.arc(...P(0, 0), 21 * k, 0, 7); x.fill();
    for (const t of TRAILS) { const lit = r.visited.has(t.a) || r.visited.has(t.b) || over; x.strokeStyle = lit ? '#b39876' : '#6a5a48'; x.lineWidth = (big ? 6 : 9) * (lit ? 1 : 0.7); x.beginPath(); x.moveTo(...P(CAVES[t.a].x, CAVES[t.a].z)); t.pts.forEach(p => x.lineTo(...P(p[0], p[1]))); x.lineTo(...P(CAVES[t.b].x, CAVES[t.b].z)); x.stroke(); }
    const z = big ? Math.max(1, Math.min(1.65, W / (canvas.clientWidth || 620) / 2)) : 1;      // on a small screen, draw the marks bigger
    const R = (big ? 30 : 32) * z, font = s => `700 ${s}px "Atkinson Hyperlegible", sans-serif`;
    CAVES.forEach((c, i) => {
      const [a, b] = P(c.x, c.z); if (a < -60 || b < -60 || a > W + 60 || b > W + 60) return; const v = r.visited.has(i), haz = over ? r.hz[i] : ['bat', 'pit'].includes(r.known.get(i)) ? r.known.get(i) : null;
      x.beginPath(); x.arc(a, b, R, 0, 7); x.fillStyle = haz ? '#120f0b' : v ? '#ffd27a' : '#120f0b'; x.fill(); x.setLineDash(v || haz ? [] : [9, 7]); x.lineWidth = 4; x.strokeStyle = haz ? COL[haz] : v ? '#f3ecdf' : '#d3c5b0'; x.stroke(); x.setLineDash([]);
      x.fillStyle = v && !haz ? '#120f0b' : '#f3ecdf'; x.font = font((big ? 32 : 36) * z); x.fillText(r.label(i), a, b + 2);
      if (!big) return; const hot = !over && !haz && [...r.trace.values()].filter(t => t.guess === i).sort((p, q) => p.left - q.left)[0], word = hot ? (hot.left === 1 ? 'Wumpus!' : 'Wumpus?') : haz ? NAME[haz] : r.known.get(i) === 'clear' ? 'Empty' : ''; if (word) { x.font = font(25 * z); x.lineWidth = 8; x.strokeStyle = '#120f0b'; x.strokeText(word, a, b + 48 * z); x.fillStyle = hot ? COL.wumpus : COL[haz] || '#f3ecdf'; x.fillText(word, a, b + 48 * z); }
      const s = over ? [] : r.senses.get(i) || []; s.forEach((q, j) => { const img = this.icon(q); if (img.complete) { const u = a + (j - (s.length - 1) / 2) * 44 * z, w = b - 54 * z; x.fillStyle = '#120f0b'; x.beginPath(); x.arc(u, w, 22 * z, 0, 7); x.fill(); x.drawImage(img, u - 17 * z, w - 17 * z, 34 * z, 34 * z); } });
    });
    if (beast) { const [a, b] = P(beast.pos.x, beast.pos.z); x.font = font(big ? 28 : 30); x.lineWidth = 8; x.strokeStyle = '#120f0b'; x.fillStyle = '#ff9585'; x.beginPath(); x.arc(a, b, 14, 0, 7); x.stroke(); x.fill(); x.strokeText('Wumpus', a, b - 32); x.fillText('Wumpus', a, b - 32); }
    const [a, b] = P(player.pos.x, player.pos.z); x.save(); x.translate(a, b); x.rotate(-player.camYaw + Math.PI); x.scale(z, z); x.beginPath(); x.moveTo(0, -30); x.lineTo(20, 22); x.lineTo(0, 11); x.lineTo(-20, 22); x.closePath(); x.lineWidth = 9; x.strokeStyle = '#120f0b'; x.stroke(); x.fillStyle = '#5ee0c8'; x.fill(); x.restore();
    if (big) this.describe(canvas, player);
  }
  icon(k) { this.imgs ??= {}; return this.imgs[k] ??= Object.assign(new Image(), { src: 'data:image/svg+xml,' + encodeURIComponent(ICON[k].replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="68" height="68" ')) }); }
  describe(canvas) {
    const r = this.rules, at = k => list([...Array(20).keys()].filter(i => r.hz[i] === k).map(i => r.label(i))) || 'none', lines = [];
    if (r.result) lines.push(at('wumpus') === 'none' ? 'The wumpus was out in the open.' : `The wumpus was in cave ${at('wumpus')}.`, `Pits: caves ${at('pit')}.`, `Super bats: ${at('bat') === 'none' ? 'none left' : 'caves ' + at('bat')}.`);
    else for (const i of [...r.visited].sort((a, b) => r.label(a) - r.label(b))) { const s = r.senses.get(i), k = r.known.get(i); lines.push(`Cave ${r.label(i)}: ${k === 'bat' ? 'super bats inside' : s?.length ? s.map(q => ({ wumpus: 'smells terrible', bat: 'rustling nearby', pit: 'cold wind nearby' })[q]).join(', ') : 'all quiet'}. ${r.clue(i)} Trails to ${list(ADJ[i].map(n => r.label(n)))}.`); }
    if (!r.result) for (const [i, k] of r.known) if (!r.visited.has(i)) lines.push(`Cave ${r.label(i)}: ${k === 'pit' ? 'bottomless pit' : k === 'bat' ? 'super bats' : 'nothing there when you shot'}.`);
    $('maptext').innerHTML = lines.map(l => `<p>${l}</p>`).join(''); canvas.setAttribute('aria-label', `Map of the valley. You are near cave ${r.label(r.cave)}. The list beside the map says what you know.`);
  }
}
const tmp = new THREE.Vector3();
