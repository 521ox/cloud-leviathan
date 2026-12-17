"""Freeze the approved centimetre sculpt, then bake its own shaders in Cycles."""

import sys
from pathlib import Path
import bpy
import bmesh
from mathutils import Matrix
from math import pi, sin

here = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(here))
sys.path.insert(1, str(here.parent))
out = here.parents[1] / "bakes" / "captain"
out.mkdir(parents=True, exist_ok=True)


def select(items):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in items:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = items[0]


def receiver():
    import costume as c

    scene = bpy.context.scene
    items = [o for o in scene.objects if o.type in {"CURVE", "MESH"}]
    for obj in items:
        if obj.type == "CURVE":
            continue
        mat = obj.active_material
        if "tailor" in obj.modifiers:
            obj.modifiers["tailor"].levels = min(1, obj.modifiers["tailor"].render_levels)
        if obj == c.coatobj:
            budget = 5400
        elif mat == c.skin:
            budget = 8500
        elif mat == c.pants or obj["panel"] == "arms" and len(obj.data.vertices) > 1200:
            budget = 3400
        elif len(obj.data.vertices) > 1800:
            budget = 1800
        elif obj["panel"] == "torso" and mat == c.trim:
            budget = 240
        else:
            budget = 520 if len(obj.data.vertices) > 260 else 110
        attr = obj.modifiers.new("Silhouette", "DECIMATE")
        attr.ratio = min(
            1,
            budget
            / max(
                1,
                len(obj.data.polygons)
                * 2
                * (4 if "tailor" in obj.modifiers else 1)
                * (2 if "hem" in obj.modifiers else 1),
            ),
        )
    select(items)
    bpy.ops.object.convert(target="MESH")
    items = list(bpy.context.selected_objects)
    for obj in items:
        mesh = obj.data
        obj.vertex_groups.new(name=obj["panel"]).add(range(len(mesh.vertices)), 1, "REPLACE")
        for layer in list(mesh.uv_layers):
            mesh.uv_layers.remove(layer)
        if obj.active_material not in {c.skin, c.pants} and (
            max(obj.dimensions) < 15 or obj.name.startswith("cord")
        ):
            obj.vertex_groups.new(name="notions").add(range(len(mesh.vertices)), 1, "REPLACE")
    # Small braid, rivets and locks share one fabric sample per finish. Packing
    # thousands of their subpixel charts would spend most of the atlas on gutters.
    samples = list(dict.fromkeys(obj.active_material for obj in items if "notions" in obj.vertex_groups))
    for i, mat in enumerate(samples):
        bpy.ops.mesh.primitive_plane_add(size=5, location=(300 + i * 10, 0, 0))
        tile = bpy.context.object
        tile.data.materials.append(mat)
        tile.vertex_groups.new(name="swatch").add(range(4), 1, "REPLACE")
        items.append(tile)
    select(items)
    bpy.ops.object.join()
    body = bpy.context.object
    body.name = "SoundingMaster"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    mesh = body.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    print("Navigator triangles", len(mesh.polygons), flush=True)
    # Larger skin islands reserve close-up density on the same atlas.
    head = body.vertex_groups["head"].index
    small = body.vertex_groups["notions"].index
    tile = body.vertex_groups["swatch"].index

    def member(p, g):
        return any(v.group == g for v in p.groups)

    for p in mesh.vertices:
        if member(p, head):
            p.co *= 2.4
    bpy.context.tool_settings.mesh_select_mode = (True, False, False)
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="DESELECT")
    bpy.ops.object.mode_set(mode="OBJECT")
    for p in mesh.vertices:
        p.select = not (member(p, small) or member(p, tile))
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.smart_project(
        angle_limit=1.25,
        island_margin=0.0027,
        margin_method="FRACTION",
        rotate_method="AXIS_ALIGNED",
        scale_to_bounds=False,
    )
    bpy.ops.object.mode_set(mode="OBJECT")
    for p in mesh.vertices:
        if member(p, head):
            p.co /= 2.4
    uv = mesh.uv_layers.active.data
    shared = []
    for poly in mesh.polygons:
        vert = mesh.vertices[poly.vertices[0]]
        if member(vert, tile) or member(vert, small):
            i = samples.index(mesh.materials[poly.material_index])
            x = (i + 0.5) / len(samples)
            for j in poly.loop_indices:
                p = mesh.vertices[mesh.loops[j].vertex_index].co
                if member(vert, tile):
                    uv[j].uv = (x + (p.x - 300 - i * 10) * 0.005, 0.019 + p.y * 0.005)
                else:
                    uv[j].uv = (-1, -1)
                    shared.append((j, (x + 0.004 * sin(p.x + p.z), 0.019 + 0.004 * sin(p.y - p.z))))
        else:
            for j in poly.loop_indices:
                uv[j].uv.y = 0.041 + 0.959 * uv[j].uv.y
    mesh.update()
    return body, shared


def bake(body, shared):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.render.use_persistent_data = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.world = bpy.data.worlds.new("Workshop")
    scene.world.light_settings.distance = 3
    for slot, kind in [
        ("albedo", "EMIT"),
        ("roughness", "ROUGHNESS"),
        ("normal", "NORMAL"),
        ("metallic", "EMIT"),
        ("ao", "AO"),
    ]:
        image = bpy.data.images.new(slot, width=2048, height=2048, float_buffer=True, alpha=False)
        image.colorspace_settings.name = "sRGB" if slot == "albedo" else "Non-Color"
        for mat in set(body.data.materials):
            tree = mat.node_tree
            shader = tree.nodes["Principled BSDF"]
            output = tree.nodes["Material Output"].inputs[0]
            target = tree.nodes.new("ShaderNodeTexImage")
            target.image = image
            tree.nodes.active = target
            if kind == "EMIT":
                emit = tree.nodes.new("ShaderNodeEmission")
                src = shader.inputs["Base Color" if slot == "albedo" else "Metallic"]
                if src.is_linked:
                    tree.links.new(src.links[0].from_socket, emit.inputs[0])
                elif slot == "albedo":
                    emit.inputs[0].default_value = src.default_value
                else:
                    emit.inputs[0].default_value = (src.default_value,) * 3 + (1,)
                tree.links.new(emit.outputs[0], output)
            else:
                tree.links.new(shader.outputs[0], output)
        scene.cycles.samples = 8 if kind == "AO" else 1
        print("Navigator bake", slot, flush=True)
        bpy.ops.object.bake(type=kind, margin=5, margin_type="EXTEND", normal_space="TANGENT")
        image.filepath_raw = str(out / f"captain_{slot}.png")
        image.file_format = "PNG"
        image.save()
        bpy.data.images.remove(image)
    for j, value in shared:
        body.data.uv_layers.active.data[j].uv = value
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bmesh.ops.delete(bm, geom=[p for p in bm.verts if p.co.x > 250], context="VERTS")
    bm.to_mesh(body.data)
    bm.free()
    for name in ("swatch", "notions"):
        body.vertex_groups.remove(body.vertex_groups[name])
    body.data.materials.clear()
    body.data.materials.append(bpy.data.materials.new("captain"))
    for attr in list(body.data.color_attributes):
        body.data.color_attributes.remove(attr)
    body.data.transform(Matrix.Rotation(pi, 4, "Z") @ Matrix.Scale(0.01, 4))
    scene.render.use_persistent_data = False
    bpy.ops.wm.save_as_mainfile(filepath=str(out / "tailored.blend"), compress=True)


if "--rig-only" in sys.argv:
    bpy.ops.wm.open_mainfile(filepath=str(out / "tailored.blend"), use_scripts=False)
else:
    bake(*receiver())
import captain_rig

captain_rig.export(out)
