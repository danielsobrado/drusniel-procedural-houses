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

## Distance geometry acceptance

For this pass use `55a8834` as the control. Retain the hardware, project and frame measurement procedure above. Run the library comparison at seed 7 with default detail, closed buildings and no component separation. Repeat the two inns in the opposite order to check cache independence.

- On Frostgard, orbit at night until the lit panes face a dark hillside. Cross the far boundary ten times. Compare the shape and count of the windows with middle distance. They should remain glazed. One extra far material part is expected here because the control discarded all glass. Check log bands for sideways grain, bright caps and necks of light at the corners.
- On Lumeshire, look across the facade at a grazing angle. Inspect the crown and both spring points of arched windows, curved corners and the gable above doors. Check for sky gaps, crossed door boards and detached trim. Repeat on a rotated wall with square, round and pointed profiles and a narrow slit.
- On the cottage and generated house, orbit both roof slopes in low sun and snow. Watch the roof courses across hips, short dormers, lean-tos and deep sag. Reject inward-facing strips, flashing black lines, visible floating lips or light leaking through the deck. Compare the shadow silhouette because middle geometry also casts crowd shadows.
- Compare a single asset with 40 instanced copies. Record triangle and part counts separately from actual draw calls. Repeat after swapping levels in a worker and loading from persisted cache. Watch peak heap during generation and after removing the crowd. No topology cache should survive the request.
- For the near comparison, check default seed 7 geometry buffers, including normals, UVs, colours and cavity shading. Detail 1 deliberately uses the coarse generation rules even when requested by name at near distance. Check that setting separately.

Run the focused checks with the following command.

```bash
npx vitest run --maxWorkers=2 tests/kernel/distanceGeometry.test.js tests/kernel/workshop-shape-roof-junctions.test.js tests/library/distanceLevels.test.ts tests/library/meshes.test.ts tests/library/windowPairs.test.ts
```

### Seed 7 measurements against 55a8834

These are generated meshes, one per building. Add the rows to compare geometry cost only. GPU time depends on visibility, instancing, shading and shadows.

| Recipe | Middle before | Middle after | Far before | Far after |
|---|---:|---:|---:|---:|
| frostgard-inn-tavern | 119,366 | 74,182 | 96,369 | 63,973 |
| lumeshire-inn-tavern | 76,237 | 58,004 | 59,024 | 47,655 |
| house-cottage | 44,644 | 35,672 | 23,932 | 17,080 |
| house-generated | 34,260 | 23,648 | 21,620 | 11,008 |
| timber-cottage | 14,436 | 11,788 | 13,034 | 10,658 |
| Total triangles | 288,943 | 203,294 | 213,979 | 150,374 |
| Total mesh bytes | 22,830,705 | 15,507,816 | 16,145,499 | 10,672,644 |

## P0 relief and projected detail acceptance

Use `ce5452f` as the control for this section. Follow the two-build setup above with that revision. Record backend, GPU, resolution, render scale, FOV, lighting, weather, seed, camera transform and level with each capture. Verify native WebGPU on the RTX 4080 and repeat on WebGL 2. A one-off software WebGL smoke check rendered the cottage and Frostgard at middle detail. Native performance and visual approval remain open.

### Geometry reference

Generate closed houses with seed 7 and default detail for `house-cottage`, `house-generated`, `timber-cottage`, `lumeshire-inn-tavern` and `frostgard-inn-tavern`. Sum triangles and `mesh.stats.bytes` separately by level. These are model totals, excluding textures and renderer allocations.

| Metric | Control | Candidate |
|---|---:|---:|
| Middle triangles | 203,294 | 184,066 |
| Far triangles | 150,374 | 134,041 |
| Middle bytes | 15,507,816 | 14,546,223 |
| Far bytes | 10,672,644 | 9,889,611 |
| Frostgard far triangles | 63,973 | 50,280 |
| Cottage far triangles | 17,080 | 15,400 |

### Capture and reject criteria

1. Force each level separately with `levels: ['near']`, then middle and far at the same camera. Orbit the cottage at eave height and look down the roof slope at grazing angles. Compare tile overlap direction on both slopes, dormer edges, ridge, valleys and gable ends. Reject exposed gaps, inverted highlights or flashing stripes. Near must keep physical tiles.
2. Follow a horizontal course around Frostgard at a corner, then across a door and dormer. Inspect under side light at noon and dusk. Sweep snow from zero to full and back. Reject blocked openings, disconnected corners, relief swimming with camera movement, harsh repeating seams or persistent black grooves in snow. Check timber cottage and Lumeshire as unaffected controls. To isolate shading, repeat with `bake.enabled` false in a separate candidate build.
3. Enable all levels. Use a 50° perspective camera and move continuously from the doorstep to 400 m and back at 720, 1080 and 2160 physical pixels high. Pass live height as described in [library.md](library.md#levels-of-detail). Log `object.getCurrentLevel()` each frame. Stop just after each outward switch and move back and forth by 1% of depth for five seconds. Reject oscillation or a visible silhouette jump. Doubling height or zoom should retain finer detail longer. With an orthographic camera, dollying alone should preserve the level until clipping. Changing zoom should affect it.
4. Repeat in the village with mixed distances. Rotate and scale the crowd parent, pan across frustum edges and hide then restore copies. Reject early disappearance, ghost shadows, changed window ownership or multiple visible levels of one copy. Inspect middle shadow alignment at both transitions. Change only window intensity and check that instance matrices stay untouched.
5. Compare the same 40-house route after one warm pass, three runs of 60 seconds each. Record median and p95 CPU and GPU frame times, draws, triangles and texture counts separately for fixed levels and automatic selection. Investigate any repeatable p95 regression before sign-off. Each affected design can add a batch per visible level and a shadow batch. Both 128-square RGBA8 maps together cost 128 KiB of base pixels and about 171 KiB with GPU mips before overhead.
6. Mount two houses sharing each profile. Dispose the first and render the other, then dispose the last and render an empty frame. Repeat ten times. Require stable texture and geometry counts after warmup and no missing texture warnings. Attach paired images, transition footage, traces and any failing seed to the QA result.

## P1 acceptance

Compare against `abbd763` with the same browser, driver, route, render scale and lighting. Record SHA, backend, seed and active lighting profile. Use the setup at the top of this guide. Capture the following on native WebGPU and repeat the fallback checks on WebGL 2.

1. **Crowd selection.** Use seed 7 for the cottage and Frostgard inn. For each design test 40, 63, 64, 65 and 256 copies separately. Use a regular grid and leave some copies behind the camera. Compare a crowd created without a renderer against one using the initialized renderer. Alternate them in the same scene. Check `crowd.indirect` changes at 64 on WebGPU and stays false on WebGL. For a small comparison force `gpuMinimum: 1`. Keep the normal middle shadow layer enabled.
2. **Visibility and lamps.** Follow the P0 perspective and orthographic route, rotate the parent and change render height. Inspect indirect instance counts for each part in a GPU capture. Sum one representative part per level and compare with the CPU visible total. Avoid exact threshold frames for numerical comparisons. Hide a foreground copy, restore it and advance dusk with `refreshWindows()`. Reject missing shadows, double houses, wrong window ownership and stale counts. A stationary unchanged view must skip visibility dispatch. Check device recovery by recreating the scene.
3. **Performance.** Warm shaders first. Run the same path three times for 60 seconds per mode. Record CPU update p50/p95, GPU frame p50/p95, compute time, actual indirect counts and memory after ten mount and disposal cycles. Include a mostly offscreen view. Check the threshold against the measured crossover. Raise `crowd.gpuMinimum` or disable `crowd.indirect` in craftsmanship YAML and rebuild if the GPU path consistently regresses frame time.
4. **Array atlas.** Alternate the two designs alone, together, then with the first disposed. Sweep grazing light, wetness and snow at middle and far detail. Inspect roof lips and log grain through the mip chain. Reject layer bleed, black surfaces or loss of detail after disposing the other design. Expect one two-layer array while either profile remains, including single-profile scenes. Both layers cost about 171 KiB with mips.
5. **Directional bounce.** Compare two builds with probes enabled and disabled in room transport YAML. Select a transport-enabled lighting profile and wait for the room worker to settle. Lock exposure. Inspect a sunlit opening, a timber wall opposite, a shaded corner and a closed adjacent room. Rotate the house 180 degrees and sweep morning to evening. Check for subtle reflected colour, unchanged direct beam placement and no light through a sealed divider. Switch lamps off and on at night. Reject doubled firelight, flashes after rapid time changes or stale results after edits. Record generation time and transport bytes separately from worker solve time.

Focused software checks rendered both designs into offscreen targets on WebGPU and WebGL 2 with 65 copies per design. WebGPU readback verified per-part counts and lamp values after hide and restore. This does not establish native frame times or canvas presentation quality.

## P2 settlement acceptance

Compare with `f530bc3` or toggle `proxies: false` on the [settlement adapter](library.md#hierarchical-settlement-proxies). Use separate scenes or remove the first group before drawing the second. Keep weather, exposure, seed, viewport, FOV and transforms identical.

### Reproduce the geometry counts

Build closed seed 7 houses with only the far level. In order use `house-cottage`, `house-generated`, `frostgard-inn-tavern`, `timber-cottage` and `lumeshire-inn-tavern`. For design index j and copy index i from 0 through 7 use x = (i − 3.5) × 18, y = 0, z = (j − 2) × 20 and yaw = i radians. Use a 40 degree perspective camera, aspect 16/9, clips 0.1 and 1200, facing negative Z from (0,0,z). Update at 1080 physical pixels high. Move outward through z = 100, 160, 200, 260, 400 and 520. Sum visible colour-layer instance counts times indexed triangles per part plus active proxy triangles. Count each active instanced part and merged range once.

| Camera z | Selected copies | Control triangles | Candidate triangles | Control draws | Candidate draws |
|---:|---:|---:|---:|---:|---:|
| 160 | 0 | 1,072,328 | 1,072,328 | 30 | 30 |
| 200 | 24 | 1,072,328 | 872,504 | 30 | 24 |
| 260 | 24 | 1,072,328 | 872,504 | 30 | 24 |
| 400 | 40 | 1,072,328 | 204,544 | 30 | 1 |

These are submission counts from a controlled layout, excluding shadows, ground, effects, props and other passes. The merged arrays added 4,442,624 bytes. One warm synchronous construction run took 40.5 ms versus 0.9 ms with proxies off. The Lab spreads preparation across frames. A single design or final merge may still exceed a frame budget. Software WebGPU and WebGL 2 offscreen checks used a separate four-house fixture with forced proxy selection.

### Native review

1. Run the control and candidate on the RTX 4080 with full near, middle and far meshes. Take matching 720p, 1080p and 2160p captures. Compare the Lab at maximum zoom-out and the library fixture at 400 m. Check large landmarks, small huts, terraces, roof pitches, chimneys, tower crowns, gaps between buildings and ground contact. Reject obvious changes in silhouette, floating bases or bright holes.
2. Approach one street at a grazing angle. Reverse direction and oscillate by 1% of depth for five seconds around each switch. Repeat with orthographic zoom and a translated, rotated and scaled parent. Reject repeated flicker, double rendering, missing copies, incorrect culling or a complete street disappearing during a partial handoff.
3. Visit one middle copy while preparation is pending, then again when fully distant. Verify its closed mesh and shadow are removed. Restore the house, move closer, change lamp schedules and repeat at dusk, in rain and under full snow. Check lamp ownership, palette shifts, wall brightness and snow on pitched surfaces. The proxy uses simplified lighting and a discrete swap.
4. Compare 40 houses and a second layout with at least 65 copies of one design on WebGPU. Repeat on WebGL 2. Record CPU and GPU p50/p95 after warmup on three 60-second runs. Include stationary and moving views. Inspect actual commands in a GPU capture for indirect draws. Separate first preparation, longest design task, merge, initial upload and shader compilation from steady-state costs.
5. Change village seeds rapidly during preparation and release the scene ten times. Check cancellation, stable memory after warmup and no stale groups. Lower the YAML byte cap below one design and rebuild to verify fallback. Disable settlement proxies for rollout if native traces show a repeatable regression or a visible discontinuity.
