# Hunt the Wumpus 3D

An open-valley 3D version of [Hunt the Wumpus](../README.md), built with [Three.js](https://threejs.org/) r188 and WebGL 2. The twenty caves from the 2D map are now rocky crags you walk between. Work out where the wumpus is, stand outside his cave and shoot an arrow in through the mouth.

It is made for a desktop or laptop with a mouse and keyboard.

## Running it

Browsers block JavaScript modules on pages opened straight from disk, so serve the repo folder:

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000/3d/>. Nothing needs to be built or installed, and nothing loads from another site.

## Rules

They match the 2D game: 20 caves with 3 trails each, 1 wumpus, 2 caves of super bats, 2 bottomless pits and 5 arrows. The numbers are shuffled every game. These things differ:

| In the 2D game | In 3D |
| --- | --- |
| You sense danger in every room | You sense danger by stepping inside a cave |
| You can only shoot into the next room | You can shoot into any cave mouth you can see within 120 m |
| Arrows do nothing to bats | An arrow kills the bats and makes that cave safe, without waking the wumpus |
| A missed arrow tells you nothing | An arrow that falls into a pit gives the pit away |
| A woken wumpus moves in an instant | He runs across the valley to his new cave, and you can shoot him on the way |
| The wumpus always eats you | He eats you in a cave. In the open each hit costs 1 of 3 hearts |
| Every shot uses an arrow | An arrow that misses the caves can be picked up again |

A miss still wakes him 3 times in 4.

## Controls

| Action | Mouse and keyboard | Keyboard only |
| --- | --- | --- |
| Walk | W, A, S, D | Same |
| Look | Mouse | Arrow keys |
| Sprint | Hold Shift | Same |
| Jump, then glide | Space, then hold it in the air | Same |
| Aim | Hold the right button | F on and off |
| Lock on, next target | Q, mouse wheel, or a flick of the mouse | Q |
| Draw and shoot | Hold the left button, let go | Hold E, let go |
| Put the arrow away without shooting | X | Same |
| Follow a trail to the next cave | 1, 2 or 3 | Same |
| Map, repeat senses, help | M, R, H | Same |
| Time of day, mute, pause | T, V, P or Esc | Same |

## How targeting works

1. `scan()` in `js/aim.js` lists every cave mouth in front of you, and the wumpus if he is out.
2. Locking on turns the camera to the target and keeps it there.
3. `solveArc()` finds the angle that lands an arrow on the target, from the projectile equation. A running wumpus is led by the arrow's travel time.
4. `trace()` flies an imaginary arrow along that arc. If it reaches the target, the bracket is solid and says "Clear shot". If a tree, rock or hill is in the way, the bracket is broken and says "No clear shot".

## Accessibility

- The whole game can be played from the keyboard. Keys 1, 2 and 3 walk a trail for you.
- Every message is written on screen and announced from a live region (`role="status"`). The map has a text version beside it.
- Warnings, target states and map marks use words and shapes as well as colour. Text meets WCAG AA contrast.
- **Options** has reduced motion, always-on cave numbers, look speed and volume. Reduced motion is on from the start if your system asks for it.
- This is a real-time 3D game, so it can't be played fully by screen reader. The 2D version can, and the title screen links to it.

## Files

| File | What it does |
| --- | --- |
| `js/rules.js` | The rules, with no graphics. Ported from `sketch.js` |
| `js/world.js` | Heights, trails and where things grow, as plain numbers |
| `js/cavesdf.js` | The cave shape as a signed distance function. It builds the mesh and handles collisions |
| `js/land.js` | Ground, lake, grass, trees, rocks and caves |
| `js/materials.js` | Shared cel shading, haze and cloud shadows |
| `js/sky.js`, `js/post.js` | Sky and time of day. Glow, light shafts and colour |
| `js/actors.js` | The ranger, the wumpus, the bats and dust |
| `js/player.js`, `js/input.js` | Movement, camera, keyboard and mouse |
| `js/aim.js` | Targeting and arrows |
| `js/hud.js`, `js/audio.js` | Screen display and maps. Sound, made with Web Audio |
| `js/main.js` | The frame loop and the story: entering caves, winning and losing |

To experiment, open the browser console. `wumpus.hour(22)` makes it night, `wumpus.rules.hz` shows what is in each cave, and `wumpus.stats()` shows the frame time.

## Credits

After Gregory Yob's 1973 game. Every model, texture and sound is made in code. Three.js is under the MIT license, and the Atkinson Hyperlegible and Pirata One fonts are under the licenses in `fonts/`. The game is GPL v3.0, like the rest of the repo.
