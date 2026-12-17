"""Starfall Relic — the lee-side maple. Coordinates in metres, Z up."""

from math import cos, sin, tau
from random import Random

import bpy
from mathutils import Vector as V


def _object(name, vertices, faces, growth=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces, shade_flat=False)
    mesh.update()
    if growth:
        grain = mesh.attributes.new(name='Growth', type='FLOAT_VECTOR', domain='POINT')
        grain.data.foreach_set('vector', [c for point in growth for c in point])
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def _loft(batch, path, sides, twist=.15):
    """Transport the ring frame through bends; spiral the flutes independently."""
    verts, faces, growth = batch
    points = [V(p[:3]) for p in path]
    axis = V((0, -1, 0))
    arc = 0
    radius = path[0][3]
    for i, (p, row) in enumerate(zip(points, path)):
        if i:
            arc += (points[i]-points[i-1]).length
        tangent = (points[min(i+1, len(path)-1)] - points[max(i-1, 0)]).normalized()
        if i == 0 and abs(axis.dot(tangent)) > .94:
            axis = V((1, 0, 0))
        cross = tangent.cross(axis).normalized()
        axis = cross.cross(tangent)
        start = len(verts)
        for j in range(sides):
            a = tau*j/sides
            b = a - i*twist
            r = row[3] * (1 + .11*sin(3*b) + .07*cos(2*b+.6))
            if sides >= 12:
                r *= 1 + .14*cos(6*b) + .07*sin(5*b+.4*i)
            # Pinch the exposed heartwood inward between swollen callus lips.
            if sides == 32 and 2 <= i <= 8:
                d = min(j, sides-j) + .47*abs(i-5)
                r *= .32 if d < 1.6 else .66 if d < 2.3 else 1.24 if d < 3.5 else 1
            verts.append(p + r*(axis*cos(a) + cross*sin(a)))
            # A continuous fibre field follows each crooked branch without a UV seam.
            growth.append((radius*cos(a-.25*i*twist), radius*sin(a-.25*i*twist), arc))
            if i:
                k, n = start+j, start+(j+1)%sides
                faces.append((k-sides, n-sides, n, k))
        if not i:
            faces.append(tuple(reversed(range(start, start+sides))))
    faces.append(tuple(range(start, start+sides)))


_SIDE = [(.70,.12), (.95,.19), (.68,.33), (1,.67), (.63,.52), (.61,.73)]
_RIM = [(.5,0), *_SIDE, (.5,1), *((1-u,v) for u,v in reversed(_SIDE))]
_PALETTE = [(.45,.012,.006), (.78,.027,.009), (.98,.068,.014),
            (1,.14,.038), (.94,.23,.042), (1,.49,.065)]


def _leaf(batch, rand, stem, angle, tone):
    verts, faces, colors = batch
    length = rand(.107, .232)
    pitch = rand(-1.31, .75)
    along = V((cos(angle)*cos(pitch), sin(angle)*cos(pitch), sin(pitch)))
    width = V((sin(angle), -cos(angle), 0))
    roll = rand(-1.28, 1.28)
    width = width*cos(roll) + width.cross(along)*sin(roll)
    normal = width.cross(along)
    width *= rand(.78, 1.12)
    curl = rand(-.23, .12)
    base = len(verts)
    light = rand(.72, 1.05)
    for u, v in [(.5,.36), *_RIM]:
        fold = abs(u-.5)*.21 + curl*v*v
        verts.append(stem + length*(width*(u-.5) + along*v + normal*fold))
        colors.append((*[c*light*(.79+.25*v) for c in tone], 1))
    for i in range(len(_RIM)):
        faces.append((base, base+1+i, base+1+(i+1)%len(_RIM)))


def build(wood, foliage):
    rng = Random(7019)
    rand = rng.uniform
    trunk, roots, limbs, forks, twigs = [([], [], []) for _ in range(5)]
    crown = ([], [], [])
    spine = [(-2.57,0,-.21,1.04), (-2.59,0,.12,.93), (-2.72,0,.43,.77),
             (-2.96,.03,.72,.66), (-3.19,.08,.98,.63), (-3.27,.11,1.27,.59),
             (-3.25,.09,1.54,.56), (-3.05,.02,1.83,.57), (-2.8,-.06,2.1,.56),
             (-2.58,-.13,2.39,.53), (-2.56,-.14,2.7,.52), (-2.77,-.08,3.03,.51),
             (-3.21,.03,3.3,.46), (-3.68,.16,3.51,.42), (-4,.22,3.84,.37),
             (-4.07,.17,4.21,.32), (-3.91,.1,4.58,.29), (-3.57,.04,4.93,.26),
             (-3.46,0,5.26,.24), (-3.62,.06,5.59,.21), (-4.07,.14,5.87,.19),
             (-4.44,.13,6.21,.15), (-4.5,.04,6.56,.12), (-4.31,0,6.92,.09),
             (-4.59,.04,7.31,.039)]
    _loft(trunk, spine, 32, .21)

    # Buttresses peel from alternating sides of the bend and split over the rock.
    for i in range(12):
        a = tau*i/12 + rand(-.09,.09)
        out = V((cos(a), sin(a), 0))
        side = V((-sin(a), cos(a), 0))
        reach = rand(2.32,2.79) if i%3 else 2.76
        bend = rand(-.42,.42)
        attach = spine[3+i%5]
        path = [(*attach[:3], .33)]
        for t, z, r in [(.22,.81,.38),(.31,.51,.36),(.46,.34,.27),(.55,.2,.21),
                        (.67,.22,.16),(.76,.27,.13),(.85,.12,.085),(.93,.05,.057),(1,-.08,.013)]:
            p = V((-2.6,0,z*rand(.72,1.18))) + out*t*reach + side*bend*sin(8*t)
            if t < .4:
                p.x += (attach[0]+2.6)*.7
            path.append((*p,r))
        _loft(roots, path, 16)
        for j, sign in [(4,-1),(6,1)]:
            p = V(path[j][:3])
            _loft(limbs, [(*p,.115), (*((p+out*.32+side*.25*sign).xy),.16,.09),
                          (*((p+out*.45+side*.52*sign).xy),.04,.046),
                          (*((p+out*.73+side*.62*sign).xy),-.07,.009)], 8)

    # Each line specifies a fork on the spine, a crooked elbow and a spray centre.
    boughs = [
        (12,(-4.7,-.42,3.03),(-6.28,-.79,3.82)),
        (14,(-5.38,.42,3.62),(-7.27,.19,4.34)),
        (14,(-4.93,1.57,3.87),(-5.67,2.41,4.38)),
        (15,(-4.75,-1.37,4.08),(-5.12,-2.45,4.57)),
        (10,(-1.43,.16,2.81),(-.07,.08,3.72)),
        (10,(-1.65,.73,3.31),(-1.26,1.77,4.12)),
        (11,(-2.05,-1.05,3.19),(-1.14,-1.94,3.75)),
        (16,(-5.11,.11,4.79),(-6.68,-.14,5.38)),
        (17,(-4.61,.96,5.12),(-5.7,1.78,5.84)),
        (17,(-4.2,-.95,5.08),(-5.57,-1.67,5.44)),
        (17,(-2.62,.23,4.87),(-1.32,.41,5.55)),
        (18,(-2.94,-1.14,5.34),(-2.46,-2.41,5.66)),
        (18,(-2.89,1.19,5.21),(-2.41,2.44,5.64)),
        (20,(-4.86,-.48,5.89),(-5.83,-.86,6.54)),
        (21,(-4.78,1,6.15),(-5.12,1.96,6.65)),
        (20,(-3.47,-.77,6.39),(-3.92,-1.59,6.83)),
        (19,(-2.91,.28,6.16),(-2.32,.26,6.78)),
        (22,(-4.98,.04,6.87),(-5.49,.42,7.29)),
        (23,(-3.77,.46,7.05),(-3.61,.96,7.43)),
        (23,(-4.14,-.32,7.31),(-4.55,-.46,7.56)),
    ]
    for index, elbow, target in boughs:
        origin = V(spine[index][:3])
        mid, end = V(elbow), V(target)
        radius = min(.26, spine[index][3]*.68)
        path = []
        for j in range(9):
            p = origin.lerp(mid,j/4) if j <= 4 else mid.lerp(end,(j-4)/4)
            if j%4:
                p += V((rand(-.11,.11),rand(-.15,.15),rand(-.14,.14)))
            path.append((*p, radius*(1-j/9)**1.24+.014))
        _loft(limbs, path, 12)
        for j in range(6):
            a = tau*j/6 + rand(-.44,.44)
            tip = end + V((cos(a)*rand(.38,.72),sin(a)*rand(.36,.68),rand(-.19,.19)))
            tip.z += .14*(tip.x-end.x)
            base = V(path[4+j%4][:3])
            knee = base.lerp(tip,.56) + V((rand(-.13,.13),rand(-.14,.14),-.14))
            _loft(forks, [(*base,.054), (*base.lerp(knee,.5),.042), (*knee,.033),
                          (*knee.lerp(tip,.65),.022), (*tip,.008)], 7)
            shade = rng.choice([0,1,1,2,2,3])
            for k in range(4):
                b = a+k*2.4
                start = knee.lerp(tip, .43+.18*k)
                finish = tip + V((.34*cos(b)-.09,.32*sin(b),rand(-.22,.27)))
                joint = start.lerp(finish,.57) + V((-.055,.025,.08))
                _loft(twigs, [(*start,.018), (*joint,.011), (*finish,.003)], 5)
                for m in range(14):
                    t = (m+rand(0,1))/14
                    stem = start.lerp(joint,2*t) if t < .5 else joint.lerp(finish,2*t-1)
                    tone = 5 if rng.random()<.026 else min(4,max(0,shade+rng.choice([-1,0,0,1])))
                    _leaf(crown, rand, stem, b+m*2.4+rand(-.3,.3), _PALETTE[tone])

    # A winter-bare extension reaches toward the astrolabe beneath the red shelf.
    _loft(limbs, [(-1.43,.16,2.81,.107),(-1.05,.07,2.83,.095),(-.74,-.06,3.04,.08),
                  (-.46,-.13,3.15,.069),(-.12,-.19,3.19,.054),(.29,-.18,3.12,.041),
                  (.52,-.22,3.21,.032),(.86,-.16,3.25,.019),(1.1,-.14,3.46,.003)], 9)
    _loft(forks, [(.29,-.18,3.12,.034),(.58,-.26,3.05,.023),(.82,-.31,3.08,.014),
                  (1.02,-.36,3.03,.003)], 7)
    for name, batch, amount in [('Heart',trunk,.045), ('Clutch',roots,.026),
                                ('Boughs',limbs,.014), ('Forks',forks,.006), ('Sprays',twigs,.002)]:
        wood(_object('Maple · '+name, *batch), amount)
    obj = _object('Maple · Firefall', *crown[:2])
    mesh = obj.data
    uv = mesh.uv_layers.new(name='UVMap')
    layout = [(.5,.36), *_RIM]
    uv.data.foreach_set('uv', [c for loop in mesh.loops for c in layout[loop.vertex_index%len(layout)]])
    col = mesh.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
    col.data.foreach_set('color', [c for rgba in crown[2] for c in rgba])
    foliage(obj)
