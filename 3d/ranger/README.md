# The ranger

The archer from Hunt the Wumpus 3D, in a folder of his own. Copy this `ranger` folder into another Three.js project and he works there. He needs nothing else from the game. There are no model or image files: his shape, clothes and textures are all made by the code.

**See him:** open `demo.html` through a local server. From the `3d` folder, run `python3 -m http.server 8000`, then go to `http://localhost:8000/ranger/demo.html`.

## Use him in your project

You need Three.js (made with version r188) and a page that can `import ... from 'three'`, either with an import map or a bundler.

```js
import * as THREE from 'three';
import { Ranger } from './ranger/ranger.js';
import { G } from './ranger/toon.js';
import { makeTextures, RANGER_LAYERS } from './ranger/textures.js';

makeTextures(renderer, 1024, RANGER_LAYERS);        // once, before you draw
G.uSun.value.copy(sun.position).normalize();        // where your sunlight comes from

const ranger = new Ranger(scene);

function frame(dt) {
  G.uTime.value += dt;                              // moves the wind
  ranger.update(dt, { pos: ranger.group.position, yaw: 0, speed: 2.6 });
  renderer.render(scene, camera);
}
```

He is about 1.8 metres tall, faces +z when `yaw` is 0, and stands with his feet at `pos`. You move him. He works out his own legs, arms, cape and scarf from what you tell him.

If your land isn't flat, tell him its height, and his feet will find the slope:

```js
new Ranger(scene, { ground: (x, z) => heightOfMyLand(x, z) });
```

## What you can tell `update`

Leave out anything you don't need.

| Name | What it means | If left out |
| --- | --- | --- |
| `pos` | A `THREE.Vector3`: where his feet are | the origin |
| `yaw` | Which way he faces, in radians | 0 |
| `speed` | Metres a second. He walks at 2 to 4 and runs above 6 | 0 |
| `ahead`, `side` | Which way he moves compared with the way he faces. `ahead: -1` walks backwards | 1, 0 |
| `grounded`, `vy` | Whether he is on the ground, and how fast he is rising or falling | true, 0 |
| `gliding`, `bank` | Hanging from the sail, and how far it tips | false, 0 |
| `aiming`, `pitch`, `draw`, `hasArrow` | Bow up, how high he aims (radians), how far the string is back (0 to 1), arrow on the string | false, 0, 0, true |
| `indoors` | True to stop his feet following `ground` | false |
| `flail` | 0 to 1: falling out of control | 0 |

Other handy parts: `ranger.show(false)` hides him, `ranger.setQuiver(3)` sets how many arrows he carries, and `ranger.stepSound = run => { ... }` runs each time a foot lands. `arrowMesh()` in `ranger.js` makes a loose arrow.

## Good to know

- His materials have their own haze, which only shows if you set `scene.fog`. `G.uHaze.value` sets how thick it is, and 0 turns it off. Your other materials keep Three's normal fog and lighting.
- He uses `WebGLRenderer`. He won't work with `WebGPURenderer`.
- If the browser loses the graphics context, call `makeTextures` again when it comes back.
- To load him in Blender or a game engine you would need a model file such as `.glb`. This folder is code, not a model file.

## Files

| File | What it does |
| --- | --- |
| `ranger.js` | His body, clothes, bow, cape and sail, and all his movement |
| `face.js` | His face, eyes, hair and beard |
| `gait.js` | How legs walk and run |
| `shapes.js` | Tubes, joints and sculpted balls, and the cloth, leather and wood materials |
| `toon.js` | The cel shading |
| `textures.js` | Paints the textures on the graphics card |
| `util.js` | Small math helpers |
| `demo.html` | The page that shows him on his own |

The game uses these same files, so a change here shows up in both.
