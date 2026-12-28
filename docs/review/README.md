# Pictures for review

What the Lab looks like and how it is used, version by version, for whoever writes the next plan. Read this page first, then open the
pictures. The plan they belong to is the [roadmap](../Drusniel-House-Lab-Roadmap.md); its table of packages says what is done, how it was
verified and what is open. **That plan is not finished yet**: 06 waits for a phone and for people who try it, 07 has one of three scenes and 08 has not begun.

`node tools/review-pictures.mjs docs/review/<date>` takes the `look`, `walls` and `village` pictures again from the same places, so two
versions can be laid side by side. The `.json` beside each one gives the recipe, seed, camera, light, commit, triangles and draw calls.
The `use` and `phone` pictures are taken on the way by `tools/check-editor.mjs`, `tools/check-towers.mjs`, `tools/check-paths.mjs` and `tools/check-surfaces.mjs`, which work the Lab with a real pointer.

## 2026-12-28, second version · places of goblins, orcs and dragons

New: designs can hold what stands about, not only buildings, so a whole place is one design. Houses go up piece by piece, paths open houses and climb raised ground, windows slide along
their walls, and a region's colours open in a ring beside a wall. Headless Chrome on one desktop computer: **no phone was used**.

| Picture | What it shows |
|---|---|
| [bog village](2026-12-28-places/bog-day.jpg), [at night](2026-12-28-places/bog-night.jpg) | Nine huts on piles, boardwalks, rope bridges, a wheelhouse and pens. Green lanterns, windows and stovepipes |
| [war fort](2026-12-28-places/fort-day.jpg), [from its yard](2026-12-28-places/fort-yard.jpg), [at night](2026-12-28-places/fort-night.jpg) | Palisade with a walk, tusk gate, turf halls, lookouts, forge and boar pen |
| [dragon's den](2026-12-28-places/lair-day.jpg), [at night](2026-12-28-places/lair-night.jpg) | A den one can walk into, hoard, clutch, lava and what is left of a watch tower |
| [small places](../images/places.jpg) | With the three above: a landing in Zuraldi, a terrace in Elenoria, a camp on the ice in Frostgard |

Weak points to be seen in them:

- The land round a place is the plain of the Lab: the bog ends at its bank. The den was pictured in a hot desert; on its own it stands in a meadow.
- A pool of light lies on the ground or the water under a deck, never on the deck itself.
- The village and the fort take 3 to 6 s to build when they are first shown, and about 300,000 triangles each.
- Huts on piles cannot be pulled wider, because their decks would not follow.
- Animals stand still, and the waterwheels do not turn.

## 2026-12-28 · stones that move

New: the stones of a drawn wall go to their places one by one, and are heard as they knock. [A wall going up](2026-12-28-stones/walls-stones-land.jpg) shows it
after 0.10, 0.18, 0.26, 0.34, 0.45 and 0.70 s. `node tools/check-stones.mjs` draws and raises a wall and counts the clicks: about 25 a second while it is raised.
The timing was measured in videos of Tiny Glade. Houses still change at once; only drawn walls move stone by stone.

## 2026-12-27, third version · ten regions in any land

New: every region builds in its own way, with ruins and outposts, and a house or a village can stand in any of Azgaar's 13 biomes, at any height, humidity and
way to the sea. There is music for each region. All from headless Chrome on one desktop computer: **no phone was used**, so the frame rate in the corner says nothing.

| Picture | What it shows |
|---|---|
| [ten regions](../images/regions.jpg), [ruins and posts](2026-12-27-regions/ruins-and-posts.jpg) | The same kinds of building side by side, one row to a region |
| [lands](../images/lands.jpg) | A German town house and a northern cottage, each in five lands |
| [Wyrmreach](2026-12-27-regions/village-wyrmreach.jpg), [Contia](2026-12-27-regions/village-contia.jpg) | Two streets at eye height |
| [Frostgard on a glacier](2026-12-27-regions/village-frostgard-glacier.jpg), [Contia in the desert](2026-12-27-regions/village-contia-desert.jpg), [Zuraldi in a wetland](2026-12-27-regions/village-zuraldi-wetland.jpg) | A people far from home |
| [goblin post](2026-12-27-regions/look-goblin-post.jpg) | Stakes, a lookout and a hut |
| [choosing a land](2026-12-27-regions/use-land-glacier.jpg), [with a village](2026-12-27-regions/use-land-village.jpg), [phone](2026-12-27-regions/phone-land-desert.jpg) | Scene, then Land and climate |

`node tools/measure-villages.mjs`, one run on that computer without people in the streets: a village shown for the first time took 8 to 10 s, one that was shown before 1.1 to 1.3 s
(5 to 5.6 s without the shelf of designs). Sharing textures saved 56 MB in a village of Umbra'kor.

Weak points to be seen in them:

- From far away walls of ice look like pale stone: the plain levels of a house have no gloss.
- Roofs of obsidian sparkle in single dots at a low sun.
- Ruins are bare: no rubble lies at their feet, and they are the same four plans in every region.
- Elenoria's ruins are of stone, though its people grow their houses.
- A paved village keeps its paving in the desert and on the ice.

## 2026-12-27, second version · the editor as an old rulebook

How houses, walls and villages look has not changed since the version below, so its `look`, `walls` and `village` pictures still hold. What
is new is the interface: the scene fills the window, the tools are brass-framed tiles on a wooden board, panels are parchment. Its models are
the tool rows and white arrows of building games such as Tiny Glade, and the headings and gilt rules of printed role-playing books.
All pictures are from headless Chrome on one desktop computer; the `phone` ones are phone-sized windows of it: **no phone was used**.

| Picture | What it shows |
|---|---|
| [first visit](2026-12-27-editor/use-first-visit.jpg), [phone](2026-12-27-editor/phone-first-visit.jpg) | A newcomer's first screen |
| [panels](2026-12-27-editor/use-panels.jpg), [phone](2026-12-27-editor/phone-panel.jpg) | Library and settings beside the house |
| [library](2026-12-27-editor/use-library.jpg), [phone](2026-12-27-editor/phone-library.jpg) | Filtered by use and storeys, with the number found |
| [locks](2026-12-27-editor/use-lock.jpg) | What a lock keeps shows before anything is varied |
| [arrows](2026-12-27-editor/use-shape.jpg), [phone](2026-12-27-editor/phone-shape.jpg) | What is held is framed, and pulled by its arrows |
| [joined](2026-12-27-editor/use-joined.jpg) | A roof is taken to where it meets the house, with a line there |
| [rings](2026-12-27-editor/use-tower-rings.jpg), [wider](2026-12-27-editor/use-tower-wider.jpg), [phone](2026-12-27-editor/phone-tower.jpg) | A tower is taken by its rings: at the foot, the eaves and the roof |
| [moved](2026-12-27-editor/use-tower-moved.jpg), [castle](2026-12-27-editor/use-castle-moved.jpg) | A tower goes over the ground by its cross, and castle walls follow theirs |
| [tried on](2026-12-27-editor/use-tried-on.jpg) | The house wears a material before anybody decides |
| [compare](2026-12-27-editor/use-compare.jpg), [phone](2026-12-27-editor/phone-compare.jpg) | In what two versions differ, and what one can take from the other |
| [village export](2026-12-27-editor/use-village-export.jpg), [no room left](2026-12-27-editor/use-storage-full.jpg) | What is said when something cannot be done |

Weak points to be seen in them:

- The rings and the cross of a tower are drawn over whatever stands before it, so far ones can look near.
- While a house is pulled it is a plain clay model, with no trace of its materials.
- The dashed frame of a whole house is a box round everything, stair and chimney included.
- Where Palatino is missing, as on most Android phones, titles fall back to the serif of the system.
- On a phone the hint of the first visit covers the name of the design when a panel is open.
- On a phone held sideways the open list of differences covers the house (844×390).
- The tiles have line icons. Small painted pictures would say more at a glance.

## 2026-12-27 · paths that cut their own gates

All from headless Chrome with WebGPU on one desktop computer. The `phone` pictures are phone-sized windows of that computer with touch: **no phone was used**.

### Look and feel

| Picture | What it shows |
|---|---|
| [look-cottage-morning](2026-12-27/look-cottage-morning.jpg), [look-cottage-close](2026-12-27/look-cottage-close.jpg) | The first design a visitor sees, whole and near |
| [look-frostgard-sunset](2026-12-27/look-frostgard-sunset.jpg), [look-frostgard-room](2026-12-27/look-frostgard-room.jpg) | Scene B, not composed yet: the alehouse in snow, and its room at noon |
| [look-zuraldi-wet](2026-12-27/look-zuraldi-wet.jpg), [look-zuraldi-room](2026-12-27/look-zuraldi-room.jpg) | Scene A: the cider house in the wet, and its room with morning light |
| [look-grukmar-morning](2026-12-27/look-grukmar-morning.jpg), [look-grukmar-room](2026-12-27/look-grukmar-room.jpg) | Scene C, not composed yet: the goblin inn, and its room |
| [village-frostgard-sunset](2026-12-27/village-frostgard-sunset.jpg), [village-frostgard-street](2026-12-27/village-frostgard-street.jpg) | Sixteen houses from above, and at night from the street |
| [village-zuraldi-street](2026-12-27/village-zuraldi-street.jpg) | A square in the morning, at eye height |
| [walls-ways-whole](2026-12-27/walls-ways-whole.jpg), [walls-ways](2026-12-27/walls-ways.jpg), [walls-low-gap](2026-12-27/walls-low-gap.jpg) | Paths through walls: an arch where the wall is high enough, a gap to the sky where it is low |
| [walls-courtyard](2026-12-27/walls-courtyard.jpg) | A castle court from the examples |

### Use

| Picture | What it shows |
|---|---|
| [use-first-visit](2026-12-27/use-first-visit.jpg), [phone](2026-12-27/phone-first-visit.jpg) | A newcomer's first screen: three actions and one hint |
| [use-roof-chosen](2026-12-27/use-roof-chosen.jpg), [use-roof-painted](2026-12-27/use-roof-painted.jpg), [phone](2026-12-27/phone-roof-painted.jpg) | A roof is chosen by tap, then painted by itself or with all roofs |
| [use-shape-grips](2026-12-27/use-shape-grips.jpg), [use-wing](2026-12-27/use-wing.jpg) | Grips with their measures, and a wing added to the back |
| [use-panels](2026-12-27/use-panels.jpg) | The library and the settings opened |
| [use-path-drawing](2026-12-27/use-path-drawing.jpg) | The gate stands while the path is still being drawn |
| [use-path-gate-picked](2026-12-27/use-path-gate-picked.jpg), [phone](2026-12-27/phone-path-gate-picked.jpg) | A gate says which path cut it, and can be kept or walled up |
| [use-path-walled-up](2026-12-27/use-path-walled-up.jpg) | Walled up, and the way back |
| [use-path-refused](2026-12-27/use-path-refused.jpg), [phone, wide](2026-12-27/phone-wide-path-refused.jpg) | No gate fits, and why |
| [use-path-edit](2026-12-27/use-path-edit.jpg) | A laid path is moved by its points |

### Weak points to be seen in them

- A single house stands on an empty plain. Nothing leads the eye from the lane to the door, and the snow field is flat.
- The Frostgard room is very dark at noon, and its hearth is not in the picture. In the Zuraldi room a ladder stands across the view.
- The Grukmar inn has no water, boardwalk or marsh bank, which its scene asks for.
- Roofs repeat evenly from a distance; the plants in the cottage's window boxes are few and flat.
- On an uneven low wall a thin coping slab can tilt up beside a gap (`walls-low-gap`). It did so before paths, too.
- In the Zuraldi street people stand far apart on a wide, bare square.
- With both panels open, a 1280 pixel window leaves the house little room.
