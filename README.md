# Procedural House Lab

Medieval houses, towers, gates, street props and free-standing walls, built in code. A deterministic generator (the
library) and a realtime three.js WebGPU workshop for authoring with it (the Lab). It works with a
mouse and on a phone.

**Live demo:** [danielsobrado.github.io/drusniel-procedural-houses](https://danielsobrado.github.io/drusniel-procedural-houses/)

![The Lab with a jettied tavern](docs/images/house.jpg)

## The Lab

```bash
npm install
npm run dev
```

- **House:** 423 designs to start from. Change the shape, roofs, materials, age and seed, shuffle with locks on what should stay,
  give single walls and roofs a material of their own, and compare two versions.
- **Village:** the designs of ten peoples set out round a square, as many houses as you like.
- **Walls:** draw a wall with one stroke and it stands there in stone while you draw.
  - *Draw* freehand, in lines or circles. End where you began to close it.
  - *Carve* an arch, door, gate or window with a tap, or with a stroke across the wall.
  - *Raise* it by pulling: steep stretches climb in whole blocks.
  - *Edit* its points, bends and openings, or move it.
- **Walk** through what you made.
- Time of day, snow, rain, fog, moss, dirt and wear change at once, without rebuilding.
- Projects are kept in the browser, and travel as a link or a file. Export GLB models, or recipes for the library.

![A castle court, drawn as four walls](docs/images/walls.jpg)

| A village | On a phone |
|---|---|
| ![Sixteen houses round a square](docs/images/village.jpg) | <img src="docs/images/phone.jpg" alt="The wall tools on a phone" width="220"> |

WebGPU is used where the browser has it, and WebGL 2 elsewhere. The menu lists every control.

## The library

`@drusniel/procedural-house` is what the Lab runs on. The same recipe always gives the same house.

```ts
import { createHouseRecipe } from '@drusniel/procedural-house/presets';
import { createHouse } from '@drusniel/procedural-house/three';

const house = await createHouse(createHouseRecipe('house-tavern', { seed: 12 }));
scene.add(house.object);
```

Three levels of detail, geometry in workers, weather as uniforms, collision, and walls that rebuild only the stretch you
changed: see [using the library](docs/library.md) and [a complete example](examples/three-village/main.ts).

## Layout

| Folder | What is in it |
|---|---|
| `src/kernel` | The generators: masonry, roofs, timber, openings, walls, surfaces |
| `src/library` | The typed library over them |
| `src/app`, `src/engine`, `src/ui` | The Lab |
| `config` | Presets, materials and every tunable number. `npm run generate:config` turns it into code |

## Working on it

```bash
npm run verify
npm run pack:check
```

`verify` runs the configuration check, all tests and both builds. `pack:check` installs the packed library in a separate project
and uses it there.

## Where it comes from

The generators grew up in the [Drusniel world builder](https://github.com/danielsobrado/drusniel-world-builder), and the interface
in the [Procedural Stone Lab](https://github.com/danielsobrado/drusniel-procedural-stones). Walls are drawn in the spirit of
Tiny Glade; no code or art of that game is used.

## Other Drusniel projects

| Project | What it is | Links |
|---|---|---|
| Lore | The world of Drusniel: its story, realms and peoples | [Site](https://www.drusniel.com/) · [Code](https://github.com/danielsobrado/drusniel) |
| Gods' End | A third-person exploration demo in the browser, set in that world | [Play](https://gods-end.com/) · [Code](https://github.com/danielsobrado/drusniel-gods-end) |
| Stones | Boulders, cliffs, spires and carved rocks | [Lab](https://danielsobrado.github.io/drusniel-procedural-stones/) · [Code](https://github.com/danielsobrado/drusniel-procedural-stones) |
| Houses | This project | [Lab](https://danielsobrado.github.io/drusniel-procedural-houses/) · [Code](https://github.com/danielsobrado/drusniel-procedural-houses) |
| Textures | Layered procedural materials, with PBR export | [Lab](https://danielsobrado.github.io/drusniel-procedural-textures/) · [Code](https://github.com/danielsobrado/drusniel-procedural-textures) |
| Valleys | Grass, trees, undergrowth and whole planted valleys | [Lab](https://danielsobrado.github.io/drusniel-procedural-valleys/) · [Code](https://github.com/danielsobrado/drusniel-procedural-valleys) |

MIT. Textures are CC0: see [which licence covers what](LICENSE-LAB.md) and the [third-party notices](THIRD_PARTY_NOTICES.md).
