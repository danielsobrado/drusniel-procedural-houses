# Implement lighting in the House Lab

Use this checklist alongside the [lighting design, equations and acceptance gates](House-Lighting-Plan.md). It is based on [674d58f](https://github.com/danielsobrado/drusniel-procedural-houses/tree/674d58f5ce0361c0bbbb387964e825f40be7037e). See the [visual QA guide](House-Lighting-Visual-QA.md) for the live commands and the evidence table below for current coverage. An open checkbox means at least one requirement or proof is outstanding. Paths are relative to the repository root.

**First deliverable.** A torch above a deck lights the boards. A second lamp behind a partition cannot change the first room. Prove both with the direct renderer before adding GPU passes. Then make the floor return coloured light to the walls and underside of furniture.

Work in numbered order through step 10. Run step 13 for the first release. Steps 11 and 12 are separate opt-in comparisons with their own step 13 checks. Commit each numbered change independently with the feature disabled until it passes. Keep the previous working path available. Update the evidence table at the end of this file as work lands.

## 01 · Record the control before touching the renderer

- [ ] Fetch the latest main, inspect changes since the reviewed commit and preserve local work. Run from a clean worktree with the locked dependencies. Record the starting revision, device, browser, backend, display refresh, window and actual render dimensions.
- [ ] Run the following **existing** commands. The two pictures and their JSON records are the first comparison pair. Confirm which room contains the working area and save the actual camera, shutter state, weather and seed. If room 0 is unsuitable, select the right room once and repeat both revisions with it.
- [ ] Repeat for seeds 23 and 71. Save a separate copy of reference results outside the directory that is overwritten by a later run. Keep captures out of source control unless intentionally selected for review.

```bash
git rev-parse HEAD
npm ci
npm run check:config
npm run lab -- lab_options '{}'
npm run lab -- lab_picture '{"name":"light-control-lane","design":"zuraldi-inn-tavern","recipe":{"seed":7},"time":"overcast","scene":{"wet":0.7},"camera":{"bearing":36,"lift":14},"width":1600,"height":900}'
npm run lab -- lab_picture '{"name":"light-control-room","design":"zuraldi-inn-tavern","recipe":{"seed":7},"time":"overcast","inside":{"room":0},"width":1600,"height":900}'
npm run lab -- lab_measure '{"mode":"village","village":{"houses":40,"seed":7},"camera":{"street":1.65},"frames":120}'
```

[The Lab driver](../tools/lab-mcp/lab.mjs) currently measures at 1600 × 900. [The director](../src/dev/director.ts) times a batch and divides by frame count. Keep these numbers as static comparisons. They cannot demonstrate 1080p moving-frame p95 or isolated GPU time.

## 02 · Add policy, reporting and one way to draw

- [ ] Register the YAML files below in [generate-config](../scripts/generate-config.mjs). Validate before writing. Keep the renderer policy in `src/config/lighting.generated.json` and the bake constants in `src/library/interior/roomTransport.generated.json`. Check [version generation](../scripts/generate-version.mjs) with a policy-only edit and a bake edit. Only the latter should invalidate design data.
- [ ] Add typed readers alongside the generated files. Reject unknown keys, negative budgets, sample counts above the reserved index limit, inconsistent scales and non-finite values. Use the following starting values. Keep the remaining tuning constants from G1–G5 in the appropriate YAML as each feature is introduced.

```yaml
# config/lighting.yaml
profile: legacy
publishMs: 1
transitionMs: 150
dragHz: 10
casterRangeM: 24
lampSpread: 0.6
lampFloor: 0.65
solveBatch: 256
settleFrames: 24
stableFrames: 8
scales: [1, 0.75, 0.5]
poolDepth: 6
poolEdgeM: 0.05
poolToleranceM: 0.025
poolTriangles: 4096
voxelResolution: 64
maxTrialMiB: 256
```

```yaml
# config/room-transport.yaml
schema: 1
epsilonM: 0.005
cellM: 0.25
retryCellM: 0.5
retryPlaneM: 0.1
maxSamples: 32768
maxNormalDegrees: 20
rays: 16
maxLinks: 8
rangeM: 8
glassTransmission: 0.7
```

- [ ] Create `src/engine/lighting/LightingPolicy.ts`. Resolve requested profile, backend, approved features, actual capabilities and failure reason once per change. Local transport requires corrected visibility. Probe and voxel trials are mutually exclusive. A disabled feature must skip construction, imports and allocation. Use a development-only backend selection before [App.start](../src/app/App.ts) creates the stage. Reload the driver page when backend changes.
- [ ] In [LabStage](../src/engine/LabStage.ts), extract `drawScene` from the four direct render sites. Pass camera, purpose and shadow refresh explicitly. Keep simulation in the outer loop. Run callbacks, reset statistics and record the frame exactly once. Retain immediate drawing inside the measurement loop. Serialize captures at the outermost caller. Never wait for queued work from inside the same queue.
- [ ] Wrap portrait state in `try/finally`. Test [thumbnail generation](../src/dev/renderThumbnails.ts), an intentionally rejected encoder and the next interactive draw. Restore loop ownership, DPR, camera, projection, controls and viewport even on failure. Save the resize observer so disposal disconnects it.
- [ ] Extend `Shot`, `ShotRecord`, [MCP shotFields](../tools/lab-mcp/server.mjs) and the driver together. Report effective features, backend, output pixels, render scale, revision, pending jobs, last applied revision, placement count and submitted draws. Replace the director's fixed indoor sleep with a bounded wait for the requested revision and final draw. Freeze dust drift in still mode first. A timeout must identify the waiting owner and revision.

**Pass when** the unchanged path produces matching fixed-camera images, shadow refresh counts and geometry counts. Test no animated task, an active flame and a still furnished room separately.

## 03 · Write the failing geometry tests

Create `tests/library/lightVisibility.test.ts` and `tests/lab/fireReceivers.test.ts`. Build triangles directly in metres, Y up. Use both windings. Put all fixture values in the test data.

| Case | Geometry and query | Required result |
|---|---|---|
| Finite segment | From (0,1,0) to (2,1,0), opaque plane at x=3 | Clear. Move the plane to x=1 and the closest hit is 1 m away. |
| Outside origin | Same segment entering a box spanning x=0.5 to 1.5 | Detect entry at 0.5 m even though the origin is outside. |
| Raised deck | Two triangles covering x,z in [−1,1] at y=2, water at y=0, lamp at (0,3,0) | The centre receives on y=2 only. No accepted piece below the deck in its shadow. |
| Split platform | Remove a strip of width 0.2 m along x=0 | Light can reach the lower surface through the gap. No generated deck triangle crosses it. |
| Adjacent rooms | Two 4 × 3 × 4 m boxes sharing a wall at x=0. Lamp and witness at (−1,1,0) and (1,1,0) | Sealed wall blocks. A centred 1 × 2 m doorway admits light. A closed shutter blocks again. |
| Placement | Repeat fixtures after yaw π/2 and translation (7,2,−3) | Identical local hit distances and source ownership. |

- [ ] Add grazing, endpoint, zero-length, vertical, coplanar and cell-corner cases. Compare nearest distance and stable triangle identity on 10,000 deterministic segments against an independent all-triangle loop.
- [ ] Add a regression with two lamps, the first filtered out as too high. The second lamp must retain its original halo and flicker identity.

## 04 · Implement finite visibility and ground contact

- [ ] In `src/library/interior/lightIndex.ts` build a read-only triangle index from optical roles. Reuse [walkMap](../src/library/walkMap.ts) grid math. Keep collision semantics intact. Export pure `firstHit(index, from, to, ignoredFace?)` returning distance in metres, triangle ID and surface role, or null. Clip at the box boundary, traverse cells in distance order and stop only when the next cell begins beyond the best hit. Follow G1 for offsets and ties.
- [ ] In [buildInterior](../src/library/interior/buildInterior.ts) create the index after furniture assembly, before the lighting bake. Mark transparent panes and real flames separately from opaque furniture. In [roomLight](../src/library/interior/roomLight.ts) evaluate aperture and lamp visibility before adding their energy. Split the existing cache at visibility boundaries. Keep G1 switchable for exact legacy comparisons.
- [ ] Add `src/engine/lighting/fireReceivers.ts`. Use the nearest visible face below a lamp for its height test. Clip receiver triangles to the radial footprint, subdivide uncertain regions and preserve source-local UVs. Follow the G1 cap and reject unresolved fragments. Keep the additive display separate from physical emitter power.
- [ ] Wire [HouseFires](../src/engine/HouseFires.ts) and [VillageScene](../src/engine/VillageScene.ts) into [FireGlow](../src/engine/FireGlow.ts). Pass the placement transform, eligible receiver set and land sampler. Replace the terrain-only disc builder. Keep one pool mesh and stable phase IDs. Rebuild footprints on land or source changes only. Dispose replaced buffers.

**Pass when** the step 03 tests pass on their own, disabling the new path restores reference output, and the real Grukmar deck shows the correct receiver at night. Do not label an unreviewed screenshot a pass.

## 05 · Separate build modes through every cache

- [ ] Define a single normalized bake mode with values `legacy`, `visible` and `transport`. Resolve the optional transport and visibility flags once. Default old library calls to legacy. Normalize non-near and unfurnished levels to legacy. For mixed requests, compute mode per level. Keep runtime profiles and sun values out of the recipe.
- [ ] Follow the table in order. The worker and immediate paths must return the same arrays.

| File | Required edit |
|---|---|
| [generateHouse](../src/library/generateHouse.ts) | Extend options. Append a defaulted mode argument to `generateHouseLevels` and pass it through `finish` to the near interior bake. Preserve existing positional callers. |
| [createHouse](../src/library/three/createHouse.ts) | Extract the bake option before spreading object options. Forward it to the builder. |
| [houseMessages](../src/library/houseMessages.ts) | Carry normalized mode in the request and validate it at the worker boundary. |
| [HouseBuilder](../src/library/three/HouseBuilder.ts) | Change `HouseBuildRequest`, `keyAtHand`, the in-flight `order` key, lookup, both result insertion paths and immediate generation. Preserve independent waiter cancellation. |
| [worker](../src/library/worker.ts) and [houseStore](../src/library/houseStore.ts) | Use the same per-level mode for fresh, missing and stored levels. Append a schema and mode suffix to affected keys. Keep store writes before buffer transfer. |
| [HouseMesh](../src/library/HouseMesh.ts) | Add optional sample IDs and transport data. Enumerate all owned buffers for statistics, memory eviction and transfer. Count shared backing buffers once. Check that [withPieces](../src/library/housePieces.ts) preserves them. |

- [ ] Test mixed near/middle/far results, partial cache hits, eviction, old records, a worker restart, two equal requests with one abort, and simultaneous different modes for one recipe. Assert the number of actual builds as well as array equality. Check that closing one subscriber cannot detach another's buffers.

## 06 · Build the immutable surface data

- [ ] Add `src/library/interior/transportSamples.ts`. Capture each cut vertex's room and connected surface while [roomLight](../src/library/interior/roomLight.ts) still knows them. Use the [G2 grouping rules](House-Lighting-Plan.md#g2--use-the-house-as-a-small-light-map) and remap sample IDs with the same compacted vertex list in [CutPart.finish](../src/library/interior/CutPart.ts). Reserve ID zero for fallback. Never interpolate IDs while splitting edges. Test both index widths and triangles sharing a seam.
- [ ] Retain every source from [furnishRoom](../src/library/interior/furnishRoom.ts). Preserve the existing first-fire field. Carry source provenance, aperture owner, opening kind, clear shape and local frame. Do not treat a room's rectangular bounds as proof that two rooms connect.
- [ ] Add `src/library/interior/transportLinks.ts`. For each sample, cast the 16 G2 cosine rays against the immutable index. Gather the eight strongest links in stable order. Write the following buffers. For N samples, array row i corresponds to sample ID i+1. Validate all lengths and bounds before caching.

| Data | Storage | Invariant |
|---|---|---|
| Vertex sample | Uint16 per final vertex on participating parts | 0 or 1…N |
| Position, normal and diffuse reflectance | Three separate Float32 arrays of 3N entries | Finite local coordinates, unit normals, linear reflectance |
| Sparse row starts | Uint32, N+1 entries | Starts at 0, monotone, ends at link count |
| Sender ID and weight | Uint16 and Float32 per link | Valid positive ID, non-negative weights, sum per row ≤1 plus float tolerance |
| Source and aperture ownership | Stable IDs and local records | No scene objects, mutable uniforms or camera state |

- [ ] Check repeatability across sync generation, worker, reload and undo. Compare disconnected walls occupying a common quantized cell. Force both the coarse retry and room fallback with a reduced test limit. Reject orphan indices and record dropped rooms.

## 07 · Solve and publish one placement

- [ ] Create `src/engine/lighting/solveRoom.ts` as a pure array operation. Compute sky, direct sun and fire using G2. Reuse static link rows. Transform sun and relevant neighbouring blockers to local space. Use two distinct input/output buffers. The following pseudocode fixes the evaluation order.

```text
for each patch j
    outgoing[j] = diffuse[j] × (sky[j] + sun[j] + fire[j])
for each patch i
    bounced[i] = sum(weight[k] × outgoing[senderId[k] - 1] for k in row i)
    light[i] = sky[i] + fire[i] + bounced[i]
```

- [ ] Test one red sender, a black sender, a pure metal, a sealed wall, a moving sun and two independent fires. For input (2,2,2), reflectance (0.8,0.2,0.1) and one link of 0.25, assert (0.4,0.1,0.05) before receiver colour. Direct sun must disappear from the returned array when links are removed. The shadowed directional light still draws it on the visible surface.
- [ ] Add `src/engine/lighting/LightingJobs.ts`. Keep one pending request per placement. Send a read-only copy of immutable design data once to a dedicated Lab worker. Never transfer a live mesh buffer away. Slice expensive work between rooms and ray batches. Yield to the worker event loop for cancellation. Track design version, placement, transform, neighbours, lighting revision and binding lifetime. Discard late completions both on arrival and immediately before upload.
- [ ] Add `src/engine/lighting/RoomBinding.ts` for double-buffered RGBA16F data. Write sample ID s at `(s % 128, floor(s / 128))`, zero-initialize fallback texels and use nearest filtering without mipmaps. Swap only a completely uploaded result. Use the current compatible bake while waiting. A topology change invalidates previous light immediately. Account for both textures, CPU staging and worker copies.

## 08 · Connect the materials and both ways into a house

- [ ] Bind the sample index in [houseGeometry](../src/library/three/houseGeometry.ts) as a float only for participating parts. Pass an optional binding through [houseObject](../src/library/three/houseObject.ts) and [houseMaterialSet](../src/kernel/houseMaterialSet.js). Read the texel at the vertex. Interpolate weighted RGB and validity. At mixed boundaries use `old × (1-validity) + weightedNew` to avoid attenuating replacement light twice.
- [ ] Change both `lightRooms` and `createRoomMaterial` in [houseRooms](../src/kernel/materials/houseRooms.js). Replace simulated warmth and daylight together. Retain actual flame, dust, glass, direct shadows and a single environment/specular response. Preserve outdoor and flame sentinel bytes. Test matte white, metal, glass and soot with each term isolated. If the diffuse environment cannot be isolated, keep that material on the fallback.
- [ ] Wire [HouseScene.furnish](../src/engine/HouseScene.ts) for the exterior view through an arch, then [OpenHouses](../src/engine/OpenHouses.ts) for the walk. Use the same emitter and daylight inputs. Keep shaft visibility controlled by [IndoorLight](../src/engine/IndoorLight.ts). A call to clear visible beams must leave the room illuminated.
- [ ] Give every open placement its own bindings. The current object clone shares materials. Create only the needed placement-local material instances, leaving source geometry and the program cache shared. Release the placement resources on shut, the design resources on the last user and pending resources on abort or error. Exercise an aborted shader preparation and a door closed before upload.

## 09 · Integrate the editor and village

- [ ] In [App](../src/app/App.ts) compare the previous and next scene fields before scheduling work. Apply the G3 invalidation table. Sun direction changes require visibility updates, exposure and walking do not. Coalesce drag updates to 10 Hz. Always send the exact final values on release. Track work separately from the general stage redraw and shadow flags.
- [ ] In [Walk](../src/engine/Walk.ts) pin the occupied house. Preserve the existing opening limits. Rank prospective entries by time to their nearest reachable doorway. Recheck distance and ownership after build and compile. Keep the door usable during lighting preparation.
- [ ] Bind closed-window schedules in [windowGlass](../src/kernel/materials/windowGlass.js) using the same placement and aperture identities as the open house. In [houseCrowd](../src/library/three/houseCrowd.ts) reorder variation data in the same loop as matrices. Preserve the separate shadow layer, hidden copy state and ground contact. Test opposite orientations and reversed visibility order.
- [ ] Profile the fort and bog village by generation step. For a compound with multiple independent buildings, make a shell with shared blockers first, then queue only the approached interior. Measure shell-ready, door-ready and light-ready separately. Keep a single building with connected rooms intact. Verify every route before activating this optimization.

## 10 · Add deterministic replay and recovery

- [ ] Implement `tools/check-house-lighting.mjs` using the existing Lab browser driver. Add a route operation to the driver and a development-only replay helper in `src/dev/`. Accept `--backend webgpu|webgl2`, `--profile performance|balanced|high|ultra`, `--case box|deck|inn|village`, `--seed`, `--houses`, `--width` and `--height`. For the controlled candidate runs, apply a development-only override before opening the scene. Performance enables G1 visibility and pools. Balanced adds local transport. High and Ultra add only the explicitly selected trial under evaluation. Use a separate control run with all switches off. Do not persist these overrides. Treat a backend mismatch as unavailable. Report any profile downgrade and never credit a fallback to the requested profile.
- [ ] Record camera and projection per frame. For the 600-frame inn route use frames 0–149 for the approach, 150–239 for crossing, 240–359 for a half turn, 360–449 for the return turn and 450–599 for exit. Sample the same validated walkable path at fixed simulation times. Abort if the path intersects a wall or misses the destination. Keep asset streaming active during the second, cold run.
- [ ] Add synthetic tests with controllable promises for late jobs, failed import, invalid texture, rejected capture, device loss and disposal during upload. Require a visible cheaper path, a single diagnostic per failure and no surviving placement targets. Verify final scale and zero submissions for five seconds after settling in still mode.
- [ ] Write each run to a unique directory under `.pictures/lighting/`. Include the full SHA, effective settings, revision sequence, raw frame samples, pass counters, linear probe values, device details and failure reasons. Keep screenshots and numerical samples separate. Exit nonzero on a failed assertion. Distinguish an unavailable device from a successful run.

## 11 · Compare optional screen effects one at a time

- [ ] In `src/engine/lighting/ScreenLighting.ts` add an isolated, lazy pipeline. Start with identity output. Compare opaque, transparent, shadow and overlay passes. Verify alpha, ACES and viewport insets before introducing effects. Count [first-depth helpers](../src/library/three/firstDepth.ts) separately.
- [ ] Follow G4 in order. Compare contact-only with cavity-only, then deterministic half-size reflections with the existing reflection fallback. Add stochastic reflections and temporal history only if the preceding experiment earns its cost. Discard the experiment if a miss doubles or removes environment energy.
- [ ] Force each history reset case in G4. Return to full size before the final stable draws. Do not force a second animation loop. Verify the last frame against a newly rendered static view. Record each toggle separately. Reject a performance comparison that silently reduces output resolution.

## 12 · Compare optional world-space alternatives

- [ ] Keep `ProbeTrial.ts` and `VoxelTrial.ts` in separate lazy Lab modules. Run the same reference path with G2, probe and voxel modes separately. Keep direct sources fixed and replace only the tested indirect term.
- [ ] Use G5's 8 × 3 × 8 street test. Budget and record each eight-probe slice, including shadows and repack. Change the sun halfway through a bake and verify that a partial grid never becomes visible.
- [ ] Start voxel testing at 64 along the longest axis. Apply the G5 memory estimate to the transformed bounds **before** allocation. Record actual proxy triangle count, mip chain, temporary copies, prepass and beauty cost. Verify opacity in wall and door fixtures. Try 96 and 128 only within the budget. Reject the trial on incomplete proxy material coverage or leaks.
- [ ] Keep both trials disabled if neither produces a repeatable visual improvement over the cheaper route. Preserve a small report of the result so later releases can retest the same limitation.

## 13 · Verify and release independently

The replay commands below require step 10. Add tests to the named directories as each feature lands. Run focused tests first, then the full release sequence once integrated.

```bash
npm run generate:config
npm run check:config
npx vitest run tests/library/lightVisibility.test.ts tests/lab/fireReceivers.test.ts
node tools/check-house-lighting.mjs --backend webgl2 --profile performance --case deck --seed 7 --width 1280 --height 720
node tools/check-house-lighting.mjs --backend webgpu --profile balanced --case box --seed 7 --width 1920 --height 1080
node tools/check-house-lighting.mjs --backend webgpu --profile balanced --case inn --seed 7 --width 1920 --height 1080
node tools/check-house-lighting.mjs --backend webgpu --profile balanced --case village --houses 40 --seed 7 --width 1920 --height 1080
npm run verify
npm run test:every
npm run pack:check
```

- [ ] Apply all [G6 acceptance gates](House-Lighting-Plan.md#g6--how-to-decide-what-ships). Compare five paired runs with 120 warmup and 600 measured frames each. Repeat all lead scenes and seeds. Require sealed-room leakage ≤1%, indirect error ≤15% against the reference solver and no light pool under an opaque deck. Check the native RTX 4080 40-house target of p95 ≤16.7 ms and a physical phone 16-house target of p95 ≤33.3 ms. Mark missing hardware pending.
- [ ] Inspect both GLB variants in a separate viewer. Test the packed [consumer example](../examples/three-village/main.ts) with and without textures. Check package entries and worker chunks for accidental renderer or postprocessing dependencies.
- [ ] Disable features through YAML, regenerate, rebuild and reload an old recipe. Compare geometry, lighting, walking, export and worker behaviour against the control. Restore only features backed by evidence. Update the lighting plan and general roadmap together.

## Implementation evidence

The first implementation is [9ad3b6e](https://github.com/danielsobrado/drusniel-procedural-houses/commit/9ad3b6e89a5c9807ce0f6dd90e523fc18a6958cf). The follow-up adds sample isolation, whole-room fallback, worker counters and doorway validation. Production settings are available in **Light → Lighting quality**. Choose Legacy to roll back. Device preferences take priority over the YAML startup profile. The thresholds above are release gates.

| Step | Delivered | Remaining work before acceptance |
|---|---|---|
| 01 | Browser control with backend, bake and framing records. Matching legacy and visible software WebGL 2 cottage exterior, seed 7, 640×480. | Full multi-seed baseline for lead scenes on native devices. |
| 02 | Validated YAML, saved Light panel settings, live backend and fallback reporting, development overrides, shared drawing, portrait restoration and WebGL recovery. | Verify real device loss, retry and memory recovery. |
| 03 | 10,000 analytic segments and 10,000 randomized rays against direct triangle scans, finite endpoints, rotated deck and partition controls. | Stacked rooms, shutter and arch fixtures. |
| 04 | Packed triangle traversal, early obstruction exits, five opening samples, effective spread, finite lamp checks, roof exclusion and adaptive edge subdivision. | Check narrow gaps and fitted arch outlines. Clipping uses bounded subdivision and can miss sub-cell features. |
| 05 | Mode-aware build, worker and cache keys, transfer and size accounting. | Stress partial hits, eviction, cancellation and concurrent subscribers. |
| 06 | Per-room connected-surface grouping, coarse retry, whole-room fallback, source weights and sparse barycentric links. | Validate aperture provenance, weather-dependent reflectance and repeatability after undo. |
| 07 | One diffuse bounce, nearby village shells for sun occlusion, cancellable worker batches, coalescing, stale result rejection, worker-side half-float packing and a 150 ms two-texture blend. | Measure actual GPU publication cost and changes to neighbouring geometry. |
| 08 | Vertex lookup and validity fallback in both material paths. Open placements share static geometry. | Native shader validation, environment isolation, complete failure recovery and material comparisons. |
| 09 | Door ranking by distance and approach, occupied-house pinning, staged lighting upgrades, stale cancellation, and placement lighting kept in sync with crowd matrices. | Check transitions at individual windows. Independent compound interiors still share a design build. |
| 10 | Deterministic traces, collision-checked straight doorway route, street pan, counters, late-worker tests and independent 32-point CPU reference. | Cold streaming route, full failure injection and GPU linear readback. |
| 11 | Live High and Ultra contact shading, pressure fallback and isolated reflection stills. | Validate identity and alpha, then decide on compositing and temporal history from native evidence. |
| 12 | Static proxies, incremental probe grid, changed-scene cancellation and memory-gated voxel stills. | Validate source parity, coverage, cancellation, measured cost and leaks. |
| 13 | Configuration and type checks, app and library builds, focused tests and [release procedure](House-Lighting-Visual-QA.md). | Native hardware, art and rollback sign-off. |

### Focused results

- `npm run pack:check` passed with a separate consumer, including the Three.js village example and its worker bundle.
- 19 tests passed in seven files. The cottage build and transfer took 7.0 seconds in the combined run. It previously took roughly 21 seconds in isolation. These single runs include copying and use different process loads. They do not establish p95.
- On the synthetic two-room fixture the summed indirect error was 6.30%, the change after doubling reference rays was 0.41%, the sealed response was zero and the open response was 73.56% of the lit reference. These are CPU measurements for a controlled geometry.
- A production browser smoke test selected Balanced on WebGL 2, observed the Performance fallback, reloaded and verified the saved choice. A separate DOM smoke test checked all five choices and search.
- A software WebGPU attempt failed during buffer allocation. Native WebGPU, device-loss recovery, physical phone, art and performance gates are pending. No native pass is implied.
