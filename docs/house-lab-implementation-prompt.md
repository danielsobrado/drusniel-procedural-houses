# Implementation prompt for the Drusniel House Lab

Use the following prompt in a coding session with access to `danielsobrado/drusniel-procedural-houses`. The [quality and performance roadmap](Drusniel-House-Lab-Roadmap.md) is the specification.

---

Implement the complete roadmap in `docs/Drusniel-House-Lab-Roadmap.md`. Begin with working changes to the generator and Lab. Keep going through all eight work packages. Preserve other contributors' changes and follow the current session's instructions for commits and publication.

## Establish the starting point

1. Read the repository instructions, README, `docs/library.md` and the full roadmap. Check the working tree, fetch the latest main and inspect changes since `d16af79`. Reconcile work already shipped with the roadmap. Verify it in the active code paths before marking it complete.
2. Install the locked dependencies with `npm ci`. Start from the first unfinished acceptance criterion. Keep a compact checklist by package ID in the roadmap as work lands. Record implementation and verification separately, with commit references, evidence and remaining gaps.
3. Reproduce the baseline in section 1 and instrument package 01. Use seeds 7, 23 and 71. Record the camera, time, weather, renderer, actual pixel dimensions, hardware, cache state and commit. Lock these for comparisons. Capture a neutral view as well as a mood view. Preserve the baseline images before changing the generator.

The following commands give the first exterior and interior pair on a machine with Chrome. The Lab stores temporary captures in `.pictures`. If needed, use the browser setup described in the README.

```bash
npm run lab -- lab_picture '{"name":"zuraldi-before-out","design":"zuraldi-inn-tavern","recipe":{"seed":7},"time":"overcast","scene":{"wet":0.7},"camera":{"bearing":36,"lift":14},"width":1600,"height":900}'
npm run lab -- lab_picture '{"name":"zuraldi-before-in","design":"zuraldi-inn-tavern","recipe":{"seed":7},"time":"overcast","scene":{"wet":0.7},"inside":{"room":0},"width":1600,"height":900}'
```

Check that the chosen room shows the activity area. Record any adjusted camera once and reuse it for both versions. Add street, threshold, tabletop and reverse views. Inspect the actual images with `lab_sheet`. Include separate captures of the visible desktop and phone interface because the director hides it.

## Build in this order

**Milestone 1 — A complete Zuraldi cider house.** Prototype packages 05 and 07 after 01. Implement the shared edit identities in 03 before integrating 05. Use the existing `zuraldi-inn-tavern` and `zuraldi-baserri` profiles. Connect the lane, portal, floor, casks, table, glass, shutters and light. Walk from the street into the room and turn back. Show the same building in a cosy miniature treatment and a realistic street treatment. Export a textured GLB, inspect its material references and reload it in an independent viewer. Compare neutral daylight, rain and clearing weather. Fix any visible disconnect between outside and inside.

**Milestone 2 — Prove the rules generalize.** Apply the same systems to `frostgard-inn-tavern` and `grukmar-goblin-inn-tavern`. Follow the specific scene briefs. Keep different regional layouts, silhouettes, construction methods, vegetation and room uses. Implement 02, finish 03–04 and integrate 05–06. On `house-cottage` and `zuraldi-house-cottage`, stretch a supported wing, change the roof, paint one face, draw a path through a wall, walk through the resulting gate, undo, redo, save and reload. Test canceled edits, invalid joins and slow worker responses. Preserve room access, selection and paint on untouched surfaces.

**Milestone 3 — Roll out and verify.** Complete 07 and 08 across all ten regional kits. Include common homes, shops, landmarks and the less visible parts of buildings. Review the rear, underside, stairs and service spaces. Check the cathedral for a functional nave and the smithy for a usable forge. Compare whole streets in grayscale and in color. Reject repeated layouts disguised by palette changes. Validate 16- and 40-house villages, doorway transitions, native performance, memory recovery and the packaged library.

### Lighting across the three milestones

Read [the house lighting plan](House-Lighting-Plan.md) alongside packages 01, 07 and 08. Follow the [step-by-step implementation guide](House-Lighting-Implementation.md) and update its evidence table as each step lands. Implement G0–G2 on the cider house and synthetic controls, then G3 across the regional and village routes. Run G6 for every profile proposed for release. G4 and G5 are optional experiments with separate cost and visual gates. Keep their switches off by default. Record the effective rendering path in every capture and leave missing native evidence pending.

## Implementation rules

- Treat the three lead scenes as test fixtures. Put design decisions in validated YAML profiles and shared procedural rules. Avoid branches keyed to a showcase seed, camera, lighting setup or preset ID. Keep the two generator paths compatible. Build on existing roof junctions, shape chemistry, craft helpers, weather, room lighting, workers and caches.
- Make the region recognizable from the silhouette and the occupation recognizable from the room. Keep every hero prop believable at arm's length. Add irregularity to exposed edges while preserving bearing surfaces, attachment points, drainage, clearance and collision. Cluster repairs by construction history. Tie moss to moisture, shade and substrate. Tie polish to traffic, soot to heat and stains to real runoff. Keep swept areas and sheltered surfaces distinct.
- Use deterministic feature IDs and separate random streams. Keep durable age and repair history independent of live weather. Carry changes through normalized recipes, workers, cache keys, picking, undo, sharing, GLB and walk mode. Test old recipes and share links. Regenerate tracked configuration with `npm run generate:config` when its sources change.
- Keep source modules focused and configuration separate. Use the repository's error handling and log actionable failures without repeated per-frame messages. Give each new visible feature a working route through the Lab and the appropriate library API. Keep diagnostic overlays optional.
- Measure grass visibility, distant masonry, shadows, cold builds and room entry before and after each relevant optimization. Preserve visual fidelity at a fixed resolution. Treat triangle counts, draw calls, CPU generation, GPU time and input latency as separate measurements.

## Evidence required before claiming completion

Run focused tests during each change. For the integrated release run `npm run verify`, `npm run test:every` and `npm run pack:check`. Apply the visual rubric and release gates in the roadmap. Inspect matching before/after images and moving-camera transitions. Reject floating props, clipped cloth, detached beams, repeated stains, light leaks, blocked routes and visible LOD gaps. Fix the shared cause and rerun the failing case.

Report changed files, commits, before/after sheets, measured results, commands with outcomes and any unresolved issues. Label software rendering, emulation and missing hardware explicitly. Keep unavailable native WebGPU, phone or user checks pending and provide exact reproduction steps. Continue independent implementation and verification while those checks remain open. If interrupted, record the next concrete change, its files and failing fixture so another session can resume.
