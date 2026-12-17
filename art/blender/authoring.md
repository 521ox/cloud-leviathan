# Blender scene authoring contract

Each domain exports `build(w)` in `art/blender/<domain>.py`. Author every point in metres in the game's right-handed world (X right, Y up, bow at -Z). `workshop.py` converts to Blender internally. Model in the bind pose. All positions including nested pivots are **absolute** within one prefab, not relative. Distinct top-level groups can overlap, and are separated for baking. For smaller helper shapes compose in your own module. The following are the shared calls:

```python
root = w.group('deck')                       # returns a group handle
hinge = w.group('door', (0, 1, 0), root)    # name, position=(0,0,0), parent=None
obj = w.mesh('collar', verts, faces, 'bronze', hinge, bevel=.015)
w.cut(obj, cutter_verts, cutter_faces)      # apply an exact Boolean to the raw object before modifiers
w.box('slab', center, size, 'slate', root, bevel=.025)
w.beam('timber', a, b, width, depth, 'wood', root, bevel=.015)
w.pipe('supply', points, radius, 'bronze', root, sides=10, bevel=.008)
w.ring('wheel', center, axis, major_radius, tube_radius, 'gold', root, segments=32, sides=8, bevel=.004)
w.oval('scar', center, radii, 'hide', root, segments=16, rows=10, relief=.06)
```

- Every mesh constructor returns a raw bpy object; `parent` is required (group handle). `w.mesh` accepts lists of triples and polygon index lists; close your solids. `w.pipe` supports a scalar radius or one per control point. `w.beam` uses the projected global Y as depth direction unless vertical. `w.oval` is axis-aligned with full radii, not diameters. `w.ring` axis is its normal. Tube and ring defaults: 10 sides, 32 ring segments; oval defaults 16 segments, 10 latitude divisions.
- Common optional mesh keyword arguments: `bevel=.012` (hard surface in metres), `relief=0` (positive selects organic Catmull-Clark + 3D Displace instead), `smooth=False`, `density=1.0` (relative UV density), `atlas=None` (default is domain; specify only when agreed), `bone=None` (rigid bone name or a function `(x,y,z) -> {bone_name: weight}`), `tint=None` (linear RGB multiplier triple, default white). Organic surfaces are smoothed automatically. Give hard surfaces intentional Boolean details with `w.cut`; shared pipeline applies Bevel and Subdivision to hard surfaces and real high-to-low Cycles bakes. Batch repeated components into a single mesh per finish/pivot when practical. Groups are exported as named empties, meshes batched per pivot and atlas. No separate bpy export or bake in the art modules.
- Standard finishes: `stone`, `slate`, `bronze`, `gold`, `iron`, `turquoise`, `cloth`, `bark`, `rock`, `lichen`, `paving`, `leaf`, `wood`, `copper`, `steel`, `ivory`, `hide`, `shell`, `heart`, `red`, `leather`, `navy`, `jade`, `glass`, `ember`, `obsidian`, `skin`, `hair`, `linen`, `moss`, `verdigris`. Tint for variations. All finishes are authored in Blender. Package contract: `public/models/{domain}-lod{0,1,2}.glb` as read by the existing engine.
