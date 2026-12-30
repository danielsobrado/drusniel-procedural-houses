# To do

What was left open on 2026-12-28, after the places of goblins, orcs and dragons. The larger plan is the
[roadmap](docs/Drusniel-House-Lab-Roadmap.md); packages 06 to 08 there are not finished.

## Broken

- [ ] **Raising ground with a finger on a phone-sized window.** `node tools/check-terraces.mjs 390x844` fails at "a finger raises the ground": the Lab
      answers "The house needs level ground: draw round all of it, or beside it." Find out whether the stroke of the check or the rule is wrong. At 1280×720 it passed
      when the terraces were made.

## Not checked since the last change

- [ ] `check-paths`, `check-parts`, `check-sounds`, `check-stones` and `check-editor` (in `tools/`) had not finished when this was written.
- [ ] At phone size: `check-openings`, `check-surfaces`, `check-paths`, `check-parts`, `check-editor`, `check-sounds`, `check-stones`.
- [ ] `node tools/measure-drag.mjs` and `npm run pack:check`.
- [ ] `npm run test:every`, which walks every room of all 509 designs. The 24 new ones were walked by themselves, and every room was reached.
- [ ] Sounds were never heard by whoever built them, only counted. Listen to houses going up.
- [ ] A real phone, and five people who see the Lab for the first time.

## Places

- [ ] The war fort and the bog village take 27 to 29 s to build with their rooms, measured on a busy computer; without rooms 3 to 6 s. Find what costs so much and furnish only
      the building one walks up to.
- [ ] The high hut with the winding stair has no room inside. The mud hut has one.
- [ ] Huts on piles cannot be pulled wider, because their decks would not follow.
- [ ] [G1 in the lighting plan](docs/House-Lighting-Plan.md) covers this bug. A pool of light lies on the ground or water under a deck, never on the deck itself, and shines through slabs of burnt ground.
- [ ] Waterwheels do not turn, and animals stand still.
- [ ] The land round a place is the plain of the Lab: the bog ends at its bank, and the stream of the fort at a heap of stones. Let a place bring its own land.
- [ ] The dragon's den has its ledge, its bend and daylight on the hoard, but at night lava lights the ground beside it only, never the rock round it (see G1 above).
- [ ] There are no tools in the Lab to set out boats, lanterns or palisades by hand; fittings can only be written in a recipe.

## Looks

- [ ] Follow the [house lighting plan](docs/House-Lighting-Plan.md) for room bounce, window continuity and performance checks on both rendering backends.
- [ ] Walls of ice look like pale stone from afar.
- [ ] Every region has the same four plans for its ruins, and no rubble round them.
- [ ] Villages keep their paving in the desert and on ice.

## Later

- [ ] Take the library into the world builder.
