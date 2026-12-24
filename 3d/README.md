# Hunt the Wumpus 3D

An open-valley 3D version of [Hunt the Wumpus](../README.md), built with [Three.js](https://threejs.org/) r188 and WebGL 2. The twenty caves from the 2D map are now rocky crags you walk between. Work out where the wumpus is, stand outside his cave and shoot an arrow in through the mouth.

It runs on a desktop or laptop with a mouse and keyboard or a game controller, and on phones and tablets with touch.

- **Play it:** [3D version](https://chaoaj.github.io/hunt-the-wumpus-2d/3d/) (production)
- **Also:** [2D version](https://chaoaj.github.io/hunt-the-wumpus-2d/), which works fully with a screen reader
- **Release notes:** [what changed in each version](https://chaoaj.github.io/hunt-the-wumpus-2d/3d/release-notes.html)
- **Code:** [github.com/chaoaj/hunt-the-wumpus-2d](https://github.com/chaoaj/hunt-the-wumpus-2d)

GitHub Pages updates the production page a minute or two after you push.

## Running it locally

Browsers block JavaScript modules on pages opened straight from disk, so serve the repo folder:

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000/3d/>. Nothing needs to be built or installed, and nothing loads from another site.

## Version

The title screen shows the version, starting at 1.0. To raise it, change `VERSION` near the top of `js/main.js` whenever you publish an update, and add what changed to the top of [`release-notes.html`](release-notes.html). The title screen links to it.

If the live page still shows the old number a few minutes after a push, your browser has kept old files. Reload with <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> on Windows).

## Rules

They match the 2D game: 20 caves with 3 trails each, 1 wumpus, 2 caves of super bats, 2 bottomless pits and 5 arrows. The numbers are shuffled every game. These things differ:

| In the 2D game | In 3D |
| --- | --- |
| You sense danger in every room | You sense danger by stepping inside a cave |
| You can only shoot into the next room | You can shoot into any cave mouth you can see within 120 m |
| Arrows do nothing to bats | An arrow kills the bats and makes that cave safe, without waking the wumpus |
| A missed arrow tells you nothing | An arrow that falls into a pit gives the pit away |
| A woken wumpus moves in an instant | He runs across the valley to his new cave, and you can shoot him on the way |
| The wumpus always eats you | Walk in on him and you have 6 seconds (8 on touch) to shoot him or get out. In the open each hit costs 1 of 3 hearts |
| A smell only says he is near | It also points to one cave: right 1 time in 2, 3 in 4 with one cave ruled out, and always when only one is left |
| Old smells stay on the map after he moves | The smells in every explored cave are updated when he settles |
| Every shot uses an arrow | An arrow that misses the caves can be picked up again |

A shot into a wrong cave still wakes him 3 times in 4. A shot at the right cave that misses always wakes him.

The wumpus is a giant sasquatch here, about five metres tall. He ducks to get through a cave mouth.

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

## Controller

Works with Xbox controllers, the Logitech F310 and others that browsers treat as a standard gamepad. Press any button to wake it.

| Action | Button |
| --- | --- |
| Walk, look | Left stick, right stick |
| Run | Hold B, or click the left stick |
| Jump, then glide | A, then hold it |
| Aim and lock on | Hold LT |
| Draw and shoot | Hold RT, let go |
| Next target | RB, or flick the right stick |
| Aim without locking | Hold LB |
| Put the arrow away | X |
| Follow a trail | D-pad left, up or right |
| Time of day | D-pad down |
| Map, repeat senses, pause | Y, click the right stick, Start |

In menus, the d-pad moves, A presses and B goes back.

**Logitech F310:** the switch on the back picks X or D mode. If the game doesn't react in one mode, unplug the controller, flip the switch and plug it in again. If the d-pad walks instead of the left stick, press the Mode button so its light goes off.

## Touch

The touch controls appear after the first touch, and go away again if you use a mouse.

| Action | Touch |
| --- | --- |
| Walk, run | Left thumb on the left side. Push past the ring to run |
| Look | Drag anywhere else |
| Follow a trail | Tap the number of the cave you want |
| Lock on, next target | Tap **Lock on**, then **Next** |
| Shoot | Tap to draw and shoot, or hold, drag to aim, and let go |
| Put the arrow away | Tap **Put away** |
| Jump, then glide | Tap **Jump**, hold it in the air |
| Map, pause | Tap the small map or the pause button |

To try it on a phone before you publish, run the server above and open `http://YOUR-COMPUTER-IP:8000/3d/` on the phone. Both need to be on the same Wi-Fi.

On an iPhone, add the page to the home screen to play full screen. Phones start with lighter graphics: less grass, smaller textures and shadows drawn every other frame. **Options** can raise them.

## How walking works

`ranger/gait.js` moves the feet first and works out the legs from them.

1. `stride()` picks the step length for the current speed, and how long each foot stays down: over half the time in a walk, about a fifth in a sprint.
2. `step()` places a foot. While planted it moves back at exactly the ranger's speed, so it doesn't skate. Then it peels off at the heel and swings forward.
3. `reachLeg()` finds the hip and knee angles that put the ankle there, using the law of cosines. This is inverse kinematics.

The body, arms and head follow the same beat. The wumpus uses the same code at 2.6 times the size.

## How targeting works

1. `scan()` in `js/aim.js` lists every cave mouth in front of you, and the wumpus if he is out.
2. Locking on turns the camera to the target and keeps it there.
3. `solveArc()` finds the angle that lands an arrow on the target, from the projectile equation. A running wumpus is led by the arrow's travel time.
4. `trace()` flies an imaginary arrow along that arc. If it reaches the target, the bracket is solid and says "Clear shot". If a tree, rock or hill is in the way, the bracket is broken and says "No clear shot".

## How the surfaces work

1. `makeTextures()` in `ranger/textures.js` paints eleven repeating textures with a shader when the game starts. Each pixel stores a height, a tilt (a normal map) and a tone.
2. `tri()` in `ranger/toon.js` lays a texture on any shape without UV coordinates. It reads the texture from the front, side and top, and blends by which way the surface faces. This is triplanar mapping.
3. The tilt bends the surface normal, so light picks out cracks, pebbles and threads that aren't in the mesh.
4. On the trails, the shader also slides the dirt texture by its own height as you look across it, so pebbles seem to stand up. This is parallax mapping.
5. The wumpus's fur is 26 thin copies of his body, each a little larger. Every copy draws only the hairs long enough to reach it. This is shell rendering.
6. Fur, leaves and pine needles have part-transparent edges, which anti-aliasing blends into smooth outlines. This is alpha to coverage. **Low** graphics has no anti-aliasing, so edges are rougher there.
7. `js/post.js` darkens corners and places where things touch, using the depth of nearby pixels. This is ambient occlusion. **Low** graphics turns it off.

## How the scenery works

- **Mountains.** `raw()` in `js/world.js` gives the height of any point, from the lake to the peaks. The valley and the mountains are separate meshes built from that one function, so they meet without a gap or an overlap.
- **Birds.** `js/birds.js` gives each bird a path. The shader compares where it was, is and will be to find its heading and how far to bank. Geese fly in two small Vs, hawks circle and mostly glide, and swallows skim the lake. The feathers are drawn by the shader, row by row. Two hawks and a skein of geese fly beside the camera on the title screen, unless reduced motion is on.
- **Pits.** The floor is cut into slabs by giving each point to its nearest seed (a Voronoi pattern). The slabs let go from the middle outwards and fall with you down a shaft carved from 3D noise. With reduced motion on, the camera stays at the top and the scene fades early.
- **Crystals.** The shader follows your line of sight a short way into the stone and adds up the cracks and cloudy patches it meets, so they seem to sit inside.
- **Signposts.** Each vertex knows its place along and across the grain, so the wood lines follow the plank and bend round knots.
- **Brambles.** The bushes are wild blackberries. `js/bush.js` grows long thorny canes from one clump, arches them over, and hangs leaves in fives along them, with late flowers and berries from green to black.
- **Flowers.** Each flower is a shallow dish, and the shader draws the petals on it, so the edges are soft and rounded. There are ox-eye daisies, buttercups, cranesbill and poppies.

## How it stays fast

`js/cull.js` runs just before each picture is drawn:

- Grass, flowers and pebbles are cut into square tiles. Tiles out of view are skipped, and distant ones use fewer triangles.
- Trees, brambles, boulders, caves and crystals out of view are skipped, unless their shadow could reach into it. Distant ones swap to a simpler shape.
- The mountains are cut into slices, so those behind you aren't drawn.

It also tries not to work harder than it needs to, so laptop fans stay quiet:

- It draws about 60 pictures a second, even on a 120 Hz screen. **Ultra** has no such limit.
- Behind a menu, it draws only twice a second.
- Shadows are redrawn every other picture, except on **Ultra** and **Low**.
- On **Automatic**, it draws fewer pixels, then less grass, if frames are slow.

If your fan still spins up, choose **Medium** in **Options**.

## Using the ranger in another project

He has a folder of his own, `ranger`, which needs only Three.js. Copy it and follow [its guide](ranger/README.md). Open `ranger/demo.html` to see him by himself.

## What you can hear

`js/audio.js` plays a 12-measure theme. Once you have explored a cave, these cues play while you are in it or beside it, if a danger is one trail away:

| Danger | Cue |
| --- | --- |
| Bottomless pit | Hollow wind in the background, like air across a bottle |
| Wumpus | A dank low hum, and a slithering low run every 3 measures |
| Super bats | A fluttering high figure every 4 measures, darting from side to side |

The cues repeat what the cave panel says, so you never need sound to play.

## A hidden extra

The signpost where you wake up has a wood-burned carving on it. Click or tap it, or press X beside it, to open a stereogram.

`js/egg.js` photographs the 3D wumpus as a height map, then builds the picture from that. It shows a row of his outlines. With relaxed eyes, neighbouring outlines merge into one, and the closer together two matching points are, the nearer they look. Only the middle pair is drawn with that depth, so the row turns into one solid wumpus in the centre with flat outlines beside him. **Show the 3D shape** reveals it for anyone who can't see stereograms, and the picture has a text description.

## Accessibility

- The whole game can be played from the keyboard. Keys 1, 2 and 3 walk a trail for you.
- On touch, nothing needs a drag or a long hold: trail buttons walk for you, **Lock on** aims, and a tap shoots. Buttons are at least 44 pixels. The game works upright and sideways. Sideways, the cave panel is one thin bar: this cave's number, a symbol for each danger nearby (`?` if you haven't explored it), and the caves its trails lead to. Screen readers still get the full words. Messages and pop-ups stay clear of the notch and the home bar.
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
| `js/land.js` | Ground, mountains, lake, grass, trees, rocks and caves |
| `js/props.js` | Crystals and signposts |
| `js/birds.js` | Geese, hawks and swallows |
| `js/pit.js` | The pits: the shaft, the breaking floor and everything that falls |
| `js/cull.js` | Skips what the camera can't see, and simplifies what is far away |
| `js/bush.js` | The blackberry brambles |
| `ranger/toon.js` | Shared cel shading, haze and cloud shadows. `js/materials.js` passes it on to the rest of the game |
| `ranger/textures.js` | Rock, dirt, turf, bark, cloth, leather, wood, sand, knit and quilting textures, painted by the graphics card at start-up |
| `js/sky.js`, `js/post.js` | Sky and time of day. Contact shading, glow, light shafts and colour |
| `ranger/ranger.js` | The ranger, his cape, bow and sail |
| `ranger/face.js` | The ranger's sculpted face, eyes, hair and beard |
| `js/actors.js` | The wumpus, the bats and dust |
| `js/beast.js` | The wumpus's body, face and teeth, sculpted from blended shapes and fitted to his joints |
| `js/bat.js` | The super bats: fur, faces, and wings with finger bones |
| `ranger/gait.js` | How legs walk and run |
| `ranger/shapes.js`, `ranger/util.js` | Building blocks for characters, and small math helpers |
| `js/player.js`, `js/input.js` | Movement, camera, keyboard and mouse |
| `js/touch.js`, `js/pad.js` | Touch controls, game controllers |
| `js/aim.js` | Targeting and arrows |
| `js/hud.js`, `js/audio.js` | Screen display and maps. Sound, made with Web Audio |
| `js/egg.js` | The carving on the first signpost, and what it hides |
| `js/main.js` | The frame loop and the story: entering caves, winning and losing |

To experiment, open the browser console. `wumpus.hour(22)` makes it night, `wumpus.rules.hz` shows what is in each cave, and `wumpus.stats()` shows the frame time.

## Credits

After Gregory Yob's 1973 game. Every model, texture and sound is made in code. Three.js is under the MIT license, and the Atkinson Hyperlegible and Pirata One fonts are under the licenses in `fonts/`. The game is GPL v3.0, like the rest of the repo.
