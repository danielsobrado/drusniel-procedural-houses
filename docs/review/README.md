# Pictures for review

What the Lab looks like and how it is used, version by version, for whoever writes the next plan. Read this page first, then open the
pictures. The plan they belong to is the [roadmap](../Drusniel-House-Lab-Roadmap.md); its table of packages says what is done, how it was
verified and what is open. **That plan is not finished yet**: 06 is partly done, 07 has one of three scenes and 08 has not begun.

`node tools/review-pictures.mjs docs/review/<date>` takes the `look`, `walls` and `village` pictures again from the same places, so two
versions can be laid side by side. The `.json` beside each one gives the recipe, seed, camera, light, commit, triangles and draw calls.
The `use` and `phone` pictures are taken on the way by `tools/check-paths.mjs` and `tools/check-surfaces.mjs`, which work the Lab with a real pointer.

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
