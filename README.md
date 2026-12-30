# Procedural House Lab

Medieval houses, towers, gates, street props and free-standing walls, built in code. A deterministic generator (the
library) and a realtime three.js WebGPU workshop for authoring with it (the Lab). It works with a
mouse and on a phone.

New scenes start with **Look → Finish → Drusniel**. Look for enamel diamonds in the glass, warm rooms behind the leading and cool colour in sheltered joints. On grass, a distant tree line frames the house. Select **As designed** to remove the finish and tree line, or set **Scene → Grass** to zero to clear the meadow. Existing projects keep their selected finish.

See the [architecture, materials and performance QA guide](docs/House-Character-Visual-QA.md) for the native GPU comparison and reproducible geometry checks.

Open **Light → Lighting quality** to switch between Legacy, Performance, Balanced, High and Ultra. The Lab remembers your choice on this device. Start with Balanced for room bounce on WebGPU. WebGL 2 uses Performance for higher requests. See [lighting settings and visual checks](docs/House-Lighting-Visual-QA.md).

**Live demo:** [danielsobrado.github.io/drusniel-procedural-houses](https://danielsobrado.github.io/drusniel-procedural-houses/)

![Hearthsmoke village at morning and dusk, Elenoria ancient woodland, and Zuraldi hillside](docs/images/v0-3-showcase.jpg)

The headings V0.3, V0.2 and V0.1 mark stages of the Lab, newest first. Each picture was rendered from the code of that stage.

## V0.3 living villages, weathered palettes and depth

- **Living meadows, wildflowers and biome understories:** continuous multi-LOD curved grass carpets with warm sunlit tip transmission, palette-driven camomile blossoms and bell-floret spires, pinnate oval-leaf foundation bushes with ground-contact occlusion and climbing vines, and enclosing woodland groves tailored to each biome and people.
- **Weathered Drusniel palettes and shallow Depth of Field:** ten regional palettes unifying plaster, timber, roof tiles, stone, foliage and horizon air, paired with a WebGPU shallow Depth of Field pass in villages that holds cottages sharp while softening distant trees into painterly bokeh.
- **Ray-box interior-mapped windows:** shut leaded windows project 3D parallax medieval rooms (hearth, parlour, workshop and hall) directly in TSL with zero extra draw calls, deferring full indoor meshes until a walker approaches the door.
- **Lighter villages and richer craftsmanship:** hierarchical settlement proxies, WebGPU indirect crowd compaction, distance-aware roof and log relief, regional house dressings (`timber`, `quoined`, `stone`) and baked room daylight bounce.

![Ray-box interior-mapped leaded windows at sunset, and Frostgard winter taiga](docs/images/v0-3-details.jpg)

## Since V0.2: places, and houses that go up

- **Whole places to build:** a goblin village on piles over a bog, an orc war fort inside its palisade, and a dragon's den with its hoard, between lava and black glass. Each region has a
  small place of its own as well, from a fishers' landing in Zuraldi to a terrace in the crowns of Elenoria. Fires burn, chimneys smoke and lanterns light the ground at night.
- **Houses go up piece by piece,** each as its people build.
- **Paths shape what they meet:** they open a house where they run into it, and cut steps into raised ground.
- **Windows and doors slide** along their wall, and a ring of the region's colours opens beside a wall one rests on.

![A goblin village over its bog, an orc fort, a dragon's den and three small places](docs/images/places.jpg)

## Since V0.2: ten regions in any land

- **Every region builds in its own way.** Wyrmreach in lava rock and obsidian, Frostgard in logs and in blocks of ice, Contia in tall German
  half-timber, Zuraldi in whitewashed Basque farmhouses, Elenoria in grown wood. Stonehold is hewn out of granite and Umbra'kor out of black rock, with the living rock still behind the houses.
- **Ruins and outposts:** each region has a fallen house, tower, hall and wall, and orcs and goblins have watch posts, road gates and camps.
- **The land has its say:** *Scene, Land and climate* puts a house or a whole village into one of Azgaar's 13 biomes, at any height, humidity and way to the
  sea. Roofs grow steep under snow and flat in the desert, the wet lifts houses on stilts, the coast shortens eaves and bleaches boards, and each people answers in its own way.
- **Music of each region, and some sounds** for building. Both have a volume of their own.
- **Quick to come back to:** a village that was shown before stands again in about 1.3 s instead of 5, houses share their textures, and what is
  kept has a limit in bytes.

![Ten regions, eight kinds of building each](docs/images/regions.jpg)

![The same houses in other lands](docs/images/lands.jpg)

## V0.2 step inside

- **Every house can be walked,** outside and indoors: every design, in the village and among your own walls too. Rooms are furnished, and
  stairs and ladders lead to those upstairs.
- **Sunbeams indoors:** the sun falls through the windows in dusty beams and lies on the floor in the shape of the panes. At night there is
  candlelight. *Sunbeams indoors* says how dusty the air is.
- **Houses stand in the ground:** earth and moss climb the foot of the walls, the soil is shaded and trodden round them, and grass grows right up to the stone.
- **Faster:** copies of a design are drawn together, so a village of 40 houses takes 79 draw calls instead of 287. Finished houses are kept between visits.
- **Pictures on request:** an [MCP server](#improving-it-with-an-assistant) lets an assistant see what it changes.

![Frostgard by day and by night, with its people, chimney smoke, icicles and braziers](docs/images/v0-2-frostgard.jpg)

![A street that climbs between the houses of Frostgard, and Stonehold among its hills](docs/images/v0-2-uneven.jpg)

![A village street in the morning, and a tavern in its grass](docs/images/v0-2-ground.jpg)

## V0.1 houses, villages and walls

![The Lab with an L-shaped cottage, its library and its settings](docs/images/house.jpg)

## The Lab

```bash
npm install
npm run dev
```

- **House:** 509 designs to start from. Change the shape, roofs, materials, age and seed, shuffle with locks on what should stay,
  give single walls and roofs a material of their own, and compare two versions: what differs is listed, and one can take the shape or the materials of the other.
- **Library:** mark favourites, come back to recent designs, and filter by use, storeys and what can be changed.
- **Tap a roof, a wall or a window** and it says whose it is. Shape, Paint and Walk then start from there, and it stays chosen when the house is built again.
- **Paint** that surface alone or every one of its kind, and give it back what it had. Rest on a material and the house wears it before you decide.
- **Shape** a house by pulling its walls, eaves or ridge. A clay model follows the finger, and everything you did not touch keeps its
  stones, timbers and paint.
- **Take a tower by its rings:** pull a ring to make it wider, an arrow to raise its walls or its roof, and the cross to move it over the ground. Walls that end in it follow,
  it joins the corners and walls of the house, and it never blocks a door. Buildings of a castle or a farm move the same way.
- **Build on to it:** while you shape it, add a wing, a lean-to or a porch on posts to a house, a barn, a tower or a manor, and pull it longer, wider, higher or along its wall. Roofs join by
  themselves, the new rooms have doors and windows, and whatever is in the way is named. A pull that comes near the eaves, a corner or another part is taken there.
- **Village:** the designs of ten peoples set out round a square, as many houses as you like. Townsfolk of that land walk its streets, its own
  trees and rocks stand round it, the ground rises and falls under its houses, chimneys smoke, and in Frostgard it snows, with ice on the eaves and fires burning in braziers. All of that comes from the [other Drusniel projects](#other-drusniel-projects).
- **Walls:** draw a wall with one stroke and it stands there in stone while you draw.
  - *Draw* freehand, in lines or circles. End where you began to close it.
  - *Path* lays a way over the ground. It cuts its own gate into every wall it goes through, arched or open to the sky, says why when
    none fits, and goes to the door when it ends near one. Keep a gate, wall it up, or let it follow the path.
  - *Carve* an arch, door, gate or window with a tap, or with a stroke across the wall.
  - *Raise* it by pulling: steep stretches climb in whole blocks.
  - *Edit* its points, bends and openings, or move it.
- **Walk** through what you made, in the street and indoors. Every house with a door can be entered, in the village and among your walls
  too: rooms are furnished, stairs and ladders lead up, and the sun falls through the windows in beams.
- **Finish** switches between Drusniel, As designed, Storybook miniature and Street view without rebuilding the house.
- Time of day, snow, rain, fog, moss, dirt and wear change at once, without rebuilding.
- Projects are kept in the browser, and travel as a link or a file. Export GLB models, plain or with textures, or recipes for the library.

![A castle court, drawn as four walls](docs/images/walls.jpg)

| A village | On a phone |
|---|---|
| ![Sixteen houses round a square](docs/images/village.jpg) | <img src="docs/images/phone.jpg" alt="The Lab in a phone-sized window" width="220"> |

WebGPU is used where the browser has it, and WebGL 2 elsewhere. The menu lists every control.

![Two cottages, as designed and built on](docs/images/build-on.jpg)

## The library

`@drusniel/procedural-house` is what the Lab runs on. The same recipe always gives the same house.

```ts
import { createHouseRecipe } from '@drusniel/procedural-house/presets';
import { createHouse } from '@drusniel/procedural-house/three';

const house = await createHouse(createHouseRecipe('house-tavern', { seed: 12 }));
scene.add(house.object);
```

Three levels of detail, geometry in workers and kept between visits, rooms to walk in, copies drawn together, weather as uniforms, collision, and walls that rebuild only the stretch you
changed: see [using the library](docs/library.md) and [a complete example](examples/three-village/main.ts).

## Layout

| Folder | What is in it |
|---|---|
| `src/kernel` | The generators: masonry, roofs, timber, openings, walls, surfaces |
| `src/library` | The typed library over them |
| `src/app`, `src/engine`, `src/ui` | The Lab |
| `tools/lab-mcp` | Pictures of the Lab for an assistant |
| `config` | Presets, materials and every tunable number. `npm run generate:config` turns it into code |

## Working on it

See the [quality and performance roadmap](docs/Drusniel-House-Lab-Roadmap.md), the [house lighting plan](docs/House-Lighting-Plan.md) and the [implementation prompt](docs/house-lab-implementation-prompt.md) for the next stages of the Lab.

```bash
npm run verify
npm run pack:check
```

`verify` runs the configuration check, all tests and both builds. `npm run test:every` walks through every room of all 509 designs, which
takes some minutes. `pack:check` installs the packed library in a separate project
and uses it there.

## Improving it with an assistant

`tools/lab-mcp` is an MCP server that runs the Lab in a hidden Chrome and hands back pictures of it. `.mcp.json` registers it, so an
assistant such as Claude Code offers it when opened in this folder. The Lab is loaded again whenever a source file has changed.

| Tool | What it does |
|---|---|
| `lab_options` | Lists designs, times of day, peoples and grounds |
| `lab_picture` | Pictures a house, built on or as designed, village or wall from any side, from the street or from inside a room, and keeps it under a name |
| `lab_sheet` | Puts kept pictures side by side for before and after, or into a collage such as the ones above |
| `lab_measure` | Counts draw calls and triangles, and times a frame |

The same from a shell: `npm run lab -- lab_picture '{"name": "tavern", "design": "house-tavern", "inside": {}}'`. Pictures go to
`.pictures`, which git leaves out. Set `LAB_BROWSER` to `msedge` to use Edge.

## Where it comes from

The generators grew up in the [Drusniel world builder](https://github.com/danielsobrado/drusniel-world-builder), and the interface
in the [Procedural Stone Lab](https://github.com/danielsobrado/drusniel-procedural-stones). Walls are drawn in the spirit of
Tiny Glade; no code or art of that game is used.

## Other Drusniel projects

| Project | What it is | Links |
|---|---|---|
| Lore | The world of Drusniel: its story, realms and peoples | [Site](https://www.drusniel.com/) · [Code](https://github.com/danielsobrado/drusniel) |
| Gods' End | A third-person exploration demo in the browser, set in that world | [Play](https://gods-end.com/) · [Code](https://github.com/danielsobrado/drusniel-gods-end) |
| World Builder | Three.js WebGPU RPG world builder, editor and simulation on Azgaar maps | [Code](https://github.com/danielsobrado/drusniel-world-builder) |
| Stones | Boulders, cliffs, spires and carved rocks | [Lab](https://danielsobrado.github.io/drusniel-procedural-stones/) · [Code](https://github.com/danielsobrado/drusniel-procedural-stones) |
| Houses | Medieval houses, towers, gates, walls and street props *(this project)* | [Lab](https://danielsobrado.github.io/drusniel-procedural-houses/) · [Code](https://github.com/danielsobrado/drusniel-procedural-houses) |
| Textures | Layered procedural materials, with PBR export | [Lab](https://danielsobrado.github.io/drusniel-procedural-textures/) · [Code](https://github.com/danielsobrado/drusniel-procedural-textures) |
| Valleys | Grass, trees, undergrowth and whole planted valleys | [Lab](https://danielsobrado.github.io/drusniel-procedural-valleys/) · [Code](https://github.com/danielsobrado/drusniel-procedural-valleys) |
| NPCs | Medieval townsfolk of six races, plus animals and monsters | [Code](https://github.com/danielsobrado/drusniel-npcs) |
| Population Simulator | Deterministic town simulation of people, trade, rumours and plots | [Lab](https://danielsobrado.github.io/drusniel-population-simulator/) · [Code](https://github.com/danielsobrado/drusniel-population-simulator) |

CC BY-NC-ND 4.0. Textures are CC0: see [which licence covers what](LICENSE-LAB.md) and the [third-party notices](THIRD_PARTY_NOTICES.md).
