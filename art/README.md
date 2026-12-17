# Cloud Leviathan art pipeline

Blender owns six model libraries: the creature and its animation rig (`leviathan`), the deck and machinery (`fortress`), the [independent navigator](blender/navigator/README.md) (`captain`), the engine chamber (`core`), the three reusable island sizes (`islands`) and the Starfall landmark (`starfall`). Delivery models use metres. See [the workshop contract](blender/authoring.md) for environment geometry and pivot conventions.

## Rebuild from source

Run from the project root with Python 3, Node.js 24, `npm ci` and Blender 4.5 LTS. Set `BLENDER_BIN` to the Blender executable if it is not on `PATH`.

```sh
npm run assets
npm test
npm run build
npm run preview
```

- `npm run assets -- --device CPU` uses CPU Cycles instead of OptiX. Each domain builds in a separate background Blender process with factory settings and a nonzero Python error exit code.
- `npm run assets -- --domain fortress` builds an individual library. Repeat `--domain` to select several. `npm run assets:compress` accepts the same domain selection and skips Blender, reusing raw meshes and bakes.
- `art/blender/` owns geometry, modifiers, rig and procedural materials. `art/bakes/<domain>/` contains the editable high-poly scene, UV-mapped delivery mesh and projected PNG channels per atlas. Rebuilding overwrites those outputs. Edit Python rather than generated files to make changes reproducible.
- Prefabs are separated spatially during projection. After the Cycles pass, the assembly step restores bind positions, actor pivots and socket coordinates. The creature rig and its four NLA tracks are applied to the delivery meshes, not the high-poly sculpt.
- `npm run assets -- --domain captain` builds the navigator from the approved MPFB2 data and original tailoring. `tailored.blend` stores the unbound receiver for fast motion-only exports. Walk and Run use nominal speeds of 2.8 and 5.7 m/s; the mixer advances them by the actual distance travelled in deck space.
- `art/pipeline/` processes existing meshes and maps. Albedo is sRGB, tangent normals are +Y, and linear occlusion, roughness and metallic are packed into R, G and B. The Starfall foliage reuses a projected leaf master with per-vertex tint. The raw GLBs are intermediates; the runtime consumes `public/models/<domain>-lod{0,1,2}.glb` with Meshopt and KTX2.

## Atlas checks and UV layout

`node --test test/atlas.test.mjs` runs offline on the shipped fortress, core, islands and leviathan GLBs. It decodes LOD0 normal maps and samples texel centres inside the main surfaces, including both faces of the turbine blades. For each reduced LOD it checks the sum of absolute UV triangle areas and compares short triangles spanning over a quarter of a unique atlas against LOD0. This allows authored spans such as the illuminated chest lining. Starfall uses a separate border-preserving reduction and repeated leaf master.

With one UV layer, all maps use the clamped atlas. For a self-contained tiled material, author a repeating UV layer on every piece of its atlas before projection. The workshop appends the unique bake as UV1. Supply tileable `<name>_albedo.png` and `<name>_normal.png` before `assets:compress` for that material; these use UV0 with repeating mip borders. The baked ORM channels use UV1 with clamped borders. Do not mix layouts within a material.

### Fleet deck finishes

`npm run assets -- --domain fortress` also generates the shared `public/deck/*.ktx2` files. Keep these LFS assets together with the three fortress GLBs. When the repeating sheets have not changed, `node art/bake.mjs art/bakes/fortress --masks-only` repacks the three GLBs and just the unique joinery mask. This needs current Blender bakes, including `wear` and `soil`. Rebuild from Blender after changing geometry or UVs.

- `blender/studies.py` assigns finishes to every fortress part, including animated flags, artillery pivots and detachable props. `Foundry.band` wraps a hollow collar around an axis; `Foundry.strap` aligns a strip to its long dimension. Specify both in prefab coordinates. Assembly derives UV0 from bind-space metres, including plank direction, blade pitch and trim lanes. Cycles' unique islands are UV1. The `study_*` materials in each GLB share one UV1 preview set for streaming and offline normal checks.
- `pipeline/deck.mjs` generates repeating sRGB colour and linear relief (tangent XY and roughness) sheets. The trim lanes are brass braid, double-riveted steel, weld and tread. `joinery.ktx2` holds the clamped linear Cycles occlusion, convex wear and local deposit masks in RGB.
- `src/fleet/deck.ts` builds the same TSL materials on both backends. All tiers use the full sheets; low omits the second close-range normal sample. The shelf owns one library across fittings, ships and LOD changes. Stream prepares shadowed and distant programs before replacing previews, including the moving cloth and separate treasure and cable props. If unavailable, actors retain their embedded preview. Run `node --test test/deck.test.mjs test/atlas.test.mjs` for the material and atlas contracts.

### Engine chamber and creature

`npm run assets -- --domain core --domain leviathan --device CPU` rebuilds just these six GLBs. `blender/patina.py` assigns `atlas@finish` names, vertex pigments and repeating UV0 in bind metres. UV1 addresses clamped Cycles masks. Keep mesh names stable across LODs: the live skeleton swaps geometry in place. Rebuild from Blender after assignment or chart changes; `npm run assets:compress -- --domain core --domain leviathan` suffices for changes to `pipeline/skin.mjs`.

- `bulkhead`, `core`, `machinery` and `harness` pack AO, edge wear and deposits in RGB. The GLB occlusion slot carries this mask. Standard previews use its red channel, brushed grain and constant material factors. `DeckLibrary.masked` borrows the resident navy, brass, cast and trim sheets with the object's own mask. The grating uses the tread lane; the lattice uses braid. No separate deck bake is required.
- Scales, horn growth rings and muscle fibres ship as repeating colour and tangent XYZ maps in each GLB. Both LOD0 and LOD1 carry 512 px tiles; the title, default sail camera and deck walk all need LOD1 before any deck download completes. The ventricle and vessels retain the `hide_ventricle` and `ichor` runtime names for pulse and scattering. The printed dial matches the physical 25 calibration marks.
- For a cold preview check, delay `deck/*.ktx2` locally, inspect the first interactive title and launch at distance 115. Release the delay, inspect the horns from the bow and visit the pressure wheel on the upper port gallery. Repeat with `#webgl2`. `node --test test/assets.test.mjs test/atlas.test.mjs` checks all tiers, skin order, masks, tile resolutions and chart integrity.

## Inspect in the game

Open the local preview for the normal sailing camera. **Tab** goes to the deck, **B** opens construction, **E** operates nearby equipment or the hatch, **F** sights the guns and **Q** takes the captain to Starfall from a new voyage.

Click the play surface for pointer lock, **Esc** to release. On foot, use **WASD**, **Shift** to run and **Space** to jump. **F3** or `/?perf=1` enables the diagnostic overlay. It reports wall-clock frame rate and the most recent whole-frame draw calls and triangles, including shadows and post-processing passes.

The first pointer or keyboard gesture unlocks the Web Audio mix. **M** toggles sound. To check a salvo, build another cannon, press **F** to aim and **E** to fire. Each cannon has an independent muzzle, recoil and projectile. Flak requires a blueprint, obtainable on Starfall. Combat continues at 10 Hz in the chamber without drawing the exterior or stepping its Rapier world.

Append `/?study=starfall` to the preview origin for the landmark cameras. This uses the gameplay island, loader and renderer. Use **1–4** to change cameras, drag to orbit, scroll or pinch to zoom, **R** to reset and **H** to hide the interface. **Esc** enters exploration.
