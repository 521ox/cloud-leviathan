"""Bind the baked navigator and sample in-place performances for glTF NLA export."""

from math import atan2, cos, pi, sin, sqrt, tau

import bpy
from mathutils import Euler, Quaternion, Vector


# Armature space: X starboard, Y forward, Z up. All positions are metres.
SIDES = ((-1, 'l'), (1, 'r'))


def skeleton():
    yield 'hips', None, (0,0,.934), (0,0,1.08)
    yield 'spine', 'hips', (0,0,1.08), (0,0,1.26)
    yield 'chest', 'spine', (0,0,1.26), (0,0,1.5)
    yield 'head', 'chest', (0,0,1.516), (0,0,1.79)
    yield 'coat_tails', 'hips', (0,-.085,1.07), (0,-.18,.825)
    for s, side in SIDES:
        hip = (s*.091,0,.934)
        knee = (s*.109,.024,.533)
        ankle = (s*.113,0,.139)
        shoulder = (s*.222,0,1.433)
        elbow = (s*.284,-.012,1.17)
        wrist = (s*.29,.09,.951)
        yield 'leg_'+side, 'hips', hip, knee
        yield 'shin_'+side, 'leg_'+side, knee, ankle
        yield 'foot_'+side, 'shin_'+side, ankle, (s*.116,.197,.04)
        yield 'shoulder_'+side, 'chest', (s*.054,0,1.437), shoulder
        yield 'arm_'+side, 'shoulder_'+side, shoulder, elbow
        yield 'forearm_'+side, 'arm_'+side, elbow, wrist
        yield 'hand_'+side, 'forearm_'+side, wrist, (s*.28,.128,.823)
        yield 'hem_'+side, 'coat_tails', (s*.13,-.18,.825), (s*.17,-.25,.58)


def smooth(a, b, x):
    u = min(1, max(0, (x-a)/(b-a)))
    return u*u*(3-2*u)


def weights(part, p):
    x, _, z = p
    side = part[-1]
    if part.startswith('leg_'):
        chain = [('foot_'+side, .113, .18), ('shin_'+side, .467, .596), (part, .862, .996)]
        top = 'hips'
    elif part.startswith('arm_'):
        chain = [('hand_'+side, .91, .991), ('forearm_'+side, 1.104, 1.237),
                 (part, 1.417, 1.54)]
        top = 'shoulder_'+side
    elif part == 'coat_tails':
        chain = [('hem_'+('l' if x < 0 else 'r'), .707, .937), (part, .985, 1.063)]
        top = 'hips'
    else:
        # Keep the gauge, hands of the dial and separate luminous glass rigid together.
        chain = [('hips', 1.082, 1.126), ('spine', 1.126, 1.17), ('chest', 1.51, 1.557)]
        top = 'head'
    for i, (name, a, b) in enumerate(chain):
        if z < b:
            t = smooth(a, b, z)
            yield name, 1-t
            if t:
                yield chain[i+1][0] if i+1 < len(chain) else top, t
            return
    yield top, 1


def bind(root, arm):
    # split_receiver leaves each surface relative to its own authoring pivot.
    # Bake only that local offset, so glTF skin nodes share one bind transform.
    bpy.context.view_layer.update()
    inverse = root.matrix_world.inverted()
    for obj in list(root.children_recursive):
        if obj.type != 'MESH':
            continue
        part = obj.parent.name
        obj.data.transform(inverse @ obj.matrix_world)
        obj.parent = arm
        obj.matrix_parent_inverse.identity()
        obj.matrix_basis.identity()
        groups = {}
        for v in obj.data.vertices:
            for name, value in weights(part, v.co):
                if name not in groups:
                    groups[name] = obj.vertex_groups.new(name=name)
                groups[name].add([v.index], value, 'REPLACE')
        obj.modifiers.new('Navigator', 'ARMATURE').object = arm
    # The named bones now own these pivot names (also used by Three's track binding).
    for obj in list(root.children):
        if obj.type == 'EMPTY' and not obj.children and obj.name in arm.data.bones:
            bpy.data.objects.remove(obj, do_unlink=True)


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
    d = min(target.length, a.length + b.length - .0002)
    along = (a.length_squared - b.length_squared + d*d)/(2*d)
    normal = (pole - axis * pole.dot(axis)).normalized()
    elbow = axis*along + normal*sqrt(max(0, a.length_squared-along*along))
    return aim(a, elbow), aim(b, axis*d-elbow)


def foot_path(phase, stride, run):
    # Forward travel cancels the player's displacement during support. At toe off
    # and heel strike, roll the ankle about the actual ends of the boot sole.
    stance = .269 if run else .4
    reach = stance*stride/2
    if phase < stance:
        u = phase/stance
        pitch = (.1 if run else .24)*(1-smooth(0,.36,u)) - (.78 if run else .61)*smooth(.56,1,u)
        forward = reach - phase*stride
        lift = 0
    else:
        u = (phase-stance)/(1-stance)
        # Hermite recovery matches ground velocity at both ends of the swing.
        forward = reach*(2*smooth(0,1,u)-1) - stride*(1-stance)*u*(1-u)*(1-2*u)
        pitch = -(.78 if run else .61) + (.88 if run else .85)*smooth(.21,.88,u)
        lift = (.247 if run else .092)*sin(pi*u)**2*(1+.46*cos(pi*u))
        # Cushion the last third of the return so the knee extends progressively
        # rather than snapping to its reach limit just before heel strike.
        lift += (.127 if run else .071)*smooth(.5,.8,u)*(1-smooth(.81,1,u))
    radius = -.076 if pitch >= 0 else .217
    return (forward + radius*(1-cos(pitch)) - .139*sin(pitch),
            .139*cos(pitch) - radius*sin(pitch) + lift, pitch)


def performance(clip, t, seconds, bones):
    """Return hips displacement and armature-space rotations relative to bind."""
    p = tau*t
    run = clip == 'Run'
    moving = run or clip == 'Walk'
    ride = clip == 'Ride'
    jump = clip == 'Jump'
    air = sin(pi*t) if jump else 0
    landing = smooth(.76,1,t) if jump else 0
    breath = sin(p)
    if moving:
        contact = .1345 if run else .2
        weight = cos(p-tau*contact)
        drive = cos(p+.19)
        bounce = -cos(2*p-1.2)
        offset = Vector((-(.027 if run else .043)*weight, 0,
                         (-.086+.042*bounce) if run else (-.052+.031*bounce)))
        yaw = -(.185 if run else .14)*drive
        roll = -.057*weight
        lean = (-.253 if run else -.103) + .028*bounce
        flare = (.69 if run else .38) + .1*sin(2*p-.8)
    elif ride:
        offset = Vector((.013*breath,-.048+.01*cos(p),.008))
        yaw, roll, lean, flare = .05*breath, .022*cos(p), -.055, .88+.057*breath
    elif jump:
        offset = Vector((.026*air,0,-.042*(1-air)-.037*landing))
        yaw, roll, lean, flare = -.14*air, .06*air, -.16-.21*landing, .31+.52*air
    else:
        offset = Vector((.031*breath,.005*cos(p),-.009+.004*sin(2*p)))
        yaw, roll, lean, flare = .032*breath, .028*breath, -.025+.018*breath, .06+.023*cos(p)

    q = {'hips': turn(.18*lean,roll,yaw),
         'spine': turn(.65*lean,-.25*roll,-.23*yaw),
         'chest': turn(lean,-.79*roll,-1.08*yaw),
         'head': turn(.22*lean+.014*sin(2*p),-.19*roll,.025*breath if moving else .092*sin(p-.6)),
         'coat_tails': turn(-flare,.6*roll,yaw*.55)}
    origin = bones['hips'].head_local + offset

    def joint(name):
        bone = bones[name]
        if not bone.parent:
            return origin
        parent = bone.parent
        return joint(parent.name) + q[parent.name] @ (bone.head_local-parent.head_local)

    for s, side in SIDES:
        leg, shin, foot = ('leg_'+side, 'shin_'+side, 'foot_'+side)
        shoulder, arm, forearm, hand = ('shoulder_'+side, 'arm_'+side, 'forearm_'+side, 'hand_'+side)
        phase = (t + (.5 if s > 0 else 0)) % 1
        q['hem_'+side] = turn(-1.21*flare+.089*sin(2*p+s*.8),s*.061,yaw+.062*sin(p+s))
        x = s*.113
        forward, height, pitch = 0, .139, 0
        if moving:
            forward, height, pitch = foot_path(phase, seconds*(5.7 if run else 2.8), run)
        elif ride:
            forward, height, pitch = -.37+s*.085+.045*breath, .323+s*.059, -.54
        elif jump:
            forward, height, pitch = -.241*s*air, .139+(.276-.074*s)*air, -.61*air
        goal = Vector((x,forward,height)) - joint(leg)
        thigh = bones[leg].tail_local - bones[leg].head_local
        calf = bones[shin].tail_local - bones[shin].head_local
        q[leg], q[shin] = solve(thigh, calf, goal, Vector((.07*s,1,0)))
        q[foot] = turn(pitch)

        if ride:
            q[shoulder] = turn(0,-s*.32,-yaw)
            upper = bones[arm].tail_local - bones[arm].head_local
            lower = bones[hand].tail_local - bones[forearm].head_local
            grip = Vector((s*.292,0,2.06)) - joint(arm)
            q[arm], q[forearm] = solve(upper, lower, grip, Vector((s,-.65,0)))
            q[hand] = q[forearm]
        else:
            shrug = .025*breath
            if moving:
                swing = s*drive*(.82 if run else .49) - (.33 if run else .115)
                bend = (.97 if run else .252) + .118*s*sin(p+.7)
                shrug = .056*s*sin(p)
            elif jump:
                swing = -.16+.64*s*air+.54*sin(2*pi*t)
                bend = .39+.43*air
                shrug = .24*air
            else:
                swing = -.051+.044*sin(p+.6*s)
                bend = .079+.028*cos(p)
            q[shoulder] = turn(lean,-s*shrug,-1.34*yaw)
            q[arm] = turn(swing,-s*(.046+.31*air),-.8*yaw)
            q[forearm] = turn(swing+bend,-s*(.069+.22*air),s*.13-yaw)
            q[hand] = q[forearm] @ turn(-.09+.04*breath)
    return offset, q


def rig(root):
    data = bpy.data.armatures.new('Navigator')
    arm = bpy.data.objects.new('Navigator', data)
    bpy.context.collection.objects.link(arm)
    arm.parent = root
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for name, parent, head, tail in skeleton():
        bone = data.edit_bones.new(name)
        bone.head, bone.tail = head, tail
        if parent:
            bone.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    bind(root, arm)

    scene = bpy.context.scene
    fps = scene.render.fps/scene.render.fps_base
    anim = arm.animation_data_create()
    rest = {b.name: b.matrix_local.to_quaternion() for b in data.bones}
    for clip, duration in [('Idle',4), ('Walk',2/3), ('Run',.5), ('Jump',.7), ('Ride',2.5)]:
        frames = round(duration*fps)
        action = bpy.data.actions.new(clip)
        anim.action = action
        previous = {}
        for i in range(frames+1):
            offset, q = performance(clip, i/frames, frames/fps, data.bones)
            pelvis = arm.pose.bones['hips']
            pelvis.location = rest['hips'].inverted() @ offset
            pelvis.keyframe_insert('location', frame=i, group='hips')
            for bone in arm.pose.bones:
                name = bone.name
                parent = q[bone.parent.name] if bone.parent else Quaternion()
                rotation = rest[name].inverted() @ parent.inverted() @ q[name] @ rest[name]
                if name in previous and previous[name].dot(rotation) < 0:
                    rotation.negate()
                previous[name] = rotation
                bone.rotation_quaternion = rotation
                bone.keyframe_insert('rotation_quaternion', frame=i, group=name)
        anim.action = None
        track = anim.nla_tracks.new()
        track.name = clip
        strip = track.strips.new(clip, 0, action)
        strip.extrapolation = 'NOTHING'
        track.mute = True
    for bone in arm.pose.bones:
        bone.matrix_basis.identity()
    bpy.context.view_layer.update()
    return arm
