# Hunt the Wumpus

An accessible, responsive browser version of Gregory Yob's 1973 cave game, built with [p5.js](https://p5js.org/) 2.4. You explore a cave of 20 rooms laid out like a dodecahedron. Feel your way past bottomless pits and super bats, and shoot the wumpus before he finds you.

## Play it

- [2D version](https://chaoaj.github.io/hunt-the-wumpus-2d/): the classic map game, built with p5.js. It works fully with a keyboard or screen reader.
- [3D version](https://chaoaj.github.io/hunt-the-wumpus-2d/3d/): an open valley to explore, built with Three.js. It works with a keyboard and mouse, a game controller or touch. See the [3D README](3d/README.md) for controls and how it works.

For development: [2D dev page](https://chaoaj.github.io/hunt-the-wumpus-2d/index-dev.html).

## How to play

The wumpus lives in a cave of 20 rooms. Each room has 3 tunnels to other rooms. The map fills in as you explore, and the room numbers are shuffled every game.

- **Bottomless pits.** Two rooms have one. If you walk in, you fall and lose.
- **Super bats.** Two other rooms have them. If you walk in, a bat carries you to a random room.
- **The wumpus.** Pits don't bother him and bats can't lift him. He is usually asleep. If you walk into his room, he eats you. A missed arrow usually wakes him, and he wanders to a random room. If that room is yours, he eats you.
- **Arrows.** You carry 5. You can only shoot into a room next to yours. Hit the wumpus and you win. Run out of arrows and you lose.

When a danger is one room away, you get a warning:

| Danger | Warning |
| --- | --- |
| Wumpus | "You smell something terrible nearby." |
| Super bats | "You hear a rustling." |
| Bottomless pit | "You feel a cold wind blowing from a nearby cavern." |

## Controls

| Key | Action |
| --- | --- |
| Arrow keys or W, A, S, D | Walk through the tunnel that points that way on the map |
| 0–9 | Type a room number. It goes as soon as it matches a tunnel, or press Enter |
| Space | Ready an arrow. The next tunnel you pick is where it flies. Press Space again to put it away |
| Esc | Put the arrow away, or clear a half-typed room number |
| R | Repeat where you are and what you sense |
| H | Open or close the rules |
| N | Start a new game after one ends |

You can also tap or click a room on the map, or use the **Go** and **Shoot** buttons listed under **Tunnels**.

## Accessibility

The game aims to meet WCAG 2.2 AA and Section 508.

- **Screen readers.** Every turn is announced from a polite live region (`role="status"`). The Go and Shoot buttons can play the whole game without the map. The canvas has `role="img"` and an `aria-label` that is rewritten each turn with your room, the rooms you have explored and where the tunnels lead.
- **Keyboard.** Everything works from the keyboard, and focus is always visible. The single-key shortcuts can be turned off with a checkbox (WCAG 2.1.4); the setting is remembered in `localStorage`. When a button has focus, Space and Enter press the button rather than shooting.
- **Not colour alone.** Each warning has written text and an icon. Hazards on the revealed map are drawn as distinct shapes with a written label.
- **Contrast and size.** One fixed cave palette is used in light and dark mode, and every text pair meets AA contrast. Text is never smaller than 13 px, and buttons are at least 44 px tall.
- **Motion.** The pulsing ring around your room stops when the system asks for reduced motion (`prefers-reduced-motion`); p5 then redraws only when something changes.
- **Readable type.** Body text uses Atkinson Hyperlegible, and messages avoid all-caps so screen readers don't spell them out.

## Running it locally

p5.js 2.x fetches your sketch file for its friendly error messages, which fails when a page is opened straight from disk (`file://`). Serve the folder instead:

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000/>. The VS Code **Live Server** extension works too.

## Project structure

| File | Purpose |
| --- | --- |
| `index.html` | Production page. Loads p5.js from `libraries/` and runs `sketch.js` |
| `index-dev.html` | Development page. Loads p5.js 2.4.0 from the jsDelivr CDN and runs `sketch-dev.js` |
| `sketch.js`, `sketch-dev.js` | The game. Keep these two in sync: make changes in `sketch-dev.js`, test with `index-dev.html`, then copy them over |
| `style.css` | Layout, colours and type for both pages |
| `libraries/` | Local copies of p5.js and p5.sound |
| `3d/` | The 3D version, with its own [README](3d/README.md) |
| `project/` | Sprint plan and retrospective templates |

The text, buttons and live region are in the HTML. The sketch file has five parts:

1. **World.** The dodecahedron adjacency list (`ADJ`), a flat layout of it for drawing (`U`), and the four directions.
2. **Game.** `newGame()`, `move()`, `shoot()` and `end()`. The game state lives in one object, `G`.
3. **Output.** `say()` writes to the live region and the turn log. `update()` refreshes the status panel, the tunnel buttons and the canvas description.
4. **Input.** Button clicks, typed room numbers and one `keydown` listener.
5. **p5 sketch.** It runs in instance mode (`new p5(s => { ... })`), so game functions such as `describe()` and `shuffle()` don't collide with p5's globals of the same names. `exitsOf()` matches each tunnel to the arrow key whose direction is closest to the tunnel on screen.

## Changes from the Node.js version

- **Cave layout.** The cave is always a true dodecahedron, so every room has exactly three tunnels. The random generator in the Node.js version could leave a room with fewer than three tunnels, or cut part of the cave off.
- **Room numbers.** Rooms are numbered 1–20 instead of 0–19, and the numbers are shuffled each game.
- **Shooting.** You can only shoot into a neighbouring room, not your own.
- **Unchanged.** A missed arrow still wakes the wumpus 3 times in 4, and he still moves to a random room with no hazard in it, which can be yours.

## Credits and license

The original *Hunt the Wumpus* is by Gregory Yob (1973). This version was ported from a Node.js version of the game. Released under the GNU General Public License v3.0; see [LICENSE](LICENSE).
