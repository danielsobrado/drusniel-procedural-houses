# Using the houses in a game

`@drusniel/procedural-house` builds what the Procedural House Lab shows: houses, towers, gates, walls, street
props and 382 free-form designs, each with three levels of detail, weathered materials and collision. The Lab
uses the same modules, so there is one implementation.

> Status: beta. The recipe format is versioned apart from the package.

```text
@drusniel/procedural-house
        +-- .            recipes and typed-array meshes; no DOM, no renderer
        +-- ./presets    509 designs and the built-in materials
        +-- ./collision  one solid mesh, or wall lines for a walker
        +-- ./three      objects, materials, weather, levels of detail, GLB
        +-- ./worker     geometry off the page's thread
        +-- ./walls      free-standing walls, drawn as a line and edited
        +-- ./walls-worker
        +-- ./kernel     the few rules that an app must share with the houses
```

## Install

three.js `>=0.185` is a peer dependency. Materials are node materials, so use `WebGPURenderer` (it falls back
to WebGL 2 by itself). The package is not on npm yet:

```bash
npm install github:danielsobrado/drusniel-procedural-houses three
```

## Quick start

```ts
import { createHouseRecipe } from '@drusniel/procedural-house/presets';
import { createHouse, createHouseBuilder } from '@drusniel/procedural-house/three';

const builder = createHouseBuilder({
  createWorker: () => new Worker(new URL('@drusniel/procedural-house/worker', import.meta.url), { type: 'module' }),
  workers: 2
});
const house = await createHouse(createHouseRecipe('house-tavern', { seed: 12 }), { builder });
scene.add(house.object);

// Later
house.dispose();
```

Without a `builder` the house is built on the calling thread, which takes from a few milliseconds for a lamp to
seconds for a large inn. [`examples/three-village`](../examples/three-village/main.ts) is a complete scene: run
`npm run build:lib` in the repository, then `npm install` and `npm run dev` there.

A house stands on y = 0 with its front to +Z, in metres. To set a design down many times, see [many copies](#many-copies).

## Many copies

```ts
import { createFootprint } from '@drusniel/procedural-house';
import { createGroundContact, createHouseCrowd, HOUSE_SHADOW_LAYER } from '@drusniel/procedural-house/three';

const contact = createGroundContact(createFootprint(house.meshes[0]));
const crowd = createHouseCrowd(house, [{ x: 0, z: 0, yaw: 0 }, { x: 18, z: 4, yaw: 1.2 }], { contact });
scene.add(crowd.object);
sun.shadow.camera.layers.enable(HOUSE_SHADOW_LAYER);

crowd.update(camera, renderer.domElement.height); // before every frame
```

Each part of a design is one draw call, however many copies stand there. Every copy has its own level of detail, copies out of
sight are left out, and shadows come from the `middle` level. An earlier benchmark of 40 houses before baked relief took 79 draw calls instead of
287, and a third of the time to give the orders for a frame. `crowd.show(index, false)` hides a copy while something else stands
in its place, such as the same house opened up for a visitor.

## On the ground

`createFootprint(mesh)` finds what a house or wall really covers: not its eaves, but its porch and its stairs. `at(x, z)` says how far
a place is from the foot, which keeps grass out of the stones and lets it grow right up to them. `createGroundContact(footprint)` is a
flat piece with the shade and the splashed earth round the foot; add `contact.mesh` to the house, or give it to a crowd. The walls take
on the ground's colour as well: set `HOUSE_WEATHER.soilColor.value`, and `HOUSE_WEATHER.set({ soil: 0 })` to have none of it.

## createHouse options

| Option | Default | Meaning |
|---|---|---|
| `builder` | calling thread | A shared builder, with workers |
| `levels` | `near`, `middle`, `far` | Any of these, `street` and `shell`. With several, `object` is a `THREE.LOD` |
| `lodScale` | 1 | Multiplies estimated feature error. Values above 1 retain detail longer |
| `viewportHeight` | 1080 | Physical render height or a getter such as `() => renderer.domElement.height` for a resizable canvas |
| `weather` | `HOUSE_WEATHER` | From `createHouseWeather`, for houses with a weather of their own |
| `components` | `false` | Keep each region a mesh of its own, to pick or paint; more draw calls |
| `signal` | none | An `AbortSignal` that drops the request |

### A house that goes up piece by piece

Ask the builder for `pieces: true`, and give `createHouseObject` the option `moving`: `true` for a house that rises from the ground, or the house before
it, whose pieces then move to where they belong now. Call `house.motion.advance(seconds)` in each frame while it says `moving`; `knocks` tells what
struck what, for sounds.

## Levels of detail

These figures are for `house-cottage`, seed 7, default detail, without interiors. Bytes are reported by `mesh.stats.bytes` and exclude material textures and renderer allocations.

| Level | What is left | Triangles | Mesh bytes |
|---|---|---:|---:|
| `near` | Full model with individually laid tiles | 251,901 | 19,497,246 |
| `street` | The full model, its roof in courses and its field stones plain bevelled blocks: for houses side by side seen up close | 70,618 | 7,258,956 |
| `middle` | Simpler blocks, continuous roof courses and glazed openings | 33,992 | 2,814,084 |
| `far` | Main walls, roof, beams and glazing | 15,400 | 1,122,036 |

A castle on the horizon has one level more, which nobody gets without asking for it:

```ts
const [near, shell] = generateHouseLevels({ archetype: 'tower' }, ['near', 'shell']);
```

`shell` builds a tower, gatehouse, wall or manor as plain faces where the faces of its stones are, in their mean colour, under the same merlons
as near by. Windows and doors are painted on, and an open gate stays open. It is not made from another level, so it takes a few milliseconds.
Triangles of the castles of a town, granite:

| Castle | `near` | `street` | `middle` | `far` | `shell` |
|---|---:|---:|---:|---:|---:|
| Tower, 6 by 9 m | 100,842 | 29,266 | 12,350 | 12,252 | 346 |
| Square tower, 9 by 12 m | 200,418 | 60,370 | 21,758 | 21,660 | 316 |
| Gatehouse with an open gate, 10 by 7 m | 186,400 | 54,636 | 23,252 | 23,080 | 760 |
| Wall, 12 by 6 m | 35,811 | 10,696 | 4,260 | 4,260 | 122 |
| Manor, 12 by 6.5 m | 30,491 | 9,588 | 5,436 | 2,528 | 457 |

It has no baked shade, flags, ivy, corner stones or frames round its openings. Houses, props, free-form designs and castles with a wing built on give
their `far` level for a `shell`.

Request `middle` and `far` together with `generateHouseLevels` to share the plain build and connected-component analysis. The analysis lives for one request. Each level gets separate transferable buffers. Coarse freeform walls use the same sampling pattern for openings, reveals and glass. Arch samples concentrate near the spring points. Roof decks reuse adjacent rows of vertices, UVs and normals during construction. The lower-detail settings in `config/craftsmanship.yaml` also apply to manually selected detail 1.

Multi-level objects and crowds use the same projected error estimate. Supply the physical height of the active viewport, including render scaling. For crowds pass it to each update. For perspective cameras the estimate in pixels is half the height times the absolute vertical projection coefficient times the world-space feature size divided by depth to the front of the bounding sphere. Orthographic views omit the depth division. The estimate uses 0.45%, 1.2% and, for a `shell`, 2.1% of the reference model's longest extent (minimum 6 m), scaled by the largest world scale. These fractions are tuning parameters, not measured mesh deviations. Switch down at 1.5 px and back up above 1.65 px. A single requested level stays fixed.

Middle and far village tile decks and freeform log spans can carry `HousePart.relief`. The Three adapter packs normals and cavity shade in one shared RGBA8 array atlas. Layer 0 holds tiles and layer 1 holds logs. Both layers allocate together on first use and filter independently through the mip chain. Custom renderers should use the part UVs, decode RGB as a tangent normal and use alpha for cavity shading. To retain geometric relief on those levels, set `bake.enabled` to false in `config/craftsmanship.yaml` and rebuild. Near models and direct detail 1 authoring keep their geometry. Dispose crowds before their source houses. The last house using either profile releases the array.

The [distance QA checklist](House-Character-Visual-QA.md#distance-geometry-acceptance) covers the impact on instanced streets and middle-distance shadows.

## Recipes

A recipe is plain data, and the same recipe always gives the same house.

```ts
import { normalizeHouseRecipe, parseHouseRecipe, serializeHouseRecipe } from '@drusniel/procedural-house';

const tower = normalizeHouseRecipe({ archetype: 'tower', height: 11, seed: 4 });
const text = serializeHouseRecipe(tower);
const again = parseHouseRecipe(text);
```

`normalizeHouseRecipe` fills in what is missing from the archetype's own proportions and throws an error that
names a wrong field. `HOUSE_LIMITS` holds the ranges. The Lab's *Export recipe for games* writes the same text.
A field that the library does not know is dropped; `normalizeHouseRecipe(recipe, { strict: true })` refuses it by name instead.

- `house` and `prop` have designs, chosen with `variant`. `manor`, `tower`, `square-tower`, `gatehouse` and `wall` have one each.
- A recipe with `composition.primitives` is a free-form design, and those volumes replace the archetype. Its sizes
  belong to the design; `reshapeHouse` changes its roofs and age.
- `dressing: 'timber' | 'quoined' | 'stone'` says what stands at the corners of a village house and trims its openings. A
  `quoined` or `stone` house rises straight, with no jetties, and is built with cut stone at its corners and around its doors and windows. Without a
  dressing a house keeps the library's own corners. A text with a dressing is version 2, which
  older libraries refuse, and one without stays version 1.
- `stonework: 'hewn'` gives a tower, gatehouse or manor corners, arches and lintels of cut stones that all differ. Its text is version 2 as well.
- `context: { region, use }` says whose house it is and what for, and so how its rooms are furnished
  ([`config/interiors.yaml`](../config/interiors.yaml)). `createHouseRecipe` fills it in from the design.

### Wings, lean-tos and pulled walls

A house can be built on to, by code as by hand in the Lab:

```ts
import { addExtension, editHouse, NO_EDITS } from '@drusniel/procedural-house';

const { edits, id, conflict } = addExtension(recipe, NO_EDITS, 'wing', 'back');
if (conflict) console.log(conflict); // 'The door is in the way.' With an id, it is the nearest that fits.
const house = editHouse(recipe, edits);
```

- Keep the recipe as designed beside its `edits`, and call `editHouse` with both each time. An extension that has to shrink with the
  house gets its own size back when the house does. The result is an ordinary recipe.
- `editableParts(recipe, edits)` lists what can be pulled: each part with its grips, their limits, and `pull(value)`, which gives the edits
  after a pull, how far it came and what stopped it. Without parts it gives the reason.
- Each grip has `stops`: values at which the part meets the eaves, a window, the ridge, a corner or another part, with a label and the line where
  they meet. `pull` takes such a value as it is; any other is rounded to 0.1 m. `JOINS` is how near a pull should come before it is taken there.
- Round and many-sided towers have `rings` in place of a frame, and grips for `width` (its `rate` says how far the wall goes for a metre of it), `height` and
  `ridge`. Where a design has several buildings, `move.pull([x, z], joins)` puts one elsewhere, in metres from where it was designed. Straight walls and
  paths that end in it go along, windows that come to look into another building are left out, and a door is never blocked. Limits are under `round`.
- `turnExtension` moves one to the next wall with room, `raiseExtension` gives a wing another storey, `removeExtension` takes it away and
  the wall behind it comes back.
- Houses, barns, towers and manors take extensions, and so do free-form buildings with round, leaning, jettied or raised walls. An
  extension against a round wall reaches into it; one beside a plinth or stilts stands at the height of the floor. What has no room
  inside, or is too low, takes none and says so. Walls that cannot be pulled, such as leaning or broken ones, are listed without grips.
- An extension with `posts: true` stands on posts, and a lean-to on posts is an open porch.
- Sizes and distances are in [`config/extensions.yaml`](../config/extensions.yaml).

### Windows that move, and paths that open a house

- `editableOpenings(recipe, edits)` lists the windows and doors of the ground plan that can move, each with a `key`. `moveOpening(recipe, edits, key, place)`
  gives the edits after a move, the `place` it came to, and the `conflict` that stopped it.
- `pathCuts(recipe, edits, paths)` finds the doors and archways that ways over the ground need in the walls they run into. Give them back as
  `edits.cuts`. Doors that were designed there are used first.

### Fittings: whole places in one design

A primitive of kind `fittings` holds up to 160 things that stand about, so that a village or a camp is one design of few primitives:

```ts
const camp = {
  id: 'camp', kind: 'fittings', label: 'Camp', items: [
    { is: 'palisade', points: [[-8, 4], [-8, -4], [0, -7], [8, -4], [8, 4]], height: 3.4 },
    { is: 'campfire', at: [0, 0] },
    { is: 'cauldron', at: [2, 0.6], color: '#7fd23a' },
    { is: 'lantern', at: [-3, 1], turn: 90, color: '#7dff5a' }
  ]
};
```

`at` is x and z, `y` lifts a thing, `turn` is in degrees and `size` scales it. Long ones take `to` or `points`. An unknown name or measure throws an error.

| Group | Things |
|---|---|
| Ways | `boardwalk` `platform` `rope-bridge` `ladder` `spiral-stair` |
| Water | `water` (pool or stream) `lily-pads` `reeds` `boat` `raft` `waterwheel` |
| Camp | `campfire` `cauldron` `bench` `awning` `weapon-rack` `target` `dummy` `stores` `lantern` `forge` `paving` `boulder` `pen` `clothesline` `stovepipe` |
| War | `palisade` `log-tower` `gate` `tusks` `banner` `skull` `skull-post` `spikes` `shield` `lookout` |
| Lair | `den` `lava` `hoard` `clutch` `shards` `scorch` `skeleton` `bones` |
| Life | `swamp-tree` `fir` `mushrooms` `log` `pig` `frog` `beetle` |

- `mesh.fires` lists what burns: a place, a `size`, how much it smokes, whether one sees the flame, and a colour when it is not that of fire. The library
  draws no flames; lights and smoke are up to the game. `mesh.chimneys` are the mouths of flues.
- The slot `water` is a surface of its own that casts no shadow. It freezes with `weather.snow`.
- One can walk on boardwalks, bridges, stairs and platforms. Trees, water and animals stop nobody.
- Roofs take `cover: 'turf'` for sods with grass and toadstools, and `patches: 'tin'` for sheets of rusty tin.

## Where a house stands

A design says what its people build. A *site* says what the land makes of it:

```ts
import { siteKey, siteWeather, type HouseSite } from '@drusniel/procedural-house';

const site: HouseSite = { biome: 'taiga', height: 900, humidity: 0.6, sea: 12 };
const recipe = createHouseRecipe('contia-house-townhouse', { seed: 4 }, site);
```

- `biome` is one of Azgaar's 13 standard biomes. `HOUSE_BIOMES` lists them in its order, so the place in the list is the id in its maps. `height` is in metres,
  `humidity` 0 to 1 and `sea` in kilometres; what you leave out is as usual for the biome.
- The numbers come to seven traits (cold, hot, damp, dry, high, coast, bare) of three steps each. All places with the same steps get the same recipe, so a thousand
  places cost some dozens of shapes. Use `siteKey(site)` in your own caches, never the numbers.
- `siteWeather(site)` gives snow, moss, dirt and wear to add to the [weather](#weather). It is light and colour only, and builds nothing anew.
- The rules are rows in `config/sites.yaml`: what each trait does, what a region does its own way, and what only several traits bring about together.
- Without a site a design is as it was drawn.

## Materials

```ts
import { withHouseMaterial } from '@drusniel/procedural-house';

const thatched = withHouseMaterial(createHouseRecipe('house-farmhouse'), 'roof', 'proc-thatch');
```

`HOUSE_MATERIAL_PRESETS` lists the materials with their family and a colour for a chip. To give one wall or roof
its own, build with `components: true`, read the `region.id` of the part (`housePartOf(mesh)`), and set it in
`materialAreaOverrides`.

Materials marked `scanned` load textures. The package does not carry them: serve the repository's
`public/textures/` and call `setHouseTextureBase('/my/textures/')`. Without them nothing else changes but
the fine grain on stone.

## Weather

```ts
import { HOUSE_WEATHER } from '@drusniel/procedural-house/three';

HOUSE_WEATHER.set({ dusk: 1, snow: 0.6 });
```

`dusk` lights the windows and lamps; `snow` and `wet` lie on what faces up, and with the snow icicles grow along the eaves; `moss`, `grime` and `wear`
multiply what the recipe's `weathering` gives, and `soil` the earth and moss at the foot of the walls. These are uniforms: nothing is rebuilt or recompiled.

### Looks

```ts
import { HOUSE_LOOKS, houseLook, HOUSE_WEATHER } from '@drusniel/procedural-house/three';

HOUSE_WEATHER.set(houseLook('drusniel')); // also 'storybook', 'street' and 'designed'
```

The Lab starts new scenes with `drusniel`. The library starts with `designed`. Setting a look changes uniforms and preserves the recipe, mesh, collision and rooms.

- `drusniel` softens variation between neighbouring stones, cools recessed joints and adds coloured diamonds and warm daylight to the glass. The Lab adds distant woods only in standalone grassy house scenes. Those woods are outside the exported house.
- `storybook` groups colours by material and softens relief and small wear.
- `street` brings out relief, water stains and splashed earth.
- `designed` resets the finish. The procedural planters, filtered leading and updated weather noise are shared across finishes.

The values are in [`config/looks.yaml`](../config/looks.yaml).

## Models for other programs

```ts
import { exportHouseGlb } from '@drusniel/procedural-house/three';

const file = await exportHouseGlb(house, recipe, { textures: true, signal });
```

Without `textures` a GLB has plain colours with baked shade. With them it has colour, relief, gloss and shade as maps, in the palette
that the library draws. It waits for scanned textures and fails, naming the material, when one is missing or takes over 20 seconds.
Moss, rain, snow, looks, stone's finest grain, leading in the glass and sunbeams are shaders and stay behind. The terms of scanned
textures are in [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md). The recipe travels in the file's extras. It needs a page, for its canvas.

## Collision

```ts
import { createHouseCollision, createHouseWallSegments, pushOutOfWalls } from '@drusniel/procedural-house/collision';

const { positions, indices } = createHouseCollision(middleMesh); // for a physics engine
const walls = createHouseWallSegments(middleMesh);               // for a simple walker
const [x, z] = pushOutOfWalls(walls, wantedX, wantedZ, 0.34);    // in the house's own frame
```

Give both the `middle` level (`house.meshes`): near detail only slows them down.

## Going inside

```ts
const [mesh] = await builder.build(recipe, { interior: true });
const house = createHouseObject(recipe, [mesh]);
const walk = createHouseWalkMap(mesh);                       // from ./collision
const [x, z] = walk.keepOut(wantedX, wantedZ, foot, 0.27);   // walls, at the height of the body
```

With `interior: true` the doors stand open, floors, ceilings, stairs and furniture are added, and every room of every design can be
walked to. `mesh.interior.rooms` lists them with their doors and windows, their `use` and the `pieces` of furniture in them. It costs about half as many triangles again, so build
it for the houses near a visitor and leave the others shut, as the Lab does.

Daylight and firelight in the rooms are baked into the vertices. The sun's beams are worked out in the shader from the windows of one
house, without shadow maps or extra passes: `createSunShafts()` holds them, or `HOUSE_SUN_SHAFTS` if you make none.
Each beam costs time in every pixel of the house: call its `see(camera.position)` before a frame, and only the visitor's own storey has beams.
`createDustMotes()` adds the dust that glints in them. [`IndoorLight.ts`](../src/engine/IndoorLight.ts) shows how the Lab aims them
and opens the eyes of the camera in a dark room.

## Keeping built houses

```ts
const builder = createHouseBuilder({ createWorker, workers: 3, memory: 200, store: { name: 'my-game-houses' } });
```

`memory` keeps that many megabytes of finished houses at hand. `store` keeps them in the browser between visits, up to 160 MB unless
you give `megabytes`, and drops what was used longest ago. Both are off by default. A new version of the generators never shows old meshes.

Scanned surfaces are uploaded once for all houses that lay them in the same way. When the last of these houses is disposed of they stay for a while, up to 48 MB, for the
next one; so dispose of houses you no longer show.

## Walls

A free-standing wall is a line on the ground with a height, a style of stone and openings. What the Lab's *Walls*
mode does with a finger are plain functions here, and each returns a new wall:

```ts
import { carveWalls, drawWall, openWall, raiseWall, serializeWalls } from '@drusniel/procedural-house/walls';
import { createWallBuilder, createWallObject } from '@drusniel/procedural-house/three';

let wall = drawWall([{ x: 0, z: 0 }, { x: 4, z: 1 }, { x: 9, z: 0 }], { id: 'yard', look: { height: 2.4 } });
if (!wall) throw new Error('Too short to be a wall.');
wall = openWall(wall, { x: 4, z: 1 }, { kind: 'gate' });
wall = raiseWall(wall, { x: 8, z: 0 }, 1.2);

const builder = createWallBuilder({
  createWorker: () => new Worker(new URL('@drusniel/procedural-house/walls-worker', import.meta.url), { type: 'module' })
});
const object = createWallObject(wall, await builder.build(wall));
scene.add(object.object);

// After an edit only the stretches that changed are built and swapped.
const next = raiseWall(wall, { x: 2, z: 0 }, 0.5);
object.update(next, await builder.build(next, { known: object.known() }));
```

With `createWallObject(wall, mesh, { moving: true })` the stones travel: new ones drop in, the lowest course first, and those that lay there before go to their
new place. Call `object.advance(seconds)` on every frame while its `moving` is true; `knocks` says how many stones touched just then, for a sound.

| Function | What it does |
|---|---|
| `drawWall` | Freehand stroke, straight line or circle to a wall. Closes a loop that ends where it began; `null` when too short |
| `openWall`, `carveWalls` | An arch, door, gate or window at a spot, or wherever a stroke crosses |
| `raiseWall`, `levelWallTop` | Pulls the top up or down round a spot, or makes it level again |
| `moveWallPoint`, `addWallPoint`, `removeWallPoint`, `bendWall`, `moveWall` | Reshapes the line. `snapWallPoint` says where a dragged point catches |
| `withWallLook` | `style`, `height`, `thickness`, `top`, `growth` and `material` |
| `serializeWalls`, `parseWalls` | Text to keep |

A path opens the walls it goes through. It is a record of its own, and the gates are worked out from walls and paths, so they go and move
with them:

```ts
import { drawPath, pathCrossings, pinCrossing, wallsWithGates } from '@drusniel/procedural-house/walls';

const path = drawPath([{ x: 4, z: -6 }, { x: 4, z: 6 }], { id: 'way', width: 1.6 });
if (!path) throw new Error('Too short to be a path.');
const crossings = pathCrossings([wall], [path]);
const [built] = wallsWithGates([wall], crossings);   // build this one, keep `wall`
```

| Function | What it does |
|---|---|
| `pathCrossings` | Every place where a path meets a wall: `open`, `pinned`, `own` (it goes through an opening that was there), `shut`, or `refused` with a `reason` (`slant`, `wide`, `end`, `height`, `taken`, `touch`) |
| `pinCrossing`, `shutCrossing`, `restoreCrossing` | Makes a gate an opening of the wall, walls it up, or leaves it to the path again. Each takes and returns `{ walls, paths }` |
| `followCrossings` | After lines were changed: keeps each decision with its own crossing |
| `distanceToPaths` | Metres to the nearest path's edge, to keep grass and stones off it |
| `pathLine`, `withPathLine` | The path as a line that `moveWallPoint`, `bendWall` and the others take, and back |

Openings made by hand always win. A wall lower than 2.6 m opens to the sky; a higher one gets an arch. The rule is the one that castle walls
of a composition use for their roads (`PathCrossingRule.js`).

Pass `ground` to `builder.build` (from `sampleWallGround`) to let a wall follow a landscape; without it walls stand on
y = 0. The rows of a `WallGround` run towards +z, and its `minX` and `minZ` count tiles, not metres: a map whose rows run
towards -z has to be turned over first. For collision give
`wallParts(mesh)` to `createHouseWallSegments` or `createHouseCollision`.

A terrace is ground raised inside a closed line, held by a wall. `drawTerrace` makes one, `raiseTerrace` changes its height, `terraceSteps` gives the
steps where paths climb it, and `terraceLand(terraces, paths)` the height of the ground for whatever stands on it.

## Keeping meshes yourself

A builder with a `store` keeps houses between visits. An app with a cache of its own can key it the same way:

- `houseKey(serializeHouseRecipe(recipe), level, components, interior)` changes with everything that decides a house's mesh.
- `GENERATOR_VERSION` is the part of it that names the generators. It changes only when they do, not with every release.
- `WALL_GENERATOR_VERSION` from `./walls` does the same for `generateWall`.
- An app that streams its walls can take the two halves of `generateWall` from `./walls`: `planWall` lists the pieces and `buildWallPiece` makes one in the detail its distance asks for.

## Pieces of your own beside the houses

`./kernel` has what must be the same on both sides, without three.js: `createRandom` and `mixSeed`, the projection of the
workshop's textures (`projectedUvAt`, `WORKSHOP_UV_DENSITY`), and where a door or a window may be (`OPENING_RULES`, with
`OPENING_RULES_KEY` to keep beside a plan made under them). Everything else in the kernel may change without notice.

## Without three.js materials

`generateHouse` and `generateHouseLevels` return plain typed arrays: positions, normals, uvs, linear vertex
colours, baked shade and indices for each material slot. The geometry code uses three.js for its math, so the
package must be installed, but no renderer is touched and it runs in Node.

## Large crowds and indirect lighting

Pass an initialized WebGPU `renderer` in the options of `createHouseCrowd` to enable GPU visibility. VillageScene already supplies it. Call `crowd.update(camera, renderer.domElement.height)` before rendering with that same renderer. The default threshold is 64 copies **of one design**. Set `gpuMinimum` to override it or omit the renderer to force CPU selection. The threshold is provisional. WebGL, moving houses and smaller sets keep CPU selection. Recreate the crowd when replacing the renderer.

`crowd.indirect` indicates GPU mode. Compute shaders test bounding spheres against six frustum planes, choose projected detail, compact transforms and lamp values, then write indirect counts. They skip unchanged views. Shadows and ground contacts retain their existing standing sets. There is no depth occlusion test. CPU instance counts in GPU mode describe capacity. Use a GPU capture to inspect actual indirect draws. Use the CPU path if you require CPU instance picking.

For interiors built with transport, `config/room-transport.yaml` controls `probes.enabled`, `directionality` and `secondaryBounce`. Each receiver stores four RGB coefficients for diffuse daylight and its directional response. The bake reuses visible aperture samples and existing surface links. The room worker evaluates the field in house space and handles direct sun and fire separately. Probe storage costs 48 bytes per sample, up to 1.5 MiB per 32,768-sample transport before worker copies. A missing field uses the original one-bounce solve. Rebuild after YAML changes.

## Hierarchical settlement proxies

Use `createSettlement` from the Three adapter for a static layout with multiple designs. Pass source houses containing a closed far mesh. Each position is in settlement space, with height in metres and yaw in radians. Keep the returned group as the common parent when moving the town.

```ts
const town = createSettlement([
  { house: cottage, copies: cottages, contact: cottageContact },
  { house: inn, copies: inns, windowLevel: i => lamps[i] ?? 1 }
], { renderer, defer: true, onReady: requestRedraw });
scene.add(town.object);
town.update(camera, renderer.domElement.height); // before each render
```

- The default library build is synchronous. The Lab uses `defer: true` to prepare one design per animation frame and merge on a later frame. Crowds remain visible during preparation. The optional `onReady` callback requests a redraw after preparation. Omit `renderer` for CPU crowd selection. Pass `proxies: false` for the original crowds alone.
- `town.show(designIndex, copyIndex, false)` removes a closed copy for a visit. Pass true to restore it. Call `town.refreshWindows()` after the lamp schedule changes. Supply the same weather uniforms as the source houses if using custom weather.
- `town.proxyStats` reports eligible and selected copies, merged buffer bytes and active proxy triangles and draw ranges. It excludes crowd meshes, contacts, shadows and temporary preparation data. Geometry is static. Recreate the settlement after changing recipes or placements. Dispose the settlement before its source houses and contacts.
- The spatial tree splits the longest horizontal axis at its median. Each branch tests the nearest depth of its bounding sphere against the configured pixel budget. It uses half a grid cell diagonal as an error estimate with a floor from the far LOD. The estimate is not a measured surface deviation. Adjacent selected index ranges share a draw. Hidden houses split those ranges.
- Tune `settlement` in `config/craftsmanship.yaml` and regenerate configuration. The default 16 MiB limit applies to merged geometry, conservatively budgeting 32-bit indices. Designs that do not fit, have no closed far model, are animated, are too small or simplify poorly stay on the crowd path. Source meshes remain resident for immediate return. Ground contacts and middle shadow casters retain their existing ownership.
