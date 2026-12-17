"""Bind the baked navigator and sample in-place performances for glTF NLA export."""

from math import atan2, cos, pi, sin, sqrt, tau

import bpy
from mathutils import Euler, Quaternion, Vector


# Armature space: X starboard, Y forward, Z up. All positions are metres.
SIDES = ((-1, "l"), (1, "r"))


def skeleton():
    yield "hips", None, (0, 0, 0.934), (0, 0, 1.08)
    yield "spine", "hips", (0, 0, 1.08), (0, 0, 1.26)
    yield "chest", "spine", (0, 0, 1.26), (0, 0, 1.5)
    yield "head", "chest", (0, 0, 1.516), (0, 0, 1.79)
    yield "coat_tails", "hips", (0, -0.04, 1.035), (0, -0.06, 0.78)
    for s, side in SIDES:
        hip = (s * 0.098, 0.025, 0.934)
        knee = (s * 0.16, 0.028, 0.533)
        ankle = (s * 0.2, 0.01, 0.139)
        shoulder = (s * 0.209, 0.014, 1.464)
        elbow = (s * 0.301, 0.027, 1.218)
        wrist = (s * 0.32, 0.11, 0.98)
        yield "leg_" + side, "hips", hip, knee
        yield "shin_" + side, "leg_" + side, knee, ankle
        yield "foot_" + side, "shin_" + side, ankle, (s * 0.2, 0.197, 0.04)
        yield "shoulder_" + side, "chest", (s * 0.054, 0, 1.437), shoulder
        yield "cap_" + side, "shoulder_" + side, shoulder, (s * 0.27, 0.014, 1.49)
        yield "arm_" + side, "shoulder_" + side, shoulder, elbow
        yield "forearm_" + side, "arm_" + side, elbow, wrist
        yield "hand_" + side, "forearm_" + side, wrist, (s * 0.318, 0.133, 0.887)
        yield "fingers_" + side, "hand_" + side, (s * 0.318, 0.133, 0.887), (s * 0.315, 0.13, 0.79)
        yield "grip_" + side, "hand_" + side, (s * 0.277, 0.133, 0.892), (s * 0.277, 0.133, 0.912)
        yield "hem_" + side, "coat_tails", (s * 0.13, -0.06, 0.78), (s * 0.17, -0.1, 0.51)
        yield "skirt_" + side, "hips", (s * 0.205, -0.018, 1.035), (s * 0.24, 0.08, 0.57)


def smooth(a, b, x):
    u = min(1, max(0, (x - a) / (b - a)))
    return u * u * (3 - 2 * u)


def weights(part, p):
    x, y, z = p
    side = "l" if x < 0 else "r"
    if part == "head":
        yield "head", 1
        return
    if part == "caps":
        yield "cap_" + side, 1
        return
    if part == "yoke":
        yield "shoulder_" + side, 1
        return
    if part == "legs":
        if z > 0.79:
            # Blend across the continuous gusset rather than splitting at X=0.
            leg = (1 - smooth(0.805, 0.98, z)) * smooth(0.0, 0.075, abs(x) + max(0, 0.89 - z))
            yield "leg_" + side, leg
            yield "hips", 1 - leg
            return
        chain = [("foot_" + side, 0.09, 0.185), ("shin_" + side, 0.455, 0.61)]
        top = "leg_" + side
    elif part == "arms":
        chain = [
            ("fingers_" + side, 0.855, 0.905),
            ("hand_" + side, 0.943, 0.996),
            ("forearm_" + side, 1.15, 1.29),
            ("arm_" + side, 1.396, 1.5),
        ]
        top = "shoulder_" + side
    elif part == "mantle" and z < 1.075:
        waist = smooth(0.89, 1.077, z)
        # The front flies open at the thigh but falls back into the shared
        # train below the knee; avoid pulling opposite edges of a single panel.
        front = smooth(-0.195, 0.16, y) * (0.38 + 0.62 * smooth(0.47, 0.885, z))
        hem = 1 - smooth(0.695, 0.855, z)
        for name, w in [
            ("hips", waist),
            ("skirt_" + side, (1 - waist) * front),
            ("coat_tails", (1 - waist) * (1 - front) * (1 - hem)),
            ("hem_l", (1 - waist) * (1 - front) * hem * (1 - smooth(-0.125, 0.125, x))),
            ("hem_r", (1 - waist) * (1 - front) * hem * smooth(-0.125, 0.125, x)),
        ]:
            if w:
                yield name, w
        return
    else:
        # Keep the gauge, hands of the dial and separate luminous glass rigid together.
        chain = [("hips", 1.126, 1.165), ("spine", 1.165, 1.238)]
        top = "chest"
    for i, (name, a, b) in enumerate(chain):
        if z < b:
            t = smooth(a, b, z)
            yield name, 1 - t
            if t:
                yield chain[i + 1][0] if i + 1 < len(chain) else top, t
            return
    yield top, 1


def bind(obj, arm):
    obj.parent = arm
    groups = {bone.name: obj.vertex_groups.new(name=bone.name) for bone in arm.data.bones}
    for v in obj.data.vertices:
        panel = obj.vertex_groups[v.groups[0].group].name
        if panel == "legs":
            # Tuck the trouser waistband inside the belted doublet.
            tuck = smooth(0.80, 0.98, v.co.z)
            v.co.x *= 1 - 0.09 * tuck
            v.co.y *= 1 - 0.29 * tuck
        for name, value in weights(panel, v.co):
            groups[name].add([v.index], value, "REPLACE")
    obj.modifiers.new("Navigator", "ARMATURE").object = arm


def turn(pitch=0, roll=0, yaw=0):
    return Euler((pitch, roll, yaw)).to_quaternion()


def aim(rest, direction):
    # Swing in the sagittal plane first to keep twist stable past vertical on Ride.
    pitch = atan2(direction.y, -direction.z) - atan2(rest.y, -rest.z)
    q = turn(pitch)
    return (q @ rest).rotation_difference(direction) @ q


def solve(a, b, target, pole):
    """Two segment reach from the joint origin; the pole chooses the bend plane."""
    axis = target.normalized()
    d = min(target.length, a.length + b.length - 0.0002)
    along = (a.length_squared - b.length_squared + d * d) / (2 * d)
    normal = (pole - axis * pole.dot(axis)).normalized()
    elbow = axis * along + normal * sqrt(max(0, a.length_squared - along * along))
    return aim(a, elbow), aim(b, axis * d - elbow)


def foot_path(phase, stride, run):
    # Forward travel cancels the player's displacement during support. At toe off
    # and heel strike, roll the ankle about the actual ends of the boot sole.
    stance = 0.269 if run else 0.4
    reach = stance * stride / 2
    if phase < stance:
        u = phase / stance
        pitch = (0.1 if run else 0.24) * (1 - smooth(0, 0.36, u)) - (0.78 if run else 0.61) * smooth(
            0.56, 1, u
        )
        forward = reach - phase * stride
        lift = 0
    else:
        u = (phase - stance) / (1 - stance)
        # Hermite recovery matches ground velocity at both ends of the swing.
        forward = reach * (2 * smooth(0, 1, u) - 1) - stride * (1 - stance) * u * (1 - u) * (1 - 2 * u)
        pitch = -(0.78 if run else 0.61) + (0.88 if run else 0.85) * smooth(0.21, 0.88, u)
        lift = (0.247 if run else 0.092) * sin(pi * u) ** 2 * (1 + 0.46 * cos(pi * u))
        # Cushion the last third of the return so the knee extends progressively
        # rather than snapping to its reach limit just before heel strike.
        lift += (0.127 if run else 0.071) * smooth(0.5, 0.8, u) * (1 - smooth(0.81, 1, u))
    radius = -0.078 if pitch >= 0 else 0.218
    return (
        forward + radius * (1 - cos(pitch)) - 0.139 * sin(pitch),
        0.139 * cos(pitch) - radius * sin(pitch) + lift,
        pitch,
    )


def performance(clip, t, seconds, bones):
    """Return hips displacement and armature-space rotations relative to bind."""
    p = tau * t
    run = clip == "Run"
    moving = run or clip == "Walk"
    ride = clip == "Ride"
    jump = clip == "Jump"
    air = sin(pi * t) if jump else 0
    landing = smooth(0.76, 1, t) if jump else 0
    breath = sin(p)
    if moving:
        contact = 0.1345 if run else 0.2
        weight = cos(p - tau * contact)
        drive = cos(p + 0.19)
        bounce = -cos(2 * p - 1.2)
        offset = Vector(
            (
                -(0.027 if run else 0.043) * weight,
                0,
                (-0.086 + 0.042 * bounce) if run else (-0.052 + 0.031 * bounce),
            )
        )
        yaw = -(0.185 if run else 0.14) * drive
        roll = -0.057 * weight
        lean = (-0.253 if run else -0.103) + 0.028 * bounce
        flare = (0.42 if run else 0.29) + 0.07 * sin(2 * p - 0.8)
    elif ride:
        offset = Vector((0.013 * breath, -0.048 + 0.01 * cos(p), 0.008))
        yaw, roll, lean, flare = 0.05 * breath, 0.022 * cos(p), -0.055, 0.58 + 0.057 * breath
    elif jump:
        offset = Vector((0.026 * air, 0, -0.042 * (1 - air) - 0.037 * landing))
        yaw, roll, lean, flare = -0.14 * air, 0.06 * air, -0.16 - 0.21 * landing, 0.18 + 0.27 * air
    else:
        offset = Vector((0.031 * breath, 0.005 * cos(p), -0.009 + 0.004 * sin(2 * p)))
        yaw, roll, lean, flare = (
            0.032 * breath,
            0.028 * breath,
            -0.025 + 0.018 * breath,
            0.06 + 0.023 * cos(p),
        )

    q = {
        "hips": turn(0.18 * lean, roll, yaw),
        "spine": turn(0.65 * lean, -0.25 * roll, -0.23 * yaw),
        "chest": turn(lean, -0.79 * roll, -1.08 * yaw),
        "head": turn(
            0.22 * lean + 0.014 * sin(2 * p),
            -0.19 * roll,
            0.025 * breath if moving else 0.092 * sin(p - 0.6),
        ),
        "coat_tails": turn(-flare, 0.6 * roll, yaw * 0.55),
    }
    origin = bones["hips"].head_local + offset

    def joint(name):
        bone = bones[name]
        if not bone.parent:
            return origin
        parent = bone.parent
        return joint(parent.name) + q[parent.name] @ (bone.head_local - parent.head_local)

    for s, side in SIDES:
        leg, shin, foot = ("leg_" + side, "shin_" + side, "foot_" + side)
        shoulder, arm, forearm, hand = (
            "shoulder_" + side,
            "arm_" + side,
            "forearm_" + side,
            "hand_" + side,
        )
        phase = (t + (0.5 if s > 0 else 0)) % 1
        q["hem_" + side] = turn(
            -1.12 * flare + 0.05 * sin(2 * p + s * 0.8), -s * 0.045, yaw * 0.55 + 0.03 * sin(p + s)
        )
        x = s * (0.089 if moving else 0.16)
        forward, height, pitch = 0, 0.139, 0
        if moving:
            forward, height, pitch = foot_path(phase, seconds * (5.7 if run else 2.8), run)
        elif ride:
            forward, height, pitch = -0.37 + s * 0.085 + 0.045 * breath, 0.323 + s * 0.059, -0.54
        elif jump:
            forward, height, pitch = -0.241 * s * air, 0.139 + (0.276 - 0.074 * s) * air, -0.61 * air
        goal = Vector((x, forward, height)) - joint(leg)
        thigh = bones[leg].tail_local - bones[leg].head_local
        calf = bones[shin].tail_local - bones[shin].head_local
        q[leg], q[shin] = solve(thigh, calf, goal, Vector((0.07 * s, 1, 0)))
        q[foot] = turn(pitch)
        thigh_dir = q[leg] @ thigh
        sweep = atan2(thigh_dir.y, -thigh_dir.z)
        # Open about the side seam rather than pulling a single rigid tail
        # through the knee. The shared back chain supplies the delayed lift.
        open_angle = min(0.65, max(0, sweep) * 0.56 + 0.32 * flare)
        q["skirt_" + side] = turn(0.34 * max(0, sweep), -s * 0.13 * flare, yaw * 0.75 - s * open_angle)

        if ride:
            q[shoulder] = turn(0, -s * 0.32, -yaw)
            upper = bones[arm].tail_local - bones[arm].head_local
            lower = bones[forearm].tail_local - bones[forearm].head_local
            q[hand] = turn(pi, 0, -s * pi / 2)
            palm = bones["grip_" + side].head_local - bones[hand].head_local
            wrist = Vector((s * 0.228, 0, 2.06)) - q[hand] @ palm
            q[arm], q[forearm] = solve(upper, lower, wrist - joint(arm), Vector((s, -0.65, 0)))
        else:
            shrug = 0.025 * breath
            if moving:
                swing = s * drive * (0.82 if run else 0.49) - (0.33 if run else 0.115)
                bend = (0.97 if run else 0.252) + 0.118 * s * sin(p + 0.7)
                shrug = 0.056 * s * sin(p)
            elif jump:
                swing = -0.16 + 0.64 * s * air + 0.54 * sin(2 * pi * t)
                bend = 0.39 + 0.43 * air
                shrug = 0.24 * air
            else:
                swing = -0.051 + 0.044 * sin(p + 0.6 * s)
                bend = 0.079 + 0.028 * cos(p)
            q[shoulder] = turn(lean, -s * shrug, -1.34 * yaw)
            # During passing, clear the lifted skirt with the backswing glove.
            clearance = (0.145 if run else 0.095) * sin(p)**4 if moving else 0
            q[arm] = turn(swing, -s * (0.046 + 0.31 * air + clearance), -0.8 * yaw)
            q[forearm] = turn(swing + bend, -s * (0.069 + 0.22 * air + clearance), s * 0.13 - yaw)
            q[hand] = q[forearm] @ turn(-0.09 + 0.04 * breath)
        q["cap_" + side] = q[shoulder] @ turn(-1.43, -s * 0.17) if ride else q[shoulder]
        q["grip_" + side] = q[hand]
        q["fingers_" + side] = q[hand] @ turn(0, s * (1.32 if ride else 0.24 if run else 0.105))
    return offset, q


def rig(root, body):
    data = bpy.data.armatures.new("Navigator")
    arm = bpy.data.objects.new("Navigator", data)
    bpy.context.collection.objects.link(arm)
    arm.parent = root
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    for name, parent, head, tail in skeleton():
        bone = data.edit_bones.new(name)
        bone.head, bone.tail = head, tail
        if parent:
            bone.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    bind(body, arm)

    scene = bpy.context.scene
    fps = scene.render.fps / scene.render.fps_base
    anim = arm.animation_data_create()
    rest = {b.name: b.matrix_local.to_quaternion() for b in data.bones}
    for clip, duration in [("Idle", 4), ("Walk", 2 / 3), ("Run", 0.5), ("Jump", 0.7), ("Ride", 2.5)]:
        frames = round(duration * fps)
        action = bpy.data.actions.new(clip)
        anim.action = action
        previous = {}
        for i in range(frames + 1):
            offset, q = performance(clip, i / frames, frames / fps, data.bones)
            pelvis = arm.pose.bones["hips"]
            pelvis.location = rest["hips"].inverted() @ offset
            pelvis.keyframe_insert("location", frame=i, group="hips")
            for bone in arm.pose.bones:
                name = bone.name
                parent = q[bone.parent.name] if bone.parent else Quaternion()
                if name.startswith("cap_"):
                    # The raised deltoid rolls the shoulder board toward the chest.
                    shift = Vector((0, 0.028, 0)) if clip == "Ride" else Vector()
                    bone.location = rest[name].inverted() @ shift
                    bone.keyframe_insert("location", frame=i, group=name)
                rotation = rest[name].inverted() @ parent.inverted() @ q[name] @ rest[name]
                if name in previous and previous[name].dot(rotation) < 0:
                    rotation.negate()
                previous[name] = rotation
                bone.rotation_quaternion = rotation
                bone.keyframe_insert("rotation_quaternion", frame=i, group=name)
        anim.action = None
        track = anim.nla_tracks.new()
        track.name = clip
        strip = track.strips.new(clip, 0, action)
        strip.extrapolation = "NOTHING"
        track.mute = True
    for bone in arm.pose.bones:
        bone.matrix_basis.identity()
    bpy.context.view_layer.update()
    return arm


def export(out):
    scene = bpy.context.scene
    scene.render.fps = 30
    root = bpy.data.objects.new("captain", None)
    scene.collection.objects.link(root)
    body = bpy.data.objects["SoundingMaster"]
    arm = rig(root, body)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in (root, arm, body):
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(out / "captain.glb"),
        export_format="GLB",
        use_selection=True,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_yup=True,
    )
