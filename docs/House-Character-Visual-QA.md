# Drusniel architecture and lighting acceptance

Compare the candidate with `45d8f95`, which already has individual tiles, continuous beams, worn masonry, scene palettes and room bounce. Keep captures and traces outside the repository. Record the exact candidate SHA. Native hardware review is pending.

## Prepare two independent builds

Use a clean clone and separate worktrees. Use Node 24 and the same Chrome build, graphics driver and power plan throughout. In each worktree run the following.

```bash
git rev-parse HEAD
npm ci
npm run build:app
npm run check:config
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Use 4174 for the second build. On Windows confirm Chrome uses the RTX 4080 in chrome://gpu. Disable GPU emulation, keep hardware acceleration on and close other GPU workloads. Set the content viewport to 1920 × 1080 at DPR 1, browser zoom 100%. Record refresh rate, resolution scale and effective lighting tier. Compare equal settings. Repeat at 2560 × 1440 for fine shimmer.

Open **Look → Finish → Drusniel** and **Light → Lighting quality → Balanced**. Confirm WebGPU and the active tier in diagnostics. Use the same saved project for both revisions. Match seed, weather, palette, camera, detail and vegetation. Wait for workers, material uploads and room updates to finish before stills. Save front, three-quarter and back views at a full-building distance, an eye-level close-up and a high-angle roof view.

## Visual passes

1. **Roof outline.** Start with house-cottage, house-generated, timber-cottage, lumeshire-inn-tavern and frostgard-inn-tavern, seed 7. Repeat seeds 11 and 23. Orbit at sunset with the ridge against the sky. Look for distinct carved horns on village gables and a seated diamond or fork on eligible ridges. One crest at most per ridge. Short ridges, hidden ends and existing sculpted heads should stay clear. Check the silhouette without ivy or smoke.
2. **Connections.** Rotate a freeform gable and a shed by 37°, 90° and 137°. Repeat with the depth axis. View both ends from below and above. Check verge thickness, continuous fascia, hip intersections, corner mitres, dormers, adjoining higher walls and chimney flashing. Drag an extension through a roof and undo. Reject daylight through joints, doubled trims, detached crest tips and visible flickering.
3. **Tile coverage.** Inspect normal and highest detail on a large generated house with multiple wings. Compare a clean and weathered tiled roof and a boarded one. Check staggered half-tiles on both verges. Repairs should follow adjacent courses with slightly warmer faces. Turf should keep its own cover. When the remaining budget is too small, the whole slope should have continuous battens. Reject partly tiled rows and uncovered holes. Check the underside from indoors.
4. **Stone.** Match a normal-detail footing at 0.5, 2 and 8 metres. Include a door reveal, a corner, steps and a chimney. Move the sun to a grazing angle. Check cracks through mortar, bright seams, inverted faces, paper-thin joints and loss of chipped silhouettes. Compare highest detail as a reference. The reduced sampling applies only to normal-detail house stones with both lateral neighbours.
5. **Occupation.** Compare homes, bakeries and taverns with several eligible flower boxes. Check drying fruit tied to the rim, readable from both directions, with no stem floating outside the planter. Some boxes should keep flowers. Narrow or low boxes should skip strings. Move a window, change an unrelated door and undo. Unchanged openings should retain their planting. Compare region and use changes with the seed fixed.
6. **Light.** At midday, sunset and night compare Drusniel and As designed with the regional palette, then a fixed palette and a manually selected material. Check cool upward planes, warmer undersides and legible enamel. At dusk some closed rooms should remain dim. Inside, check limewash, joint shading and window frames with rain and snow toggled. Walk in and out slowly. Reject exterior tint passing through walls, rain inside rooms, flicker or a discontinuity in exposure. Repeat on WebGL 2 Performance and WebGPU High. Use the [lighting checklist](House-Lighting-Visual-QA.md) for transport and fallback checks.
7. **Distance and export.** Cross both LOD boundaries in each direction in a street with 4, 8 and 16 houses. Watch the skyline for distracting crest disappearance, colour jumps, glass shimmer and detached vegetation. Save, reload, regenerate and export GLB. Reopen the model in a separate viewer and check geometry and normals. Runtime lighting and shader effects are specific to the Lab.

## Performance and release decision

- Use a new browser profile per revision for cold startup. Alternate baseline and candidate for five launches. Measure navigation to first usable frame and time until the last queued house finishes. Record shader delays separately.
- Warm each scene with two passes. Record three 30-second Chrome Performance traces per build using the same route, 10 seconds orbiting, 10 approaching the entrance and 10 crossing the threshold and returning. Compare median and p95 frame time, worst stall, draw calls, triangles, active resolution, GPU memory if available and worker backlog. Keep the foreground tab active. A governor downgrade invalidates a like-for-like result.
- Compare normal detail at seed 7 using the library in both builds. Run `npm run build:lib`, then the following from each project root in Bash or WSL.

```bash
node --input-type=module <<'JS'
import {generateHouse} from './package-dist/index.js'
import {createHouseRecipe} from './package-dist/presets.js'
for (const id of ['house-cottage','house-generated','lumeshire-inn-tavern','frostgard-inn-tavern','timber-cottage']) {
  for (const level of ['near','middle','far']) {
    const mesh = generateHouse(createHouseRecipe(id,{seed:7}),{level})
    console.log(id, level, mesh.parts.length, mesh.stats.triangles, mesh.stats.bytes, mesh.stats.steps)
  }
}
JS
```

Proposed investigation thresholds are a repeatable 5% increase in p95 frame time, 10% increase in cold build time, 2% more near triangles per building, any extra material pass or a lower effective tier. For 60 Hz also flag p95 above 16.7 ms in either build. Geometry counts do not establish FPS. Fail on reproducible rendering errors, holes or unstable placement. For each issue attach both captures, the project, SHA, seed, camera, tier, driver and trace. Mark each case pass, fail or untested. Do not sign off a software adapter as native GPU evidence.

Tune `character` and `courses` in `config/craftsmanship.yaml`, regenerate with `npm run generate:config` and repeat the affected comparisons. Avoid editing generated files directly.
