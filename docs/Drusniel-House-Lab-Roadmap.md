# Drusniel House Lab · Quality and performance roadmap

Lighting candidates are opt-in. See [implementation evidence](House-Lighting-Implementation.md#implementation-evidence) and [visual QA](House-Lighting-Visual-QA.md).

**Review date** 26 December 2026  |  **Source** [main at d16af79](https://github.com/danielsobrado/drusniel-procedural-houses/tree/d16af79a8e8c860603f6489ac6676f515219953b)  |  **Package** 0.2.0-beta.1

**Pictures** of each version, with their weak points, are in [docs/review](review/README.md).

**The visual target** is a place that feels inhabited. A visitor should be able to guess the region from the roofline, the trade from the doorway and what happened this morning from the room. A cosy home can have a cracked sill, old walls and a clean, carefully scrubbed table. Preserve the care its occupants take. Reserve obvious damage for the places that have earned it.

**Start with three complete, walkable scenes.** Use the same high standard at the end of a lane, on the doorstep, inside the door and close to a work surface. Develop exterior and interior together. Start this work as soon as the baseline cameras are fixed, before the general editor rollout.

**Lighting update · 29 December 2026.** The [house lighting plan](House-Lighting-Plan.md) expands packages 01, 07 and 08. Start with the raised-deck and sealed-room checks, then test light reflected from real surfaces in the cider house. The plan includes the implementation order, cost model, fallback paths and release checks. The work is pending.

## Three scenes to set the quality bar

### Scene A · Rain stops at the Zuraldi cider house

Use `zuraldi-inn-tavern`, with the existing `zuraldi-baserri` as a reference for regional construction. A broad terracotta gable shelters a limewashed front. The faded green shutters keep their stronger paint inside the hinge folds. One wet stone at the end of the eave catches the sky. A strip of moss follows the low return wall, interrupted by a swept path. One replacement tile is brighter than the rest of the course.

Through the portal, the light falls across the top of an oak cask and stops at its lower hoop. Keep the floor damp just inside the entrance and dry by the fire. Place two green glasses on the scrubbed end of a long table, a folded cloth on the bench and a small cluster of barrels against a cool wall. Leave the opposite half of the table clear. A soft green reflection underneath the open shutter connects the room to the outside.

**Prove it** at overcast noon and after clearing. Keep the same repairs, stains and furniture. The wet band contracts, the stone loses its highlight, and dry patches beneath the eaves remain visible. Show the room from the street and the street from the serving bench.

### Scene B · Last light at the Frostgard alehouse

Use `frostgard-inn-tavern`. Give the entrance a sheltered recess, steep roof over compact tarred logs and a high stone plinth. Snow clings to the lee side of a ridge and collects behind the woodpile. The nearest steps have been cleared. A fresh split face on the stacked pine is the brightest warm detail outside. Keep ivy out of this region.

Inside, set the hearth against the flue wall. The stone behind it is soot-darkened, the floor in front is clean from sweeping, and an iron poker catches one thin highlight. Heavy wool hangs from a peg rail above a drip tray. Bench corners are rounded where people slide past. Window light stays cool while firelight reaches the nearest faces of tables and beams. Leave the roof space dark enough to hold the room together.

**Prove it** in blue dusk, neutral noon and an unlit material view. The shape and joinery must carry the scene without glow. Hide the fire in a diagnostic pass and verify that the hearth tint, reflected warmth and exterior window light respond consistently.

### Scene C · A wet morning on the Grukmar boardwalk

Use `grukmar-goblin-inn-tavern`. A reed roof leans slightly toward its older pile. A newer brace straightens the landing. The waterline darkens the lower posts. Moss lives above that line on shaded faces. Planks have pale worn centers, dark seams and a short run of conspicuously newer boards. The path joins a raised deck at the threshold. Give the scene a low marsh bank and broken reflections without requiring a full water simulation.

Inside, the same patched boards lead toward a net being mended by a window. A shallow basket holds floats and a hook rack leaves a clear swinging space by the door. Dry reeds hang high. Damp stays low and near openings. Use a single colored lantern as the evening focal point. Break repetitive verticals with a sagging rope and a cloth pulled tight at two corners.

**Prove it** from under the landing, along the deck and behind the net. Check post continuity, the underside of the deck, lashings, actual stair access, support contacts, dry sleeping surfaces and shadow under every suspended object.

## The regional art guide

The ten city YAML files already define distinct styles. The following extensions are proposed art direction. They preserve those identities while adding new scene composition, occupation and wear. Keep the orc and goblin kits distinct even where the village picker groups them together.

| Region and reference preset | Exterior silhouette and setting | Interior identity | Where age shows |
|---|---|---|---|
| Lumeshire · `lumeshire-shop-baker` | Tight slate gables, dark oak, pale plaster, a covered bread counter on a narrow lane | Plaster oven, cooling racks, linen, flour board in side light | Swept doorstep, flour caught in joints, chimney soot and a recently limewashed patch |
| Stonehold · `stonehold-inn-roadside` | Squat granite steps, battered base, deep basalt lintel, low slab roof and heavy iron straps | Vaulted service niche, bronze taps, stone benches with fitted pads, stacked casks | Chisel direction, burnished handholds, dark seep seams and chipped cart corners |
| Grukmar orcs · `grukmar-orc-house-longhouse` | Broad turf roof, paired log posts, uneven fieldstone and a deep entrance | Shared hearth, large utensils, hides, braced benches and hanging iron | Smoke along roof timbers, compression at lashings, scars low on posts and earth polished by feet |
| Grukmar goblins · `grukmar-goblin-inn-tavern` | Pile cluster, lifted boardwalk, off-center reed cone and pieced deck | Net repair, patched lamps, baskets and suspended dry goods | Tideline, algae, damp end grain, mismatched repairs and rope wear |
| Frostgard · `frostgard-inn-tavern` | Steep snow-shedding profile, tarred log ends and a sheltered porch | Boot bench, wool, firewood and a deep hearth | Thaw splash, snow shadow under overhangs, rubbed tar and soot. No ivy |
| Zuraldi · `zuraldi-baserri` | Wide front gable, sandstone portal, whitewash and painted balcony overlooking a working yard | Oak table, cider fittings, copper pot, woven cloth and a stone threshold | Faded balcony top rail, rain-darkened plinth and local repainting |
| Elenoria · `elenoria-house-round` | Tapered silver bark, branch cradles, leaf canopy and open platforms | Woven alcoves, curved storage, filtered leaf light and a raised reading seat | Bark growing around supports, thick moss on root forks, foot-polished living wood |
| Umbra’kor · `umbrakor-house-courtyard` | Tiered basalt, pointed voids, a dark cavern backdrop and restrained phosphor glass | Cut-stone niches, narrow bridges, iron links and pools of mineral light | Condensation, mineral trails and fungus in damp fissures. Exclude ordinary meadow, sunlight shafts and garden ivy by default |
| Contia · `contia-house-tower` | Ordered pale stone, dark reveals, fine copper roofs and an observatory terrace | Archive oak, desk at an arched window, instrument stands and document drawers | Precise replacement stones, copper runoff at drains, ink near the work surface and worn stair centers |
| Wyrmreach · `wyrmreach-house-longhouse` | Low tied roof, windward shutters, bleached salvage boards and a sheltered yard | Chart table, storm lamp, drying oilskins and heavy latches | Directional salt crust, wind-scoured faces, rusty fasteners and a single unnaturally smooth precursor stone |

### Break the repeated asset pattern

The ten existing tavern thumbnails show strong palette and roof differences, yet the same compact block and curved front enclosure recur. All ten resolve to the `inn-tavern` blueprint in `ShapeCityTrade.js`. It starts with an 8 × 7.2 m two-level body, a right bay, a door hood and a beer-garden wall. Change the way the plot works before adding ornamental variants.

- Give a trade two or three **spatial arrangements** with functional entrances, work area, service route and a clear street edge. For inns start with roadside hall plus stable, sheltered courtyard plus side service door, and narrow urban corner plus upper guest rooms. Replace the garden wall with a raised landing in the marsh, a shared arcade in a dense town or a snow porch in Frostgard. Keep every authored landmark override.
- Drive selection from plot width, slope, street position, climate and building use. Explicit designer choices win. If a candidate does not fit, choose the next valid compact arrangement in stable order. Never squeeze a stair or entrance below traversal limits. Preserve a clear route to the street.
- Separate **age, maintenance, wealth, occupation and weather**. An old prosperous inn can have new shutters, a worn stair and a swept yard. A poor workshop can be carefully repaired. A storm can wet both without changing their history. Choose a dominant construction period and one later intervention for an ordinary building. Reserve a second intervention for large multi-wing properties.
- Treat each scene as a continuous place. The woodpile belongs near a heated room, ash near a hearth, and the delivery route should reach storage. The position of a chimney must agree with the hearth. The window that lights the desk must occupy the same wall in the street view. Test each relationship from both sides.

## An explicit standard for every asset

| Review distance | What must hold up | First rejection reason |
|---|---|---|
| Village skyline | Recognizable culture and roof hierarchy without color | A row of near-identical blocks with different tint |
| 8–15 m | Believable load paths, legible entrance, tidy roof joins and a plausible approach | A floating extension, dead path or competing high-contrast noise |
| 1–3 m | Window depth, wall returns, convincing edge softness, attached hardware and material scale | A flush dark rectangle, exposed thin shell or grain across a beam |
| 30–80 cm | Contact shadows, fibers, edge polish, fine tool marks, seams, believable roughness and thickness | A cloth floating over a bench, faceted mug rim, repeated stain or glowing joint |
| Walk-through | Inside and outside agree through door and glass, light transitions stay continuous | Popping room, change of layout, light through masonry or blocked route |

Review everyday assets as strictly as landmarks. Check the back, roof underside, cellar, stair landing, beam ends, interior corners and cheap props in unflattering light. Keep the same composition and design quality across hardware tiers. Reduce imperceptible detail first.


## 1. What the current build does well and where it loses quality

| Evidence on main | Consequence for the plan |
|---|---|
| The built catalogue has **382 compositions and 41 archetypes**, including 22 props in the latter. The Shape tab for compositions exposes global roof rise, overhang, sweep and sag. | About 90% of the catalogue uses the composition path. Editing one volume unlocks more value than improving the random house variant alone. Count editable volumes separately from paths, walls and props. |
| The kernel already resolves contacts, supports, path gates, roof junctions, craft details and styles. The Lab exposes a separate free-standing wall editor. | Give people direct access to those relationships. Bridge the two representations explicitly. |
| [Ground and street images](https://github.com/danielsobrado/drusniel-procedural-houses/blob/d16af79/docs/images/v0-2-ground.jpg) show a strong roof silhouette, high contrast between dark blocks and yellow infill, regular tile bands and broad empty street edges. | Soften competing small contrasts, cluster repairs and enrich the transition from doorstep to street. Preserve the bold roof and large areas of rest. |
| [The cathedral image](https://github.com/danielsobrado/drusniel-procedural-houses/blob/d16af79/docs/images/v0-2-showcase.jpg) has convincing shafts of light alongside dining tables and rugs. The walkable furnishing pass uses four lists, home, hall, store and guard. | Give rooms a purpose before filling them. A sanctuary should read differently from an inn even with lighting disabled. |
| The Lab already supports undo groups, locks, compare, search, sharing, local persistence, touch sheets and regional paint. | Improve discoverability, edit locality and recovery. Keep existing shortcuts and advanced controls. |
| Workers, mesh caching, instancing, three detail levels, adaptive resolution, baked occlusion, weather uniforms and simpler shadow casters are present. | Focus on the actual cost of far geometry, scene dressing, building during interaction, and expensive first entry. |
| The GLB conversion constructs a plain material without assigning texture maps. It bakes some occlusion into vertex color. | Fix export fidelity alongside materials. A new texture should survive a trip to an external viewer. |

### What the live checks added

- **Rendering.** In a local Chromium WebGL2 software render of the default seed-7 cottage at 1280 × 800 CSS pixels and device scale 0.5, I paused the animation loop and used `drawNow(false)` with the same camera. With grass visible, the renderer reported 456,809 triangles and 25 calls. Hiding only the grass gave 74,609 triangles and 24 calls. The difference was 382,200 triangles, about 84% of submissions. One draw call can contain most of the geometry. This is a count, not a time saving.
- **Export.** From the near cottage I exported a GLB using the library function and parsed the binary JSON chunk. Five of seven source materials had maps. Four had color, normal and roughness maps. The GLB had seven materials, zero images and zero textures. The exporter also warned about normalizing a normal attribute. Add a unit-normal check before export and identify the responsible part.
- **Usability.** In 390 × 844 touch emulation the top actions measured 44 px high, the viewport tools 46 px and the lower tabs 55 px. Retain these generous targets. The technical caption wrapped the unit “ms” alone onto the next line, and the tool icons do little to explain their effect on touch. Collapse stats behind an info control, show a text label on selection and keep the selected object visible as the sheet opens. At 1280 × 800 the desktop side panels together take approximately 46% of the width. Offer a one-tap focus view with a visible way to restore both panels.

### Measured baseline

I installed the locked dependencies, built the library and generated **30 design/seed pairs**. Each pair produced all three closed levels in one call and a separate furnished near build. Counts and summed closed mesh buffer estimates below use seed 7. Times are medians across seeds 7, 23 and 71 in this shared Linux workspace with Node 24.24.0, rounded to milliseconds. One warm-up cottage preceded the sweep. Timing includes synchronous generation in JavaScript, with no worker queue, persistent mesh cache, upload or render. The open column measures the entire open build. These small samples identify expensive cases. They cannot establish production frame rates or p95 latency.

| Preset | Near tris | Middle | Far | Far / near | Closed MB | All levels ms | Open ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| house-cottage | 69,812 | 30,588 | 7,584 | 10.9% | 10.56 | 1,068 | 1,099 |
| house-tavern | 50,024 | 21,056 | 5,700 | 11.4% | 7.56 | 756 | 650 |
| house-smithy | 45,740 | 20,116 | 4,468 | 9.8% | 7.28 | 617 | 605 |
| house-generated | 46,464 | 20,244 | 6,572 | 14.1% | 7.44 | 615 | 653 |
| tower | 30,246 | 12,198 | 12,100 | 40.0% | 6.23 | 501 | 435 |
| lumeshire-cathedral | 258,624 | 67,901 | 55,144 | 21.3% | 34.36 | 3,636 | 7,000 |
| frostgard-inn-tavern | 146,067 | 82,634 | 60,118 | 41.2% | 22.92 | 2,572 | 2,531 |
| zuraldi-house-cottage | 51,579 | 21,782 | 14,278 | 27.7% | 7.09 | 579 | 770 |
| umbrakor-house-cottage | 41,862 | 18,098 | 13,132 | 31.4% | 6.31 | 428 | 663 |
| stonehold-inn-roadside | 190,690 | 102,847 | 82,846 | 43.4% | 27.72 | 3,017 | 2,993 |

**Where to spend the first optimization pass.** At seed 7, 56,653 of Stonehold's far triangles are stone. The tower saves just 98 triangles going from middle to far, retaining 11,484 stone triangles. Frostgard retains 20,422 wood, 17,931 mortar and 13,421 roof triangles. A single global stone slider would miss most of the Frostgard problem.

**Reproduce** after `npm ci` and `npm run build:lib` from the repository root. Read elapsed time around the entire call. Adding the per-level build times counts the shared plain build twice.

```bash
node --input-type=module <<'JS'
import { generateHouse, generateHouseLevels } from './package-dist/index.js'
import { createHouseRecipe } from './package-dist/presets.js'
const ids = ['house-cottage','house-tavern','house-smithy','house-generated','tower',
  'lumeshire-cathedral','frostgard-inn-tavern','zuraldi-house-cottage',
  'umbrakor-house-cottage','stonehold-inn-roadside']
generateHouse(createHouseRecipe('house-cottage', {seed: 1}))
for (const seed of [7,23,71]) for (const id of ids) {
  const recipe = createHouseRecipe(id, {seed})
  const start = performance.now()
  const levels = generateHouseLevels(recipe)
  const ready = performance.now()
  const open = generateHouse(recipe, {interior: true})
  const end = performance.now()
  const bySlot = {}
  for (const p of levels[2].parts) bySlot[p.slot] = (bySlot[p.slot] ?? 0) + p.indices.length / 3
  console.log(JSON.stringify({id, seed, triangles: levels.map(m => m.stats.triangles),
    bytes: levels.reduce((n,m) => n + m.stats.bytes, 0), bySlot,
    allMs: Math.round(ready-start), openMs: Math.round(end-ready),
    rooms: open.interior?.rooms.length}))
}
JS
```

## 2. Delivery sequence

Treat the numbers as work package IDs. Begin with 01, then prototype the art direction in 05 and the room and plot rules in 07 on the three lead scenes. Use 02 to recover measured cost and 03–04 to make the result editable. The dependencies below apply to integration. Each row is a separately reviewable change. Effort is relative to this repository. S is a focused module change, M crosses a few modules and L changes generator or editor contracts. All thresholds below are **proposed acceptance criteria**, subject to calibration on named hardware. No speedup is assumed.

| ID | Work | Effort | Depends on | Evidence needed before expansion |
|---|---|---|---|---|
| 01 | Reference scenes and timing instrumentation | S | Current main | Comparable images and trace per case |
| 02 | Grass visibility, actual far shells and shadow cost | L | 01 | Grass A/B, tower, two inns, village fly-through |
| 03 | Fast preview and stable edit identities | M | 01 | Replayed drags, stale result test, undo and reload |
| 04 | One editable wing and automatic joins | L | 03 | Two cottage types, legal and rejected edits |
| 05 | Two coordinated looks and textured GLB | M | 01, 03 | Roof, timber, stone and plaster crops plus external GLB |
| 06 | Direct tools, paths, contextual actions and mobile | L | 03–05 | Complete the first-use tasks below with touch and mouse |
| 07 | Regional house rules, furnishings and inhabited streets | L | 02, 04, 05 | Blind comparisons across three regions and a 40-house walk |
| 08 | Streaming, memory and catalogue rollout | L | 02–07 | Full reachability, both backends, native measurements and rollback |

**First milestone** delivers the Zuraldi exterior and matching interior, from lane to tabletop, with before/after evidence and an export. **Second milestone** proves the rules transfer to Frostgard and Grukmar without bespoke fixes, and makes a wing, roof and pathway editable in `house-cottage` and `zuraldi-house-cottage`. **Third milestone** extends to all regional kits, validates village scale and closes the release checks. Keep each improvement independently switchable during review. No new catalogue entries are needed to prove the first two milestones.

### Progress

*Done* is code in `main`; *verified* names what was run. Pictures are kept on the machine that made them, in `.pictures/` (not in git), and are
made again with `npm run lab`. All pictures and timings are from one Windows desktop with WebGPU. WebGL 2, phones and other cards have not been measured.

| ID | Done | Verified | Still open |
|---|---|---|---|
| 01 | Every picture and timing records recipe, seed, camera, scene, backend and commit (`5d8bf3a`) | Baseline of `zuraldi-inn-tavern`, seed 7, four cameras | GPU timestamps; traces for edit, village and wall cases; seeds 23 and 71 |
| 02 | Grass in cells: only what is in sight, plainer with distance (`5d8bf3a`), and sent to the graphics card only when the view changes | Grass tests; before and after pictures | Far shells for towers and free-form designs, levels by projected size, shadow casters |
| 03 | Walls, openings, roofs and chimneys have lasting names and their own dice (`HouseKit.lane`, `lastingEdits.ts`); grips for width, depth, wall height and roof pitch with a clay model (`ResizeEditor.ts`, `sketchHouse.ts`); the same house is built once for all who ask (`HouseBuilder.ts`) | Replay of 100 samples: one step to undo, untouched sides identical; stale builds, undo, redo, save and reload; `node tools/measure-drag.mjs` pulls the real Lab: 25–47 ms p95 from move to frame on `house-cottage` in three runs of five pulls, 13 ms on `house-generated` in a 390 px window of the same desktop | A phone; single openings and bays by hand (06); towers and manors show a plain block; single walls of a free-form design move only at its right, front and ridge |
| 04 | Wings and lean-tos on village houses and free-form buildings, the cottage's own front wing and free-form walls by hand (`src/library/extend/`, `HouseExtensions.js`, `config/extensions.yaml`); a clay model for free-form designs (`sketchShapes.ts`); a bar for parts (`PartBar.ts`); extensions and porches on posts (`PostLayout.js`, `HousePosts.js`, `ShapePosts.js`); neighbouring windows in one frame (`ShapeWindowPairs.js`, free-form only: village designs have none that near); barns, houses on stilts or a plinth, round, leaning and jettied walls, towers and manors (`BuiltBodies.js`, `hosts.ts`). A pull stops at what is in the way and names it | 100 samples, undo, redo, save and reload on both cottages; untouched regions identical; `npm run test:every` puts a wing and a lean-to on every design that takes them, lets rain fall on the joints and walks into every room; `node tools/check-parts.mjs` with a real pointer: 25 ms p95 on `house-cottage` at 1600×900 when it was made, 34 to 36 ms on 2026-12-27, 16 ms on `zuraldi-house-cottage` in a 390 px window of the same desktop | A phone; flat-roofed houses of one storey take a lean-to and no wing; what has no room inside or is too low says why it takes nothing |
| 05 | Two looks as uniforms from `config/looks.yaml`; textured GLB from the Lab and the library (`a04be22`) | Looks at noon, in rain and clearing; tests; GLB of cottage, cider house and a scanned cottage opened in Blender 5.3 from the Lab's cameras | Shared sag, texture coordinate audit with a checker, repair cohorts, eave and sill masks, byte-aware texture cache; painted region and wall in a textured GLB |
| 06 | The *Finish* control. First tools: Shape, Paint and Walk on the stage with the panels folded for a newcomer, a hint, a way back to the design; a roof, wall or window is named under the pointer, chosen by tap or from a list, and stays chosen through every rebuild (`SurfaceTool.ts`, `surfaces.ts`); paint for one surface or all of its kind, and back. Paths in *Walls*: one is drawn through walls and its gates stand while it is drawn, by one crossing rule for the Lab and for compositions (`PathCrossingRule.js`, `pathGates.ts`); a gate says where it comes from or why none fits, and is kept, walled up or restored; ends join doors and other paths, Shift leaves that out; earth, grass and collision follow. A pulled roof, wall or place is taken to what it nearly meets (eaves, window, ridge, corner, another part) with a line there, by `stops.ts`; Shift or *Join to the house* turns that round. Towers are taken by rings and moved by a cross with their walls (`roundParts.ts`, `groundEdits.ts`), 130 of them in the library. A material is tried on the real house while the pointer or the keyboard rests on it (`PaintBar.ts`). A shuffle shows what locks keep before it runs and says so after. Library: favourites, recent, use, storeys, what can be changed, count (tags from `npm run generate:tags`). Compare: same view and light, a list of differences, the shape or the materials of the other version (`compare.ts`). Recovery: states for building and materials, full or refused storage with *Save project*, damaged projects put aside, a village says why it has no model. The interface is parchment, wood and brass tiles round a scene that fills the window (`tome.css`) | `node tools/check-surfaces.mjs` with a real pointer at 1280×720 and 1920×1080, and in 360×800, 390×844 and 844×390 windows with touch: what is under the pointer is found in 0.3 ms median, 1.2 ms p95 at most. `node tools/check-paths.mjs` in the same windows: moving two paths costs 4 to 8 ms median, 12 ms p95 at most. 199 designs keep the gates they had. `node tools/check-towers.mjs` pulls and moves a turret and a castle tower: 21 and 30 ms median from move to frame, 35 and 39 ms p95 at 1280×720. `node tools/check-editor.mjs` works the library, locks, trying on, joining, comparing and failing storage with a real pointer in all five windows of the gate; `tests/lab/editor.test.ts` and `resize.test.ts` cover the rules, the tags of all 424 designs and the 24,000 letters of a link | A phone; the five first-time users, who have to be asked; a support or shutter that explains where it comes from; units and physical depth of castle walls in the inspector |
| 07 | Rooms furnished by use and region from `config/interiors.yaml` (`07879e0`); cider house front, yard and passage (`923c6b2`) | Furnishing tests; every room of all 423 designs is reached on foot | Frostgard and Grukmar scenes, streets, blind comparisons, 40-house walk |
| 08 | Nothing | | All of it |

**Milestone 1, the Zuraldi cider house, is in place.** The flaws it was first reported with are fixed, in rules that every house shares:

| Flaw | Cause | Now |
|---|---|---|
| Dark blue spikes beside the arch | The balcony door upstairs claimed the wall down to 0.3 m under its sill, so a room without a fire lit it | Walls are parted at each floor and lit by their own storey (`roomLight.ts`) |
| Stray leads in the glass | A pane was made of closed strips whose hidden sides were drawn, and a bent wall broke the pattern | One sheet, leaded by its own coordinates in metres (`windowGlass.js`) |
| Stepped door tops | Every plank ended square | Planks are cut to the arch (`ShapeOpenDoor.js`) |
| Unfurnished floor through the open portal | The shut house has no rooms | A house with an open arch is shown with its rooms as soon as they are built (`HouseScene.furnish`) |
| No wet stone at the eave | | The lowest stone at the front end of the eaves, which no tile covers, mirrors the sky when it is wet, and dries last (`eaveStone.ts`) |
| Pale patch on door and portal jambs | A stone jamb and the side of the opening in the wall lay in one plane | Jambs stand 8 mm proud (`JAMB_PROUD`) |
| Light specks on the gable wall indoors | Bumps in a wall that faces away from the sun leaned over to it | Such a wall gets no sun (`turnedFromSun` in `houseRooms.js`) |

Seen from the street, those rooms showed more, which is fixed too: beams that ran out through the wall over an arch and through the roof, a roof
underside lit as if outdoors, and dark spots on plaster. Such a house now stands with its doors open. In a village the houses still open only when
somebody comes within 14 m.

The room was slower than the one it replaced, because walls behind walls were shaded in full. An open house now draws its depth first
(`firstDepth.ts`), and only what is seen is shaded:

| 1600×900, milliseconds a frame | Before (`f521683`) | Milestone 1 (`a04be22`) | Now |
|---|---:|---:|---:|
| `house-cottage` from outside, overcast | 7.9 | 6.8 | 6.8 |
| `house-cottage`, first room, overcast | 14.9 | 13.6 | 8.9 |
| `zuraldi-inn-tavern` from outside, overcast | | 7.8 | 7.5 |
| `zuraldi-inn-tavern`, first room, overcast | 13.9 | 18.5 | 11.1 |
| `zuraldi-inn-tavern`, first room, noon | | 17.0 | 12.6 |

An open house sends about twice as many triangles for it. That is cheap on this desktop and has not been measured on a phone.

**To go back:** the finish *As designed* is the picture from before the looks, and *Plain colours* is the old GLB.

**With package 03** every wall was dealt its stones anew, once: a saved house keeps its shape, openings, materials and paint, not the place of each
stone. Paint kept under the old numbers of openings is carried over when a project or link is opened.

**Frostgard is built of logs.** Its boards were as dark as its beams because they wore the beams' colour, and the grain lay across every board
of every people. What came of it holds for all of them unless Frostgard is named:

| Was | Now |
|---|---|
| Boards painted like the frames; the colour meant for them was on the wall behind | Boards are a surface of their own (`boards` in `ShapeGeometryRegistry.js`); older projects keep their paint |
| Wavy grain across the board | Fine grain along it, with cracks and a few knots (`generateGrain`) |
| Boarded houses had plaster gables | Boards climb the gable |
| Only boards on end | `boarding: lying`, `logs` that cross at the corners, or `stakes` for a fence (`ShapeBoarding.js`) |
| Stone or painted roofs | `roof.cover: boards`, and `roof.heads: crossed` for carved gable boards (`ShapeRoofHeads.js`); Frostgard uses both |
| Snow in the colour of the roof | Real snow that wind has swept into patches; a land's `snow` in `config/lab.yaml` comes with its houses, unless set by hand |

**Villages are lived in.** They take what the other Drusniel libraries make, through the row that each people has under `towns` in `config/lab.yaml`:

| From | What | Where |
|---|---|---|
| NPCs | Townsfolk of that land who walk the streets and stand talking, and a few animals; people and animals are one draw a look | `town/Folk.ts` |
| Valleys | Trees and low plants round the village, with snow on them when it snows | `town/Greenery.ts` |
| Stones | Rocks at its edge, with moss, wet and snow from the texture library's layers | `town/Rocks.ts` |
| Textures | Earth and paving, baked on the graphics card | `town/Surfaces.ts` |
| Here | Snowfall, poles on Frostgard's roofs (`roof.poles: laid`), flames on torches and braziers and their light after dark | `Snowfall.ts`, `ShapeRoofPoles.js`, `FireGlow.ts` |
| Here | Smoke over three of four chimneys and over braziers, in one draw, from the chimneys' mouths that every mesh now names (`chimneys`) | `Smoke.ts` |
| Here | Icicles under every roof when it snows, in the library too. They hang where a slope ends over a drop, which is read from the finished mesh (`eaves`), not from any design's plan | `eaves.ts`, `icicles.ts` |

**Villages stand on uneven ground.** `src/app/land.ts` gives a village one shape of land from its seed, and everything asks it for its height: houses, props,
people and their shade, trees, rocks, grass, fires and their light, smoke and whoever walks. The plaza is level, streets run on evenly, and every house
has a level plot as high as the street before its door, with a bank down or up to its neighbours, where snow lies thinner and earth shows. Beyond the
houses the land rises into hills. `hills` in `config/lab.yaml` says how uneven a people's land is, and the slider "Uneven ground" changes it; 0 is the
plain of before. A link from before has no such number and opens on the land of its people. A house alone and the wall editor stay on flat ground.
`node tools/measure-town.mjs walk` runs down a street and checks that everybody's feet are on the ground. Swapping only the ground in one Frostgard
scene, 12 times over at 1600×900, uneven, flat and no ground at all took the same time within the noise (15 to 46 ms a frame on a laptop whose speed
swings by itself); it is 139,000 triangles more, in the same draw calls. A phone has not been measured.

The libraries live in `town/` with their own `package.json`, load with the first village (267 kB compressed, beside 646 kB for the Lab) and never reach those who install the house library. Their
shader jobs go through `LabStage.alone`, because three.js can do only one at a time. `node tools/measure-town.mjs cost` compares a village with and
without them: at 1600×900 Frostgard took 36 to 37 ms a frame with 24 people and 32 to 38 ms empty, on a headless browser and 127 draw calls instead
of 87, so the difference is within the noise. Smoke, flames and ice are nine more draw calls there and 31,000 triangles, and cost 0 to 1.6 ms, also
within it. `visits` goes back and forth between two villages and looks for what is left behind.

Still open: smoke over a single house, Umbra'kor's cavern, and a look at each people's streets with its own references.

**Edits are kept apart from the design.** A project holds the walls that were pulled and the extensions as they were asked for, and `editHouse` works them into
the recipe each time, so an extension that gave way to a narrower house gets its size back. A village house carries them as `edits` in its recipe; a
free-form one gets ordinary volumes. While doing this, the hole that opened where a low roof passes under a neighbour's gable was closed in the shared
roof clipping: about a quarter of the free-form designs compared keep a few triangles there that were cut away before.

**Next change:** what is open in 02, 05 and 07, then 08. Of 06 a phone and five first-time users are left, which need people.

## 3. Establish an honest baseline · 01

- Extend `src/dev/director.ts`, `tools/lab-mcp/lab.mjs` and the existing picture sheets. Record commit, recipe hash, seed, camera, time, backend, device, viewport, actual drawing-buffer size, quality scale, cache state and missing texture warnings beside every capture. Add a normal UI capture because the current director hides panels.
- Use fixed 1600 × 900 images at identical exposure and framing. Capture the ten measured presets from a three-quarter view and from street height, the cathedral and tavern indoors, a curved wall with an opening, and 16- and 40-house villages. Add twilight, overcast rain and snow for `house-cottage` and `zuraldi-house-cottage`. Shoot both sides of each LOD transition, including a slow return.
- Time queue wait, building parts, welding, simplification, occlusion, room discovery, furnishing, room lighting, transfer, material creation, first submission and first complete frame separately. Count canceled work and cache hits. Fix `generateHouse.ts` byte reporting for the optional two room-light bytes per vertex using the same array accounting as `houseStore.ts`. Track float expansion in `houseGeometry.ts` separately from stored bytes.
- Keep `lab_measure` for repeated still and shadow-refresh frames. It returns batch averages. `LabStage.finished()` awaits the WebGPU queue only when available. Instrument a real moving camera for frame percentiles. On WebGL2 report GPU duration as unavailable unless a supported timer provides valid samples.
- Record cold navigation with a clean profile separately from a second load with IndexedDB and a repeat in memory. Keep the viewport, backend and dynamic scale fixed in comparisons. Run adaptive mode as a separate user experience test.

## 4. Recover geometry and shading budget · 02

### Ground first

`src/engine/Grass.ts` uses one mesh with frustum culling disabled. A full allocation is 26,000 tufts × 7 blades × 3 triangles = **546,000 triangles**. At the default 0.7 amount and no snow, a filled allocation submits 382,200. Turning off blades is a useful diagnostic. It should never be the visual solution.

1. Keep seeded positions, path exclusions and foundation clusters. Index tufts once in 6 m squares, retaining a conservative bound for blade lean, height and future wind. Reuse typed arrays. Cull cells against the camera and compact survivors into three instance buffers. Avoid making a draw call per cell.
2. Within 8 m keep the current tuft. From 8–20 m use three bent blades with two triangles each. Beyond 20 m blend into the existing ground color and a low-frequency patch mask. Use a stable hash of the tuft and a 2 m overlap for thinning. Maintain average green coverage and snow response in all bands. Use projected coverage for overhead views.
3. When inside, keep cells visible through windows and doors. If portal data is uncertain fall back to the frustum. Test a rapid doorway turn for grass popping. Rebuild cell membership only when planting changes, and update the submitted list when the camera or amount changes.
4. Target at least 60% fewer grass triangles from the cottage camera, at most three grass draws in the main pass, and no bare ring at the foundation. Compare actual GPU time and CPU compaction cost. If CPU cost grows, cache cell lists until a band or visibility boundary changes.

### Replace the expensive far cases selectively

The existing `src/library/lighterHouse.ts` removes small loose pieces and boxes eligible parts. It preserves stone on some structures, and can revert to middle thresholds to avoid losing the outline. That is a useful fallback. Build distant geometry from the structure wherever its outline is known.

- For the tower, make a tapered ring shell from the generator's section radii. Keep the top rim, main openings and crenellated skyline. Replace individual blocks with a course texture and baked value variation. For radius r and allowed object-space error e use `ceil(π / acos(clamp(1 − e/r, −1, 1)))` sides, clamped to 8–64 for valid positive radii. Match adjacent rings. Test the chosen count against the silhouette criterion.
- For compositions, consume resolved outlines, floor breaks, roof surfaces and junctions. Merge coplanar areas by material, trim hidden faces, retain gables, chimneys, broad windows, arches and major timber bands. Represent smaller braces, tile seams and masonry relief in a cached facade map. Preserve dark apertures by day and a separate emissive mask by night. Never bake changing light or snow into albedo.
- For the archetype path, use the same proxy description from its storeys, roof and openings. Keep the current simpler mesh when that is already cheaper. Cache the accepted proxy by generator version and normalized geometry/style inputs. Preserve authored silhouette features and collision separately. Record the fallback reason when the cheaper mesh fails.
- For the Lab's auto selection, calculate projected height in CSS pixels as `h × viewportHeight / (2 × depth × tan(verticalFov/2))` using camera-space depth. Force near when the eye meets the bounds. Start near above 260 px, middle at 95–260 px and far below 95 px with an 8% return band. Use the same rule for crowd and individual auto views. Keep explicit level selection and the public distance-based API compatible. Compare the union of projected bounds for tall or wide buildings.
- `src/library/three/houseCrowd.ts` already culls individual color copies. Shadow membership includes all standing copies. Filter casters against the light volume and the visible receiver area extruded toward the sun. Keep off-camera casters that shade the view. Preserve existing contact under an opened copy. Reuse index buffers in place of frame-local lists and joined strings only if profiling justifies it.

**Pass criteria.** Aim for ≤3,000 far triangles on the tower, ≤8,000 for small cottages, ≤15,000 for each measured inn and ≤25,000 on the cathedral. At the far switch, compare binary masks at eight bearings and two elevations. Require intersection over union ≥0.97, major roofline drift ≤2 px and no lost gate passage. Check day and dusk windows separately. Retain the existing fallback and report exceptions if any visual check fails. Measure cold overhead, texture memory and shadow-refresh cost so a smaller mesh cannot hide a slower scene.

## 5. Make the house respond during editing · 03–04

**Current handoff.** `App.follow` debounces most edits by 60 ms. `HouseScene.show` requests a new mesh and replaces the object. `HouseBuilder` drops queued canceled work but running jobs finish. The wall tool already illustrates a more direct editing model. Use it as the interaction reference.

### A stable edit transaction

1. On pointer down, capture the committed project, selection ID, camera and hit plane. Keep temporary deltas outside the persisted project. Pause orbit only for a captured handle. Show the dimension and a ghost of the original edge.
2. For a drag, project the pointer ray onto the edit plane and take its dot product with the allowed axis. Clamp to recipe limits, offer 0.1 m snapping and expose a numeric value. Render a cheap envelope and its roof on the next animation frame. Keep the last complete mesh until the candidate is valid. Disable export of the preview.
3. Derive stable keys from parent ID, role, storey and persistent bay ID. Use independent random streams for mass, openings, trim, weather, furnishings and planting. Preserve existing generated IDs. A changed window must not reshuffle an unrelated room. Never identify an opening solely by a triangle index.
4. Resolve in order of footprint and support, storeys and entrances, roof joins, facade bays, details, walk geometry and materials. Recompute the changed host and intersecting neighbors using the existing spatial index. Expand to a full authoritative build when local validity is uncertain. Start with cheap preview plus full commit. Add incremental final meshes only after trace data supports the extra complexity.
5. On release submit one final request with a monotonically increasing revision. Coalesce identical in-flight requests by the existing cache key, give each subscriber independent cancellation and discard stale completions before upload. For CPU-bound jobs, cancellation messages need real yield points or a supported shared signal. Avoid terminating a worker on every pointer event.
6. Replace visual mesh, picking, footprint, contacts and collision together after validation. Commit one undo entry using `ProjectStore`. Escape, lost pointer capture, failed validation or a superseded request restores the last valid state. A failed operation names the conflict and offers the nearest valid edit.

### First set of building rules

| Gesture | Derived result | Do not disturb |
|---|---|---|
| Stretch a wall or wing | Extend the selected footprint in its local frame. Continue the foundation and distribute complete bays. | Pinned door, distant wing and manually painted faces |
| Pull a ridge | Re-evaluate the roof surface, valleys, ridge caps, flashing and dormer seats. | Wall footprint, downstairs furniture and doorway widths |
| Add a lean-to | Use a shared edge interval, trim hidden surfaces, attach its lower roof to the host, add a post where unsupported. | Existing public entrance and upper window clearances |
| Place two neighboring windows | Group compatible apertures into a shared surround with a center mullion and continuous sill. | Distinct glass openings, manual locks and interior light samples |
| Lift a short extension | Derive posts, plinth or a clear arch from span and traversal clearance. | Existing paths, stairs and vertical clearance |
| Remove an attachment | Remove only outputs owned by that relationship. Restore the underlying surface. | Independent trim, paint and other attachments |

Implement first for `curved-volume` shapes via `ShapeChemistry.js`, `ShapeRoofJunctions.js`, `ShapeFeatureContacts.js` and the existing topology remapping. For archetypes, route supported edits through `HouseRecipe.ts`, `GeneratedHouseGrammar.js`, `HouseStoreys.js` and the corresponding roof and facade planners. Expose capability flags per selection. Unavailable edits explain why. Do not convert an authored house to a generated one behind the user's back.

**Bay rule.** Subtract corner reserves, supports and locked opening intervals from each wall span. For each free interval of length L, determine the fit using `floor((L + gap) / (minWidth + gap))`. Test the current count first, then counts closest to the style's ideal spacing within that limit. Keep the current count while it fits and the spacing error is under 12%. Distribute residual length symmetrically and prefer alignment across floors. Reject layouts that violate `config/opening-rules.yaml`. When splitting a painted face, children inherit the override. When merging differently painted faces, keep their region boundary or ask the user to choose.

**Pass criteria.** Replay 100 drag samples, cancel, commit, undo, redo, save, reload, enter and exit. Confirm one history entry per accepted gesture, identical untouched-region hashes, no orphaned paint, no missing roof patches or double walls and no blocked routes. Initial preview p95 should be ≤50 ms on desktop and ≤100 ms on a phone. Measure input to visible change, independently of final mesh completion.

## 6. Art direction, textures and export · 05

### Two looks from the same building

Keep the current appearance available for old links. Introduce two opt-in treatments for new work. Changing a look should preserve dimensions, inhabitants, collision, authored materials and the seed. Keep style controls independent of rendering quality.

| Design choice | Storybook miniature | Drusniel street view |
|---|---|---|
| First read | One strong roof shape, pale wall mass, small warm focal accent | Region, occupation and construction method apparent from the street |
| Roof | Broad clay or slate patches, gently lifted edges, readable ridge caps | Visible overlap, repaired runs, wet valleys, flashing at chimneys |
| Walls | Warm lime, quieter mortar, grouped stone values, rounded lit corners | Distinct quarry tones, exposed infill, contact grime and restrained chips |
| Timber | Softer brown frame with a few strong braces | Grain along members, end grain, sockets, pegs and worn thresholds |
| Windows | Deep colored recess, warm reflected sky, selective amber light | Glass, reveals, shutters, curtains and darker rooms behind |
| Setting | Soft sky gradient, clustered flowers, curved paths, restrained haze | Trodden approaches, drainage, yards and traces of work |

Start with a fixed comparison of the seed-7 cottage. Keep the two dormers and outside stairs. Reduce contrast within heavy stone courses, group roof colors around two or three repair patches, lighten the deepest timber shadows and give the stair landing a worn approach. Leave one broad plaster area quiet. At thumbnail size, the roof, entry and chimney should read before any stone joints. At eye height, the landing, lintel and shutter hardware should reward a closer look.

### Implement the look in layers

1. **Palette and scale.** Add validated profiles to `config/` through `scripts/generate-config.mjs`. Extend existing `houseGrade.js` and material presets. Store sRGB swatches, convert once, and grade in linear light. For the miniature trial move each material's local albedo toward its family mean with `mean + 0.65 × (albedo − mean)`. Start normal amplitude at 0.6 of current and reduce high-frequency weather to 0.5. Keep family separation and contact shadows. Compare at locked exposure before tweaking the light.
2. **Silhouette.** Reuse the existing hewn beams, sag, sweep, bevels and roof junction builders. Share deformation across adjoining pieces. For a single span use `offset(t) = −4 × sag × t × (1 − t)`, with t in [0,1] and trial sag capped at the smaller of 1% of span or 8 cm. Pin joins, seats, corners and dormer cuts. Apply once to a shared roof profile, never twice to already curved geometry. Preserve straight drain paths at valleys. Add physical bevels only where the edge is visible.
3. **Texture coordinates.** Audit `WorkshopProjectedUv.js`, `ShapeUv.js`, the timber frame and roof builders with a 1 m checker. Use along-beam length for U, cross-section for V, reveal end grain only on cut ends. Follow roof slope and course direction. Anchor mortar and plaster to continuous local facade distance around corners. Store physical repeat size per material. Vary phase per coherent surface, keeping all associated maps in register. Avoid random rotation on grain, masonry and tiles.
4. **Reduce repetition.** Use building-scale 2–5 m tint patches, construction-scale per-course or plank variation and close-range fine grain. Blend repair cohorts from a named seed stream. A replacement board or tile group changes roughness and color together. Stop adding microcontrast when its period projects below two pixels. Keep mipmaps. Test distance shimmer while moving.
5. **Wear with causes.** Existing weather already covers moss, cracks, wash and damp. Add sparse masks for eave shelter, drip origins, ground splash and traffic. Use roof edges, valley outlets, sill ends and thresholds to place them. An example damp mask is `saturate(0.55 × ground + 0.30 × runoff + 0.15 × cavity) × (1 − 0.7 × shelter)`. Reserve clean worn strips around doors. Suppress snow under cover. Keep `HOUSE_WEATHER` uniform updates independent of building. Reuse an existing signal or one packed mask, with a far fallback. Profile the current triplanar noise before adding more samples.
6. **Lighting.** Inspect the 0.25 m grid and 65,536-cell escape in `src/kernel/occlusion.js`. Log fallback frequency. Use a coarser retry for oversize structures if needed. Add short local occlusion at beam seats, under eaves, sills and furniture contacts using known support relationships. Avoid multiplying the same cavity darkening into both vertex and texture AO. Preserve the existing shafts, dust and adaptive exposure. Restrict additional glow to emissive areas. Keep depth of field optional for photos and disabled for editing and walking.
7. **Material delivery.** `ProceduralWorkshopPbrLoader.js` already caches scanned and synthetic sets. Include source base, map layout and material revision in resource identity if sources can change. Report missing maps once per asset and make fallback visible in the inspector. Use a byte-aware cache, release late decodes after eviction, measure decoded residency and share compatible textures. Evaluate compressed texture variants only after measuring memory and load cost. Keep procedural and WebP fallback.

### Get the same materials out of the Lab

- Keep the existing lightweight vertex-color GLB option. Add **Textured GLB** to `ExportDialog.ts`, `ProjectFiles.ts` and `src/library/three/exportHouse.ts`. Await the chosen maps and report a timeout or missing source before export. Avoid silently exporting a half-loaded material.
- Copy compatible base color, normal, roughness, metalness, occlusion and emissive maps. Preserve color spaces, normal scale, UV selection and transforms. Use a consistent glTF channel layout. Preserve source vertex tint. When AO is already baked into vertex colors, avoid baking the same contribution again. Keep the recipe in extras.
- Clearly list unsupported dynamic effects such as shafts, procedural weather and time of day. Offer a later static bake only if users need that parity. Do not promise shader equivalence. Respect `THIRD_PARTY_NOTICES.md` and retain asset provenance.
- Parse the GLB and assert image, texture and material references for a deliberately mapped roof, timber and stone. Reimport in an independent viewer at matching lighting. Inspect UV direction, scale, hue and roughness. Test offline fallback, canceled export, a painted region, all three levels and a wall.

## 7. A more playful editor · 06

The useful design reference from [Pounce Light's overview](https://store.steampowered.com/app/2198150/Tiny_Glade/) and [developer interview](https://80.lv/articles/exclusive-tiny-glade-developers-discuss-bevy-proceduralism-publishers-cozy-games) is that a small edit should produce a coherent consequence. Use the Lab's own art, rules and controls.

### The first minute

1. Open a cottage with three visible actions, **Shape**, **Paint** and **Walk**. Use the current desktop panels as an expandable advanced view. Show a short dismissible hint on the roof. Provide an obvious reset and a reliable way back to the full inspector.
2. Hover or tap a roof. Highlight the selected surface and show its owner, for example “West wing · Roof”. Drag the ridge or select a numerical control. Make local and whole-house scope explicit. Selection persists after regeneration.
3. Paint one wall with a live sphere or flat swatch preview at actual scale. Offer **This face**, **All plaster** and **Restore inherited**. Show whether a value is inherited or overridden. Keep the region picked while swapping swatches. Highlight a conflicting lock before a shuffle.
4. Draw an approach through a boundary. Preview the derived arch and the path at the same time. Show a short reason when a gate cannot fit. A tap can pin or suppress the suggestion.
5. Start Walk at the selected entrance, with a clear exit back to the previous camera. Show an alternative spawn if the selected structure has no reachable room. Preserve the edit history.

### Turn automatic reactions into editable results

The composition path has `ShapePathGateReaction.js`. The standalone Lab wall model in `src/app/walls.ts` has a wall list and no editable path list. Add optional authored path records with stable IDs to the project. Adapt both path representations to a shared crossing calculation, then emit the appropriate native opening. Do not run two independent gate generators on the same host.

- Reuse the existing crossing rule, including the angle test, width correction, height check and minimum end clearance. Project the crossing onto the actual wall curve. Tangencies, walls with insufficient headroom and collisions with manual openings produce a preview warning. Manual gates always win.
- Reconcile crossings by host, path and nearest prior arc position so inserting a crossing earlier does not move a suppression or a pinned gate. Removal deletes only unpinned derived gates. Update wall, gap, footpath, collision and grass exclusions together. Save authored path intent and explicit overrides.
- Add a roof-to-wall and path-to-door snapping preview with a quick bypass. A support, gate or shutter can be selected to explain its origin. Use a consistent pattern for pin, suppress and restore.

### UI details worth doing early

| Area | Action and acceptance |
|---|---|
| Library | Keep text search and shelves. Add favorites, recent, region, use, number of storeys and editable features. Derive tags offline from approved metadata. Show result count and clear filters. Keep scroll and focus after return. Render previews lazily and virtualize only if scrolling profiles warrant it. |
| Inspector | Combine surface finish, material and wear in the basic workflow. Keep the current advanced fields, settings search, double-tap reset, locks and shortcuts. Label dimensions in m and angles in degrees. Distinguish castle thickness factors from physical depth. |
| Compare | Add a camera and lighting lock to A/B plus a list of changed fields. Allow applying just shape or materials back to the active design. Provide two cached captures on constrained devices instead of two live renderers. |
| Touch | Keep the existing sheet and retain at least 44 CSS px targets for primary actions. Separate one-finger handle motion from orbit, allow two-finger camera gestures, cancel on lost capture. Prioritize active controls over a row of tiny tabs. Test landscape and safe insets. |
| Keyboard | All direct actions have focusable equivalents, arrow-key nudges, visible focus, Escape and a labeled reset. Announce selection, completed changes and failures without reading every slider sample. Respect reduced motion. |
| Recovery | Keep the previous valid scene during load. Distinguish building, loading materials and ready. Expose local save failure, quota exhaustion and a file fallback. Preserve old share links and test the current 24,000-character limit. Avoid a dead village Export button by offering project save and explaining model export scope. |

**Usability gate.** Test at 360 × 800, 390 × 844, 844 × 390, 1280 × 720 and 1920 × 1080. Record task completion, mis-selections, undo errors and elapsed time. Ask five first-time users to find a regional cottage, alter just one wing, paint one wall, make a reachable arch, compare results, walk inside and return. Target four of five completing each task without coaching. Automated tests cover equivalent actions, never substitute them for the observed user result.

## 8. Build inhabited places, inside and outside · 07

Prototype these systems on the three reference scenes before extending the approved patterns to the rest of the catalogue.

### Share one account of how a building was made

Extend `config/shapes/cities/*.yml` and `config/craftsmanship.yaml`. Keep numeric tuning there and validation in the configuration generator. Add a small typed, optional context that is resolved once from the preset and carried through normalization, serialization, workers, cache identity, exports and room generation. Include the region, building use, plot type, exposure, age, maintenance, wealth, named construction events and the seed. Avoid guessing the culture from a rendered color or from a translated label. Preserve v1 recipes on their existing defaults and test the versioned upgrade.

**Existing code to connect.** `src/kernel/craft/finish.js` defines `finishFor` and `patina`. The current source search found the definitions with no direct calls. Adapt those helpers before implementing a parallel system. `Weathering.js` already defines roof runoff lanes. `ShapeRoofTiles.js` already supports slipped, missing and uneven tiles. `ShapeWeathering.js` already adds damp and exposed plaster patches. Assign a single owner to each effect and ensure the shader and geometry passes never darken it twice.

1. **Building history.** Start with a dominant mass. Pick an optional extension from a clear host side and give it a construction date, pitch, footing seam and a related but distinct material batch. Use a repair record with an owner, local polygon, cause, material and age. Share it across color, roughness, normal detail and where appropriate geometry. Place clustered replacement tiles below a damaged ridge, patched plaster near a leaking sill and new timbers on the repaired side. Moving the camera or changing the time must never reseed a patch.
2. **Handmade form.** Use slow variation across a span, smaller variation by course, then a few isolated marks. Budget the largest visible deviation once per member. Trial values for a maintained building are 3–8 mm visible timber-edge rounding, 1–3 mm fine furniture bevels and 5–15 mm masonry face variation. Scale them with physical size and material. Keep the mating plane flush, endpoints anchored, jamb clearance intact, plank tops supportive and walk surfaces stable. Apply wear asymmetrically to the exposed edge. Avoid independent vertex jitter.
3. **Water and growth.** Project roof runoff to eaves, then to the first actual ledge or ground hit. Continue streaks at sill ends and down joints. Estimate persistent moisture from the existing regional finish, drainage, shade and proximity to soil. Generate a stable field in local metres before live rain. Sample corners and edges in addition to vertices on large faces. Reuse a low-resolution mask for broad walls where vertex interpolation would smear the result.
4. **Moss has a habitat.** Start with `growth = habitat × smoothstep(0.35, 0.75, moisture) × (0.25 + 0.75 × shade) × (1 − traffic) × (1 − heat)`, with inputs in [0,1]. Apply a broken edge using coherent noise at a broad and a small scale. Seed from cracks, capstones, north-facing shaded returns where appropriate, footings and runoff outlets. Keep fresh repairs cleaner. Transition from a dark damp edge to a fibrous center with a small normal and roughness change. Add sparse shallow tufts only on visible silhouettes near the camera. Use the same mask on distant meshes. Underwater algae, mineral stains, dry lichen and cavern fungus have separate habitat rules. Live rain changes sheen immediately, never the age of the growth.
5. **Maintenance and use.** Derive a traffic mask from entrances, routes, steps, handrails and working stations. Worn stone rounds and catches light, handled wood can darken and polish, painted edges reveal the layer underneath, iron oxidizes at joints, copper leaves streaks below fasteners. Mark soot above real heat sources with a restrained rising plume along the flue wall. A dry room should have no green film on an occupied table or bed. Provide debug views for moisture, traffic, heat, shelter, repair boundaries and final growth.

### Interior quality deserves its own material pass

`RoomBuilder.ts` currently collects the furniture in one room buffer. `houseRooms.js` uses a common grain and roughness calculation. An iron latch, wool blanket, glazed jug and board need distinct responses while keeping batching effective.

- Add a compact per-vertex surface class and a wear value for room meshes. Keep class constant per triangle. Use a normalized four-byte attribute if supported on both backends. Preserve through `CutPart.ts`, chamber light subdivision, mesh transfer, byte accounting, cache storage, geometry creation and the GLB bake. Duplicate vertices on class boundaries. Update the flame indexing if changing the current assumption that the last part is the room.
- Use one shared opaque material with a small profile lookup and an atlas for directional detail. Keep glass and special emission separate only where necessary. Start roughness trials at 0.75–0.9 for rough timber, 0.38–0.55 for rubbed wood, 0.8–0.95 for woven wool, 0.2–0.35 for glazed pottery and 0.32–0.55 for exposed iron. Use metalness only on bare metal, with rust and painted areas treated as nonmetal. Check under the same rotating light. These ranges are art settings.
- Replace a few dominant box silhouettes first. Build the near table with a softened profile, apron, through-tenons and end grain. Give the bench a shallow worn seat. Give a mug a hollow lip and attached handle. Use the joinery, fabric, member and hardware helpers in `src/kernel/craft` through a room adapter. Pin cloth to rails and support surfaces, settle it against the tabletop or bed and stop it passing through the side. Model a stitched hem only where it changes the outline.
- Extend `buildInterior.ts` from four furniture lists to room roles assigned by use, floor, entry, window, hearth and room connectivity. A cathedral gets a nave with a clear axis, pews, lectern, side candles and sanctuary. A bakery gets oven, flour bin, bench and cooling rack. A tavern gets service counter, casks, seating groups and private upstairs space where available. A smithy gets a forge, anvil and work clearances. Reconcile existing built-in benches and forges from `ShapeInterior.js` before adding more. Give small rooms one clear use.
- In `furnishRoom.ts` retain the existing door, stair and route clearances. Place the activity anchor first. Reject candidates outside the floor, across a door swing, over stairs or lacking headroom. Score the rest from 0 to 1 with 0.35 functional adjacency, 0.25 access, 0.20 suitable light, 0.15 wall fit and 0.05 variation. Use stable IDs to break ties. If nothing fits, drop optional objects before changing access.
- Make the room tell one small story. Generate groups of objects with a shared purpose, such as a half-laid meal, a boot repair or bread cooling. Keep empty work space and leave some shelves partly bare. Use support polygons and a local frame for every table, shelf, hook and wall bracket. Fit each object footprint inside its support with an edge margin. Compute resting height on the actual finished surface. Reject unsupported overhangs, floating handles and penetrations. Add a soft contact patch at the foot of a cup or under a stack using the parent surface, with no free-floating decal planes.
- **Lighting continuity.** Follow [G0–G3 and G6](House-Lighting-Plan.md) for visible windows, fire, shadows, room colour and transitions. Share one lighting state between the street and the room. Preserve the current bake as a fallback and test how much light crosses a sealed wall. Review the cider house, Frostgard inn and Grukmar decks from both sides of the entrance.

### Streets and atmosphere

- `ShapeCitySurroundings.js` already supports path, yard, well and woodshed. Extend it with a short list of functional clusters per occupation. Join the actual door or bottom stair to the street, then use that same curve for paving, grass exclusion, worn ground and pedestrian access. The current single-house path starts around the bounds center. Offset doors and side entries need their own start. Keep a clear strip for carts and avoid placing a random barrel in the route.
- Start with a lane bend, a market edge and a sheltered work yard. Use framing by a low wall or tree in the foreground, a readable entrance in the middle and a quiet landmark beyond. Vary setbacks, retaining walls and planted banks with the terrain. Add planting in groups at downspouts, corners and fence ends with bare trampled centers. Preserve clear visibility at doorways.
- Match sky, ground, fog and horizon to the region. Frostgard needs a distant mountain shelf, Grukmar marsh needs wet banks and reeds, Umbra’kor needs cavern walls and tiered depth. Replace the same meadow backdrop across climates in the scene presets. Keep a neutral inspection stage for judging models. Add slight chimney smoke, fabric movement or drifting leaves only in appropriate scenes, with stable local timing, reduced motion and a still-frame mode.
- `VillageScene.ts` currently selects up to seven ordinary house designs before the centerpiece and props. Keep shared base geometry, assign per-copy finish, shutter tint, light state and small accessory choices from stable placement IDs. Reorder any instance attributes with matrices during culling. Transfer those choices to the open model. Build structural variants as separate reusable designs, never a unique full material set per dwelling. Penalize consecutive copies of the same silhouette where another fits.

## 9. Performance, release and quality controls · 08

### Lighting budget

Use the [lighting plan](House-Lighting-Plan.md) to measure the active house and the 16- and 40-house Lab routes at fixed scale. Report the cost of each pass. Keep screen-space reflections, probe grids and voxel lighting opt-in until each beats the cheaper path in the same view. Keep the direct renderer available for rollback.

### Preserve quality while moving

- Replace the all-design wait in `VillageScene.show` with a deterministic placement plan using validated footprint metadata. Build the center and visible street first. Show conservative shells until detailed models arrive. Keep stable footprints across swaps. Generate middle and far together when still using the shared plain build. Defer near detail for distant designs. Ensure the hero house and current walking destination take priority.
- `OpenHouses.ts` currently opens within 14 m, closes beyond 30 m and limits simultaneous openings to three. Rank nearby entrances by distance, approach velocity, view and estimated build latency. Begin prefetch when travel time falls below measured p95 build plus upload time and a safety margin. Keep the current room pinned until exit. Recheck proximity after asynchronous work. Avoid opening a nearby prop with no rooms when metadata is conclusive.
- When fully indoors, cull confidently hidden exterior objects using the current room and visible opening frusta, retaining any caster contributing to visible light. Keep a conservative fallback near thresholds. Capture doors from inside and outside before enabling. Never hide a bad transition with blur.
- Measure one main-thread material creation and upload budget per frame. Start at 2 ms and adjust from traces. Keep the existing memory and disk caches, audit retained textures and disposal over 50 changes, and account for old and incoming scenes during swaps. Adjust the 96 MB in-memory mesh limit and 160 MB default persistent limit by measured device pressure. Avoid storing large transient previews.
- Revisit `FrameGovernor.ts` after measuring. The current smooth threshold is 15 ms, below a regular 60 Hz frame interval of about 16.7 ms. Test sustained 60 Hz recovery, 30 Hz devices and 120 Hz panels. Preserve the final sharp static frame. Prefer reducing distant vegetation, invisible casters and secondary effects before lowering the resolution of visible hero materials.

### Proposed release gates

| Gate | Acceptance evidence |
|---|---|
| Art direction | For all ten regional kits, capture street, rear, entrance, room and close prop views with matched neutral light and one authored mood. Review the three lead scenes first. Score silhouette, material response, age and care, regional identity, interior purpose, grounding and light continuity from 1–5. No category below 4. A visible leak, clipped object, floating prop, through-wall light or broken entrance fails regardless of score. |
| Variety | Review three seeds and two maintenance states for each reference inn. At least two recognizable structural or plot differences between neighboring regional variants. Identify region from grayscale silhouette and room use from a crop without a label. Recheck any confused pair before adding more props. |
| Editing | Record the p95 input-to-preview targets in section 5. On the same machine aim for ≥30% lower median uncached all-level build time on the three most costly sample designs, with no regressions over 10% for either cottage. Compare 30 repeated runs per case and report outliers. |
| Rendering | On a native RTX 4080 at 1920 × 1080 fixed scale target p95 ≤16.7 ms for a moving 40-house street and room walk. On a named physical phone target p95 ≤33.3 ms for a 16-house route at a recorded resolution. Record p99, worst frame, shadow cost, visible counts, pipeline count and memory. Report an unmet goal honestly and retain the prior profile. |
| Reliability | Deterministic output after save, link, reload, undo and worker rebuild. No unexpected loss of painted regions, blocked previously reachable rooms, invalid triangles, stale swaps or persistent memory growth. Test v1 fixtures, missing textures, interrupted builds and exhausted storage. |
| Distribution | Run `npm run verify`, `npm run test:every` and `npm run pack:check` for the integrated release. Add focused tests in `tests/kernel`, `tests/library` and `tests/lab` during development. Test the packaged library with and without a texture base. Check exported assets in another viewer. |

### What to deliver at every milestone

- A short change list, the exact commit, settings, comparable before/after sheets, a motion capture of the stressful transition and a table of measured costs. Keep missing evidence explicitly pending.
- A per-feature rollback switch during evaluation. Preserve old recipes with explicit defaults. Invalidate affected mesh caches using the generated version. Edit YAML and source modules, never the generated files by hand.
- Mark a feature complete only when it is visible in the Lab, reachable through the appropriate library API, survives reload and is covered by the relevant checks. Avoid expanding the preset count, introducing a second renderer or enabling expensive full-scene effects until the three lead scenes pass.

**Review scope.** This is a plan based on source, repository imagery, the built library, the sample sweep, local WebGL2 renders, touch emulation and one GLB inspection. The proposed scenes, changes and targets remain to be implemented and validated. Native WebGPU, physical phone performance, full catalogue reachability and user testing were outside the measurements performed here.
