# House lighting visual QA and release checklist

Use this with the [13 implementation steps](House-Lighting-Implementation.md) and [G6 reference scenes and thresholds](House-Lighting-Plan.md#g6--how-to-decide-what-ships). **Legacy is the startup default on a new device.** The current code provides a direct control, corrected visibility, a WebGPU one-bounce candidate and four experimental still-image comparisons. None has native performance approval.

## Select lighting in the released Lab

Open **Light → Lighting quality**. The selector is also available by searching for “bounce” or “lighting quality”. The setting changes the scene immediately. Rebuilding a room can take several seconds. Changing bake modes leaves the current walk. Enter again after the switch. A saved setting belongs to this browser and stays out of projects, shared recipes and undo history.

| Selection | What changes |
|---|---|
| Legacy | Original room lighting and ground pools. Use as the rollback control. |
| Performance | Tests light visibility through openings and fits flame pools to raised surfaces. Works on WebGL 2. |
| Balanced | Adds WebGPU diffuse bounce, neighbour shadow tests, and worker updates. Recommended starting point for evaluation. |
| High | Adds half-resolution contact shading. |
| Ultra | Uses full-resolution contact shading. Start with a single house. |

Check the status below the selector. A WebGL 2 browser can retain a Balanced, High or Ultra preference and still run Performance. If the contact pass fails or the governor repeatedly reports pressure at minimum resolution, the renderer drops to Balanced. Select a different tier and back to retry. Force a context loss on a disposable project. Use **Restart with WebGL 2** to restore a snapshot in this tab. This clears undo history. If storage fails, use Save project first.

Expand **Lighting diagnostics** to check active room bindings, queued work, completed updates, staging memory and failures. On WebGPU choose a test image and press **Save test image**. Use Performance for probes and voxel GI. Use a single building for voxels. These tests export one JPEG and leave the live renderer unchanged. Reflections only is an isolated contribution. No temporal reflection pass is enabled.

## 1. Prepare the same scene twice

Use a clean checkout on a machine with Chrome and hardware acceleration. Record the SHA, OS, GPU, driver, Chrome version, refresh rate, power mode, device pixel ratio and viewport. Confirm the adapter in Chrome's GPU diagnostics. A software adapter can report WebGPU. Keep captures outside Git.

```bash
git status --short
git rev-parse HEAD
npm ci
npm run town
npm run generate:config
npm run check:config
npx vitest run tests/library/lightVisibility.test.ts tests/library/crowd.test.ts tests/lab/fireReceivers.test.ts tests/lab/roomBinding.test.ts tests/lab/openLighting.test.ts tests/lab/lightingPolicy.test.ts tests/lab/lightingOracle.test.ts
npm run lab -- lab_options '{}'
npm run dev
```

Use the URL printed by Vite. Append one query per fresh tab. The overrides apply only during development. For headless captures set LAB_EXECUTABLE to a full browser path if the Chrome channel is unavailable.

| Query | Expected result | What to check |
|---|---|---|
| `?lighting=legacy` | Original room bake and ground pools | Reference on the same revision |
| `?backend=webgl2&lighting=performance` | WebGL 2, visible | Direct drawing and receiver correction |
| `?lighting=performance` | WebGPU when available, visible | Hold this as the control for bounce |
| `?lighting=balanced` | WebGPU, transport | Open a furnished room and verify the worker publishes |
| `?backend=webgl2&lighting=balanced` | WebGL 2, visible | Deliberate fallback. Exclude from Balanced scores |

The development override locks the selector for that page and never changes the saved choice. Remove the query to regain control. Change the startup profile for new devices in [lighting.yaml](../config/lighting.yaml), regenerate and rebuild. A saved device preference has priority over that default. For rollback choose Legacy and verify a previously saved recipe still opens and exports.

## 2. Capture repeatable pairs

Run these from the repository root in a second shell. Each command writes a separate directory under `.pictures/lighting/`. Archive the entire directory, including failed reports. A failed command, a substituted backend or an unexpected scale disqualifies the run.

```bash
node tools/check-house-lighting.mjs --backend webgpu --profile balanced --case box
node tools/check-house-lighting.mjs --backend webgl2 --profile legacy --case deck --width 1280 --height 720
node tools/check-house-lighting.mjs --backend webgl2 --profile performance --case deck --width 1280 --height 720
node tools/check-house-lighting.mjs --backend webgpu --profile performance --case inn --seed 7
node tools/check-house-lighting.mjs --backend webgpu --profile balanced --case inn --seed 7
node tools/check-house-lighting.mjs --backend webgpu --profile balanced --case inn --design frostgard-inn-tavern --seed 23
node tools/check-house-lighting.mjs --backend webgpu --profile performance --case village --houses 40 --seed 7
node tools/check-house-lighting.mjs --backend webgpu --profile balanced --case village --houses 40 --seed 7
```

- **Box** exercises a finite segment through a partition and a known CPU transfer. Expect zero behind the panel and approximately [0.4, 0.1, 0.05] with an open link. The accuracy section also compares 32 receivers against an independent triangle scan with 8×8 quadrature and 1,024 then 2,048 cosine rays. It measures the synthetic fixture only. Verify real rooms separately on the GPU.
- **Deck** captures a night still. Zoom into each flame manually and capture the underside before deciding. A distant overview can hide a leaking triangle.
- **Inn** opens room 0 for the still. Replay chooses the first suitable doorway ordered by floor and width, checks the walker radius and floor along the route, then approaches, crosses, turns, returns and exits. If no straight route fits, record the design and seed as blocked and inspect the actual walk. Do not count an alternate room as the original fixture.
- **Village** pans from the street. Repeat the moving walk and cold streaming checks manually. Check the actual placed count in the Lab. Requested house count alone cannot establish load.
- **Reports** include the requested settings and real backend, bake, camera, pixels, pending work and worker counters. In a Balanced inn require positive sample, active and published counts, zero failures and no dropped rooms. The byte count tracks the two CPU texture buffers only. Publication CPU time excludes GPU completion. Trace intervals include browser scheduling. Use a GPU trace for pass timings.

Repeat with seeds 23 and 71 and both Street and Storybook looks. Keep exposure, scene, camera, lens, weather and seed identical within each pair. Save front, rear, threshold and interior crops. Use a matched pair like this for the window view.

```bash
npm run lab -- lab_picture '{"name":"inn-visible","backend":"webgpu","lighting":"performance","design":"zuraldi-inn-tavern","recipe":{"seed":7},"time":"morning","scene":{"exposure":1,"fog":0,"rays":0},"inside":{"room":0,"window":0},"width":1920,"height":1080}'
npm run lab -- lab_picture '{"name":"inn-bounce","backend":"webgpu","lighting":"balanced","design":"zuraldi-inn-tavern","recipe":{"seed":7},"time":"morning","scene":{"exposure":1,"fog":0,"rays":0},"inside":{"room":0,"window":0},"width":1920,"height":1080}'
npm run lab -- lab_sheet '{"rows":[[{"name":"inn-visible"},{"name":"inn-bounce"}]]}'
```

## 3. Inspect the places most likely to fail

1. **Zuraldi.** Stand outside an arch, cross slowly, pause at the sill and look under the cask. Rotate away until the window leaves the screen. The floor tint should remain on nearby matte objects. Sweep sun azimuth in 5° steps, then drag it quickly in both directions. The final patch must match a fresh load. Toggle shafts and dust independently. Surface brightness should stay stable. Inspect roof backs, the chimney and stair edges for bright seams.
2. **Grukmar.** At night look down through the deck gaps and then upward from water level. Turn the platform, move a torch near its edge, and remove the deck in a fixture. Check both the raised receiver and the revealed lower surface. Reject light on blocked water, bridging over a drop, lit roofs counted as floors or mismatched halo flicker. Check the bog village and fort separately. Record time to shell, usable door and stable lighting.
3. **Frostgard.** Repeat at low sun, full snow and candlelit night. Inspect dry interior floors, cold eaves, metal and white plaster. Switch one emitter at a time in the solver fixture. Verify that its neighbour remains lit. Look for duplicate warmth, grey metals, blown highlights and night light through a sealed upper storey.
4. **Other regions.** Compare Contia, Elenoria, Umbra'kor and Wyrmreach from the catalogue. Increase wetness from 0 to 1. Inspect timber gaps, irregular arches and dark stone at grazing angles. Restore normal fog, dust and exposure for the art review.
5. **Village.** Place two copies facing opposite directions. Put a taller shell between the sun and a window, inside the configured 24 m caster range. Compare the same room with the neighbour removed. Check the indirect tint below the sill as well as the direct shadow. Rotate the receiving copy and repeat. Enter one, turn away, exit beyond 30 m and return within 14 m. Enter a third house while builds complete. Edit a wall and undo during a sun drag. Check that the occupied house stays open, its neighbour keeps its own light, and no closed copy, duplicate shadow or lost ground contact appears. Repeat once with a cold cache. Record any delay at a door.
6. **Failure and recovery.** Close the house during solve, interrupt worker startup and retry the same request without reloading. Switch from Balanced to Performance while a room compiles. Confirm that the late Balanced result never replaces the Performance room. Reject a capture, change FOV, open both drawers and resize. Check the next capture against a fresh static view. In still mode wait five seconds after settling and require zero new draws. Repeat open and close 50 times, inspect worker and texture counts and record device loss separately. A stuck frame, stale upload or silent fallback fails the run.

## 4. Compare optional effects separately

```bash
node tools/check-house-lighting.mjs --backend webgpu --profile high --case inn
node tools/check-house-lighting.mjs --backend webgpu --profile ultra --case inn
node tools/check-house-lighting.mjs --backend webgpu --profile high --case inn --trial contact
node tools/check-house-lighting.mjs --backend webgpu --profile high --case inn --trial ssr
node tools/check-house-lighting.mjs --backend webgpu --profile ultra --case village --houses 40 --trial probes
node tools/check-house-lighting.mjs --backend webgpu --profile ultra --case inn --trial voxel
```

Contact uses half-resolution GTAO. Compare chair feet and the wall joint against existing cavity shade. Reject double darkening and halos. SSR shows the isolated reflection contribution. Black misses are expected in that diagnostic. Check wet timber, rough metal and objects leaving the frame. A finished reflection composite and temporal history require separate approval.

Probe and voxel modes suppress local transport and use simplified static geometry. Compare the same camera with Performance. Inspect coverage before judging brightness. For probes verify 24 slices of eight probes and no partial publication. For voxels save estimated bytes, actual peak memory and proxy triangle count. A budget refusal is a skipped experiment. Neither proxy is a calibrated replacement for the main material and light model.

## 5. Sign off with measurements

Use the [G6 method](House-Lighting-Plan.md#g6--how-to-decide-what-ships). Save raw linear RGB at fixed world points before tone mapping. JPEG comparisons are for the art review. If linear readback, the independent solver or hardware counters are unavailable mark the related gate pending.

| Check | Required result |
|---|---|
| Sealed room | p95 lamp response divided by median lit reference ≤1%. Reject a zero reference. Open response ≥10× sealed and ≥5% of lit reference. Zero leaked pool triangles. |
| Indirect accuracy | Compare 32 points to a direct triangle scan with 8×8 aperture samples and 1,024 cosine rays. Double rays and require ≤2% aggregate change. Relative summed absolute luminance error ≤15%. |
| Motion | Same light array on camera-only movement. Median matched diffuse change ≤2% of lit reference. No flash, exposure step or persistent ghost. |
| Native desktop | RTX 4080 at 1920×1080, full scale, moving room and 40 houses, p95 ≤16.7 ms. Balanced adds ≤1 ms GPU p95 and ≤1 ms publication CPU. |
| Phone | Named physical device, 16 houses, recorded dimensions, p95 ≤33.3 ms. A desktop viewport resize cannot satisfy this gate. |
| Cost and appearance | 30 cold builds per lead design, p95 increase ≤10%. No additional closed-crowd draws. Blind scores ≥4/5 for grounding, materials, direction and continuity, with an identifiable improvement. |

Alternate order for five paired runs per backend. Warm 120 frames and measure 600. Report median and worst run for p50, p95, p99 and max. Separate fixed resolution from governor recovery. Archive the exact recipe, device, view, screenshots, video, trace, timings, pass counts, peak memory, failures and reviewer verdict for every pair. Run the full release checks only after the focused comparisons.

```bash
npm run verify
npm run test:every
npm run pack:check
```

Open both exported GLB variants independently. Load the packaged village example with and without textures. Confirm the consumer has no Lab-only comparison imports. Update the implementation evidence table with the tested SHA and artifact location. Enable only the features whose evidence passed.
