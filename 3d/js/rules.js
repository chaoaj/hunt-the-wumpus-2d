// The rules of Hunt the Wumpus, ported from the 2D sketch. No graphics in here.
// Caves are numbered 0-19 inside the code; label(i) gives the number the player sees.

// Classic dodecahedron cave from Yob's original (rooms 1-20), stored 0-based.
export const ADJ = [[2,5,8],[1,3,10],[2,4,12],[3,5,14],[1,4,6],[5,7,15],[6,8,17],[1,7,9],[8,10,18],[2,9,11],
  [10,12,19],[3,11,13],[12,14,20],[4,13,15],[6,14,16],[15,17,20],[7,16,18],[9,17,19],[11,18,20],[13,16,19]]
  .map(a => a.map(n => n - 1));

export const ARROWS = 5;
export const HEARTS = 3;
export const WARN = {
  wumpus: 'You smell something terrible nearby.',
  bat: 'You hear a rustling.',
  pit: 'You feel a cold wind blowing from a nearby cavern.',
};

const range = n => [...Array(n).keys()];

export class Rules {
  constructor(random = Math.random) {
    this.random = random;
    this.newGame();
  }
  pick(a) { return a[Math.floor(this.random() * a.length)]; }
  shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  newGame() {
    const o = this.shuffle(range(20));
    this.perm = this.shuffle(range(20));
    this.hz = Array(20).fill(null);          // what lives in each cave
    this.hz[o[0]] = 'wumpus';
    this.hz[o[1]] = this.hz[o[2]] = 'bat';
    this.hz[o[3]] = this.hz[o[4]] = 'pit';
    this.cave = this.start = o[5];           // the last cave the player was in
    this.arrows = ARROWS;
    this.hearts = HEARTS;
    this.visited = new Set([o[5]]);
    this.known = new Map();                  // hazards the player has found: cave -> 'bat' | 'pit' | 'clear'
    this.senses = new Map();                 // cave -> warnings heard there, for the map
    this.cleared = new Set([o[5]]);          // caves he can't be in: seen or shot empty since he last settled
    this.trace = new Map();                  // cave with his smell -> { guess, left }: where it seems strongest, and how many caves it could be
    this.roaming = null;                     // while the wumpus is out in the open: { from, to }
    this.batsKilled = 0;
    this.result = null;                      // 'won' | 'lost'
    this.noteSenses();
  }

  label(i) { return this.perm[i] + 1; }
  empties(not = -1) { return range(20).filter(i => !this.hz[i] && i !== not); }
  sensesAt(i) { return ['wumpus', 'bat', 'pit'].filter(k => ADJ[i].some(n => this.hz[n] === k)); }
  noteSenses() { this.senses.set(this.cave, this.sensesAt(this.cave)); this.refresh(); }
  // Keep every explored cave's clues true. When he moves or some bats die, what you'd sense there changes, so the map must too.
  refresh() {
    for (const c of this.senses.keys()) this.senses.set(c, this.sensesAt(c));
    const lair = this.hz.indexOf('wumpus'), all = this.suspects(), trace = new Map();
    for (const [c, s] of this.senses) if (s.includes('wumpus')) {
      const left = ADJ[c].filter(n => all.includes(n)), was = this.trace.get(c); let guess = was?.guess;
      const lucky = p => this.random() < p ? lair : this.pick(left.filter(n => n !== lair));
      if (left.length === 1) guess = lair;                                   // nowhere else it could be
      else if (!was) guess = lucky(left.length === 3 ? 0.5 : 0.75);          // right 1 time in 2, or 3 in 4 with one cave ruled out
      else if (left.length < was.left) guess = !left.includes(guess) ? lucky(0.75) : guess !== lair && this.random() < 0.25 ? lair : guess;      // works out at 3 in 4 overall
      trace.set(c, { guess, left: left.length });
    }
    this.trace = trace;
  }
  // Every cave the wumpus could be in, going by all the clues so far. Two smells often leave just one.
  suspects() {
    return range(20).filter(i => !this.cleared.has(i) && !['bat', 'pit'].includes(this.known.get(i)) && [...this.senses].every(([c, s]) => ADJ[c].includes(i) === s.includes('wumpus')));
  }
  end(result) { this.result = result; return result; }

  // The player walks into a cave. Returns what happens there.
  enter(i) {
    this.cave = i;
    this.visited.add(i);
    const z = this.hz[i];
    if (z === 'wumpus') return { type: z };                                  // the fight decides what happens
    if (z === 'pit') { this.end('lost'); return { type: z }; }
    if (z === 'bat') {
      this.known.set(i, 'bat'); this.refresh();
      return { type: 'bat', to: this.pick(this.empties()) };
    }
    this.known.delete(i); this.cleared.add(i);
    this.noteSenses();
    return { type: 'safe', senses: this.senses.get(i) };
  }
  // Bats set the player down at a random safe cave.
  dropAt(i) { this.cave = i; this.visited.add(i); this.cleared.add(i); this.noteSenses(); return this.senses.get(i); }

  // An arrow flies into a cave.
  arrowInto(i) {
    const z = this.hz[i];
    if (z === 'wumpus') { this.end('won'); return { type: 'wumpus' }; }
    if (z === 'bat') {
      this.hz[i] = null; this.batsKilled++; this.known.set(i, 'clear'); this.cleared.add(i);
      this.refresh();
      return { type: 'bat' };
    }
    if (z === 'pit') this.known.set(i, 'pit');
    else { if (!this.visited.has(i)) this.known.set(i, 'clear'); this.cleared.add(i); }
    // As in the original: a miss wakes the wumpus 3 times in 4 and he moves to a random
    // cave with no hazard in it. Here he has to run there, in the open.
    let woke = false;
    if (!this.roaming && Math.floor(this.random() * 4) > 0) { woke = true; this.wake(); } else this.refresh();
    return { type: z || 'empty', woke };
  }
  wake() {
    const from = this.hz.indexOf('wumpus');
    this.hz[from] = null;
    this.roaming = { from, to: this.pick(this.empties(from)) };
    // A cave found empty may not stay that way. He never goes back to the one he just left.
    this.cleared = new Set([from]); this.trace.clear(); this.refresh();
    for (const [c, k] of this.known) if (k === 'clear') this.known.delete(c);
    return this.roaming;
  }
  // The wumpus reaches his new lair. Returns true if the player is standing in it.
  settle(playerCave = -1) {
    const { to } = this.roaming;
    this.roaming = null;
    this.hz[to] = 'wumpus';
    if (playerCave >= 0 && playerCave !== to) this.cleared.add(playerCave);
    this.refresh(); return playerCave === to;
  }
  // What the smell in cave i says about where he is.
  clue(i) { const t = this.trace.get(i); return !t ? '' : t.left === 1 ? `He must be in cave ${this.label(t.guess)}.` : t.left === 2 ? `He is probably in cave ${this.label(t.guess)} (3 in 4).` : `He may be in cave ${this.label(t.guess)} (1 in 2).`; }
  // The same warnings as sensesAt, as words, with that clue added.
  tell(i) { const s = this.senses.get(i) || []; return s.length ? s.flatMap(k => k === 'wumpus' ? [WARN[k], this.clue(i)] : [WARN[k]]) : [this.roaming ? 'The wumpus is on the move.' : 'All is quiet.']; }
  shotRoamingWumpus() { this.roaming = null; this.end('won'); }
  hurt() { this.hearts = Math.max(0, this.hearts - 1); if (!this.hearts) this.end('lost'); return this.hearts; }
}
