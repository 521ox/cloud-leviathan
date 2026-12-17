"""Owner-approved second study. Centimetres, facing -Y until assembly."""

import random
from math import atan2, copysign, cos, exp, hypot, pi, sin, tau
import bpy as b
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree
from shape import v, groups

b.ops.wm.read_factory_settings(use_empty=True)
s = b.context.scene
random.seed(18)
section = "head"


def mat(name, c, m=0, r=0.54, n=0):
    a = b.data.materials.new(name)
    a.use_nodes = True
    t = a.node_tree
    p = t.nodes.get("Principled BSDF")
    p.inputs["Metallic"].default_value = m
    p.inputs["Roughness"].default_value = r
    col = tuple((i / 255) ** 2.2 for i in bytes.fromhex(c)) + (1,)
    p.inputs[0].default_value = col
    if n:
        tex = t.nodes.new("ShaderNodeTexCoord")
        noise = t.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = n
        noise.inputs["Detail"].default_value = 4
        t.links.new(tex.outputs["Object"], noise.inputs[0])
        ramp = t.nodes.new("ShaderNodeValToRGB")
        e = ramp.color_ramp.elements
        e[0].position = 0.25
        e[1].position = 0.78
        e[0].color = tuple(x * 0.48 for x in col)
        e[1].color = tuple(x * 1.65 for x in col)
        t.links.new(noise.outputs[0], ramp.inputs[0])
        t.links.new(ramp.outputs[0], p.inputs[0])
        bump = t.nodes.new("ShaderNodeBump")
        bump.inputs["Distance"].default_value = 0.036
        bump.inputs["Strength"].default_value = 0.36
        t.links.new(noise.outputs[0], bump.inputs["Height"])
        t.links.new(bump.outputs[0], p.inputs["Normal"])
    return a


nav = mat("storm wool", "193454", 0, 0.74, 2)
lap = mat("indigo", "305373", 0, 0.7, 2)
gold = mat("brass", "e5ae58", 0.74, 0.31, 1.4)
trim = mat("braid", "c29351", 0.35, 0.51, 3)
boot = mat("oiled hide", "392322", 0, 0.39, 1.6)
tan = mat("saddle", "80432a", 0, 0.48, 1)
pants = mat("drill", "746e61", 0, 0.74, 2)
skin = mat("weathered", "bc7858", 0, 0.58, 3)
hair = mat("iron", "403737", 0, 0.64, 4)
grey = mat("salt", "948578")
black = mat("coal", "15171c")
red = mat("oxblood", "922f26", 0, 0.66, 2)
iv = mat("linen", "dfc7a1")
sea = mat("enamel", "209694", 0.32, 0.23)
white = mat("white", "e7d5c2")
dark = mat("felt", "162233", 0, 0.7, 3)


def finish(o, m, sub=0, th=0):
    o["panel"] = section
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = True
    if sub:
        o.modifiers.new("tailor", "SUBSURF").render_levels = sub
    if th:
        o.modifiers.new("hem", "SOLIDIFY").thickness = th
    return o


def mesh(m, vs, fs, sub=0, th=0):
    d = b.data.meshes.new(m.name)
    d.from_pydata(vs, [], fs)
    d.update()
    o = b.data.objects.new(m.name, d)
    s.collection.objects.link(o)
    return finish(o, m, sub, th)


def ball(m, q, r):
    b.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, location=q)
    o = b.context.object
    o.scale = r
    return finish(o, m)


def line(m, ps, r, loop=False):
    if section == "head" and r < 0.06:
        return
    if section == "head":
        ps = ps[::4] + ([ps[-1]] if len(ps) % 4 != 1 else [])
    d = b.data.curves.new("cord", "CURVE")
    d.dimensions = "3D"
    d.bevel_depth = r
    d.bevel_resolution = 0
    c = d.splines.new("POLY")
    c.points.add(len(ps) - 1)
    for i, p in enumerate(ps):
        c.points[i].co = (*p[:3], 1)
        c.points[i].radius = p[3] if len(p) > 3 else 1
    c.use_cyclic_u = loop
    o = b.data.objects.new("cord", d)
    s.collection.objects.link(o)
    d.materials.append(m)
    o["panel"] = section


def cloth(m, rows, loop=True, sub=2, th=0.24):
    n = len(rows[0])
    return mesh(
        m,
        sum(rows, []),
        [
            (j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i)
            for j in range(len(rows) - 1)
            for i in range(n if loop else n - 1)
        ],
        sub,
        th,
    )


def tube(m, prof, fold=0):
    rows = []
    for z, x, y, w, d in prof:
        row = []
        for i in range(48):
            a = tau * i / 48
            u = fold * (0.38 * sin(5 * a + z * 0.29) + 0.28 * cos(8 * a - z * 0.32) + 0.28 * sin(a * 3 + z))
            row.append((x + (w + u) * sin(a), y - (d + u) * cos(a), z + fold * 0.8 * sin(a * 2 + z * 0.4)))
        rows.append(row)
    cloth(m, rows)
    return rows


def circle(m, x, y, z, r, t):
    line(m, [(x + r * sin(i * tau / 64), y, z + r * cos(i * tau / 64)) for i in range(64)], t, True)


def piece(g, keep, fn, m):
    fs = [f for f in groups[g] if all(keep(*v[i]) for i in f)]
    ids = sorted({i for f in fs for i in f})
    idx = {i: j for j, i in enumerate(ids)}
    vs = [fn(*v[i]) for i in ids]
    fs = [[idx[i] for i in f] for f in fs]
    mesh(m, vs, fs, 2)
    return BVHTree.FromPolygons(vs, fs)


def neck(x, y, z):
    if y < -13 and 171 < z < 174:
        z += 0.235 * exp(-(((abs(x) - 3.18) / 1.12) ** 4) - ((z - 172.4) / 0.57) ** 2)
    t = max(0, min(1, (159 - z) / 4))
    return x * (1 - 0.49 * t), y * (1 - 0.32 * t), z - 0.7 * t


head = piece("body", lambda x, y, z: z > 146 and abs(x) < 19, neck, skin)
face_mesh = b.data.objects[skin.name].data
pigment = face_mesh.color_attributes.new(name="weathering", type="FLOAT_COLOR", domain="POINT")
for p, c in zip(face_mesh.vertices, pigment.data):
    x, y, z = p.co
    x = abs(x)
    chin = (
        min(1, max(0, (163.1 + 0.115 * x * x - z) * 1.4))
        * min(1, max(0, (z - 159.6) * 1.7))
        * min(1, max(0, (-y - 8) * 0.52))
    )
    lips = exp(-(((z - 164.65) / 0.53) ** 2) - (x / 2.7) ** 4) if y < -13 else 0
    sun = exp(-(((z - 169.1) / 1.9) ** 2)) * max(0, min(1, (-y - 9) / 4))
    chin *= 0.90
    c.color = (
        0.385 - 0.39 * chin + 0.066 * sun,
        0.156 - 0.152 * chin - 0.074 * lips - 0.019 * sun,
        0.085 - 0.078 * chin - 0.027 * lips - 0.008 * sun,
        1,
    )
tree = skin.node_tree
attr = tree.nodes.new("ShaderNodeVertexColor")
attr.layer_name = "weathering"
tree.links.new(attr.outputs[0], tree.nodes["Principled BSDF"].inputs[0])
noise = tree.nodes.new("ShaderNodeTexNoise")
noise.inputs["Scale"].default_value = 1.4
noise.inputs["Detail"].default_value = 5
tree.links.new(tree.nodes["Texture Coordinate"].outputs["Object"], noise.inputs[0])
mix = tree.nodes.new("ShaderNodeMixRGB")
mix.blend_type = "OVERLAY"
mix.inputs[0].default_value = 0.31
tree.links.new(attr.outputs[0], mix.inputs[1])
tree.links.new(noise.outputs[0], mix.inputs[2])
tree.links.new(mix.outputs[0], tree.nodes["Principled BSDF"].inputs[0])
matte = tree.nodes.new("ShaderNodeMapRange")
matte.inputs["To Min"].default_value = 0.51
matte.inputs["To Max"].default_value = 0.85
tree.links.new(noise.outputs[0], matte.inputs[0])
tree.links.new(matte.outputs[0], tree.nodes["Principled BSDF"].inputs["Roughness"])
iris = mat("smoke hazel", "594d34", 0, 0.26)
limb = mat("limbus", "201d19", 0, 0.28)
grey = mat("pewter", "655951", 0, 0.8)
for a in [hair, nav, lap, red]:
    a.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0.19
for a in [nav, lap, red]:
    ramp = a.node_tree.nodes.get("Color Ramp").color_ramp
    for e in ramp.elements:
        e.color = tuple(x * (0.47 if a == nav else 0.63) for x in e.color[:3]) + (1,)


def fy(x, z):
    p = head.ray_cast((x, -34, z), (0, 1, 0))[0]
    return p.y if p else -14


def stroke(m, x1, z1, x2, z2, bow, width, off=0.08):
    ps = []
    for i in range(17):
        t = i / 16
        x = x1 + (x2 - x1) * t
        z = z1 + (z2 - z1) * t + bow * sin(pi * t)
        ps.append((x, fy(x, z) - off, z, 0.06 + sin(pi * t) ** 0.55))
    line(m, ps, width)


for e in red.node_tree.nodes["Color Ramp"].color_ramp.elements:
    e.color = (0.195 if e.position < 0.4 else 0.263, 0.017, 0.013, 1)
red.node_tree.nodes["Principled BSDF"].inputs["Sheen Weight"].default_value = 0.18
ash = mat("smoke", "554a44", 0, 0.78)
umber = mat("umber", "302927", 0, 0.77)


def lock(path, w):
    a, b1, c, d = map(V, path)
    ps = []
    for j in range(19):
        t = j / 18
        u = 1 - t
        p = u**3 * a + 3 * u * u * t * b1 + 3 * u * t * t * c + t**3 * d
        ps.append((*p, (0.7 + 0.5 * sin(pi * t)) * u**0.6))
    line(hair, ps, w)
    for j in range(4):
        phi = random.random() * tau
        line(
            random.choice([ash, grey, hair, umber]),
            [(x + w * r * 0.94 * sin(phi), y + w * r * 0.94 * cos(phi), z, r) for x, y, z, r in ps],
            0.022 + w * 0.039,
        )


for side in [-1, 1]:
    x = side * 3.12
    ball(white, (x, -13.36, 172.16), (1.38, 1.38, 1.31))
    ball(limb, (x, -14.655, 172.08), (0.55, 0.115, 0.55))
    ball(iris, (x, -14.69, 172.08), (0.49, 0.12, 0.49))
    ball(black, (x, -14.79, 172.08), (0.255, 0.06, 0.26))
    ball(white, (x - 0.14, -14.853, 172.27), (0.08,) * 3)
    stroke(hair, side * 1.04, 173.69, side * 5.61, 173.88, 0.47, 0.24)
    for i in range(30):
        a = random.uniform(1.16, 5)
        stroke(
            hair if i % 5 else grey,
            side * a,
            173.53 + 0.49 * sin((a - 1) * 0.69),
            side * (a + 0.66),
            173.98 + 0.51 * sin(a * 0.69),
            0.1,
            0.045,
            0.19,
        )
    for i in range(75):
        t = random.random()
        stroke(
            hair if i % 6 else grey,
            side * (0.05 + t * 2),
            166.46 - 0.55 * t + random.uniform(-0.18, 0.14),
            side * (0.36 + t * 2.93),
            165.51 - 1.34 * t + random.uniform(-0.19, 0.17),
            0.12,
            0.061,
            0.065,
        )
    # Thin the study's subpixel whiskers while retaining its seeded lock placement.
    for i in range(670):
        t = random.random()
        x = side * (0.01 + 5.85 * t)
        z = 162.75 + 4.2 * t * t + random.uniform(-1.65, 0.72)
        end = max(160.52, z - random.uniform(0.38, 1.13))
        if i % 7 == 0:
            stroke(hair if i % 5 else grey, x, z, x * 0.96, end, 0.046, 0.061, 0.012)
    ball(hair, (side * 6.41, -5.25, 174.9), (1.95, 5.3, 3.34))
    for i in range(36):
        t = random.random()
        y = -11 + 7 * t
        h = side
        lock(
            [
                (h * 6, y - 2.3, 179),
                (h * 8.8, y - 0.7, 175),
                (h * (7.9 + t), y + 2, 172),
                (h * (7.1 + t), y + 1.4 + 3 * t, 168 + 5 * t + random.uniform(-1, 1)),
            ],
            random.uniform(0.24, 0.65),
        )
    for i in range(22):
        t = random.random()
        h = side
        y = -4 + 6 * t
        lock(
            [
                (h * 6, y - 2, 179),
                (h * 9, y, 171),
                (h * (6 + 2 * t), y + 4, 166),
                (h * (5.4 + t + random.random()), y + 1.8, 160.8 + random.random() * 4),
            ],
            random.uniform(0.52, 1.15),
        )
ball(umber, (0, 0.7, 171), (7.6, 5.05, 8.1))
for i in range(85):
    a = random.uniform(0.12, pi - 0.12)
    x = cos(a)
    y = sin(a)
    k = random.uniform(-1.3, 1.7)
    lock(
        [
            (7 * x, 4 * y, 178),
            (10 * x + 3, 8 * y, 172),
            (6.7 * x - 3, 7.8 * y, 166 + k),
            (6 * x + k, 4.8 * y, 160 + random.uniform(0, 3.8) + abs(x)),
        ],
        random.uniform(0.47, 1.24),
    )
for i in range(45):
    x = random.uniform(-6, 6)
    y = 6.6 - 0.048 * x * x
    k = random.uniform(-0.75, 0.75)
    lock(
        [
            (x - 2, y - 2, 178),
            (x + 4, y + 1, 174 + k),
            (x - 1, y + 1.2, 169 + k),
            (x - 2 + k, y - 0.35, 165 + 3 * k),
        ],
        random.uniform(0.26, 0.72),
    )
for j in range(16):
    x = -6 + j * 0.68
    y = 6.7 - 0.054 * x * x
    k = random.uniform(-1, 1)
    lock(
        [
            (x - 2, y - 1, 178),
            (x - 1, y + 2.15, 173 + k),
            (x + 5, y + 1.74, 170 + k),
            (x + 2.1, y + 0.37, 166 + 2 * k),
        ],
        random.uniform(0.3, 0.78),
    )


def trouser(x, y, z):
    a = atan2(y + 3, abs(x) - 15)
    f = exp(-(((z - 55) / 14) ** 2))
    u = f * (1.1 + 0.95 * sin(z * 1.2 + 2 * sin(a * 2) + 0.17 * x)) + 0.47 * sin(6 * a + z * 0.13)
    return x * 1.036 + u * cos(a) * copysign(1, x) * min(1, abs(x) / 5), y * 1.05 + u * sin(a), z


section = "legs"
piece("helper-tights", lambda x, y, z: 36 < z < 111 and abs(x) < 28, trouser, pants)


def glove(x, y, z):
    d = abs(x) - 50
    l = z - 116
    return (
        copysign(32 + 0.85 * d + 0.5 * l, x),
        -11 + 0.7 * (y + 20.7) - 0.58 * l,
        98 - 0.5 * d + 0.7 * l + 0.59 * (y + 20.7),
    )


section = "arms"
piece("body", lambda x, y, z: abs(x) > 38 and y < -12 and z < 123, glove, boot)
for h in [-1, 1]:
    section = "arms"

    def part(m, p, f=0):
        return tube(m, [(z, h * x, y, w, d) for z, x, y, w, d in p], f)

    part(
        boot,
        [
            (95, 32, -11.7, 2.45, 2.9),
            (98, 32, -11, 3.4, 3.65),
            (99, 32, -10, 4.7, 5.1),
            (99.5, 32, -10, 6.18, 6.97),
            (101, 32, -9.5, 6.17, 6.8),
            (104, 32, -8, 5.7, 6.3),
        ],
        0.18,
    )
    section = "legs"
    part(
        black,
        [
            (0.2, 20, -7, 0.01, 0.01),
            (0.2, 20, -7, 6, 14),
            (0.4, 20, -7, 6.6, 14.8),
            (2.4, 20, -7, 6.7, 14.8),
            (2.7, 20, -7, 6.3, 14.6),
        ],
    )
    leather = mat("patina", "55342b", 0, 0.48, 0.72)
    leather.node_tree.links.new(
        leather.node_tree.nodes["Noise Texture"].outputs[0],
        leather.node_tree.nodes["Principled BSDF"].inputs["Roughness"],
    )
    for e in leather.node_tree.nodes["Color Ramp"].color_ramp.elements:
        e.color = (0.061, 0.021, 0.016, 1) if e.position < 0.4 else (0.105, 0.037, 0.023, 1)
    folds = [
        [(h * 20 + w * sin(tau * i / 80), y - d * cos(tau * i / 80), z) for i in range(80)]
        for z, y, w, d in [
            (2, -7, 6.3, 14.5),
            (4, -7, 6.36, 14.45),
            (6.5, -6, 6, 13.4),
            (7.6, -5, 5.85, 11.8),
            (8.8, -3.5, 5.6, 9),
            (9.6, -2, 5.43, 7.48),
        ]
    ]
    for j in range(55):
        z = 10 + j * 0.37
        row = []
        for i in range(80):
            a = tau * i / 80
            t = z + 0.86 * sin(2 * a + z * 0.19) + 0.68 * cos(3 * a - z * 0.31)
            u = sum(
                amp * exp(-(((t - center) / width) ** 2))
                for amp, center, width in [
                    (1, 11, 0.87),
                    (0.92, 13, 0.53),
                    (1.22, 16.6, 0.98),
                    (0.94, 19, 0.68),
                    (0.85, 21.5, 0.87),
                    (0.6, 24, 1.25),
                ]
            )
            r = 5.41 + 0.158 * max(0, z - 18) + u * 0.86
            row.append(
                (
                    h * (20 - 0.16 * max(0, z - 18)) + r * sin(a),
                    -1 + min(1, (z - 14) * 0.09) - (r + 0.95) * cos(a),
                    z,
                )
            )
        folds.append(row)
    folds.extend(
        [
            [(h * x + w * sin(tau * i / 80), -d * cos(tau * i / 80), z) for i in range(80)]
            for z, x, w, d in [
                (34, 17.7, 7.78, 8.64),
                (39, 17.6, 8.6, 9.26),
                (41, 17.6, 8.84, 9.46),
                (41.4, 17.6, 8.75, 9.36),
                (41.4, 17.6, 6.6, 7.1),
            ]
        ]
    )
    cloth(leather, folds, True, 1, 0.16)
    for z, x, y, w, d, m in [
        (40, 17.6, 0, 9.3, 9.9, leather),
        (14, 20, -1, 6.36, 7.54, leather),
        (99, 32, -10, 6.2, 7, boot),
        (103, 32, -8, 6.9, 7.8, red),
    ]:
        if z < 50:
            a = part(m, [(z + k, x, y, w, d) for k in [0, 0.12, 1.42, 1.6]])
            line(trim, a[-1], 0.095, True)
            ball(gold, (h * x, y - d, z + 0.81), (0.62, 0.24, 0.59))
            continue
        section = "arms"
        a = part(
            m,
            [
                (z, x, y, w, d),
                (z + 0.3, x, y, w, d),
                (z + 4, x, y, w + 0.27, d + 0.24),
                (z + 4.2, x, y, w + 0.3, d + 0.3),
            ],
        )
        line(trim, a[-1], 0.2, True)
    part(
        nav,
        [
            (104, 32, -8, 6, 7),
            (108, 32, -7, 6.5, 7),
            (114, 32, -5, 7.5, 7.8),
            (117, 31, -4, 7.7, 7.6),
            (119, 31, -3, 6.8, 7),
            (121, 31, -3, 8.4, 8.3),
            (124, 30, -2, 7, 7),
            (128, 29, -1, 8, 8),
            (141, 24, -1, 9.3, 10),
            (149, 21, -1, 8.4, 9),
            (153, 19, -1, 6, 7),
            (154, 18, -1, 1, 1),
        ],
        0.79,
    )
    part(
        nav,
        [
            (106, 32, -6.1, 6.9, 7.7),
            (107.5, 32, -6.1, 7.91, 8.95),
            (109, 32, -6.1, 7.91, 8.95),
            (112, 32, -6.1, 7.91, 8.95),
            (113, 32, -6, 7.9, 8.9),
            (114, 32, -5, 7, 7.6),
        ],
    )
    for z in [107.5, 109, 112]:
        line(trim, part(trim, [(z, 32, -6.1, 7.96, 9.02), (z + 0.6, 32, -6.1, 7.96, 9.02)])[0], 0.25, True)
    # Underarm gusset fills the inside of the sleeve as it turns overhead.
    section = "yoke"
    ball(nav, (h * 20, -1.1, 145.5), (8.65, 8.85, 7.2))
    section = "caps"

    def shoulder(a, r):
        x = 10.7 * r * cos(a)
        y = 9.6 * r * sin(a)
        return (h * (19 + x), y - 1, 155.3 - 3.85 * r * r - 0.166 * x)

    ep = [[shoulder(tau * j / 80, r) for j in range(80)] for r in [0.001, 0.23, 0.55, 0.78, 0.92, 1, 1.015]]
    cloth(lap, ep, True, 2, -1.14 * h)
    for r in [0.88, 1]:
        line(trim, [shoulder(tau * j / 80, r) for j in range(80)], 0.24 if r == 1 else 0.115, True)
    for j in range(15):
        a = (j - 7) * 0.174
        line(
            trim, [shoulder(a + 0.046 * sin(pi * k / 12), 0.885 + 0.117 * k / 12) for k in range(13)], 0.119
        )
coat = [
    (48, 32, 25, 0.96),
    (52, 32, 25, 0.92),
    (73, 28, 21, 0.72),
    (92, 24, 18, 0.47),
    (107, 20, 15, 0.15),
    (115, 19, 15, 0.08),
    (125, 20, 16, 0.12),
    (136, 24, 17, 0.22),
    (145, 25, 15, 0.38),
    (151, 21, 12, 0.47),
    (155, 10, 9, 0.42),
]
rows = []
for z, w, d, g in coat:
    row = []
    for i in range(97):
        a = g + (tau - 2 * g) * i / 96
        f = (0.6 + max(0, 100 - z) * 0.038) * (
            0.66 * sin(10 * a + z * 0.042) + 0.39 * cos(17 * a - z * 0.028)
        )
        row.append(
            (
                (w + f) * sin(a),
                -2 - (d + f) * cos(a),
                z + (max(0, 90 - z) * 0.17 * cos(a) + 0.54 * sin(5 * a)),
            )
        )
    rows.append(row)


def wrinkle(o):
    m = o.modifiers.new("compression", "DISPLACE")
    t = b.data.textures.new("wool creasing", type="CLOUDS")
    t.noise_scale = 1
    t.noise_depth = 1
    m.texture = t
    m.strength = 1.25
    m.texture_coords = "OBJECT"
    b.ops.object.empty_add()
    ref = b.context.object
    ref.scale = (11, 8, 1.86)
    ref.rotation_euler.y = 0.31
    m.texture_coords_object = ref


section = "mantle"
coatobj = cloth(nav, rows, False, 2, 0.68)
wrinkle(coatobj)
for obj in list(s.objects):
    if obj.type == "MESH" and obj.active_material == nav and len(obj.data.vertices) == 576:
        wrinkle(obj)
# Seat the finished wool, including displacement, inside each epaulette shell.
for obj in list(s.objects):
    if obj.type != "MESH" or obj.active_material != nav or not obj.modifiers.get("compression"):
        continue
    obj.modifiers["tailor"].levels = 2
    b.context.view_layer.update()
    d = b.data.meshes.new_from_object(obj.evaluated_get(b.context.evaluated_depsgraph_get()))
    for p in d.vertices:
        x, y, z = p.co
        u = abs(x) - 19
        r = hypot(u / 10.7, (y + 1) / 9.6)
        if r < 1.025:
            roof = 155.3 - 3.85 * r * r - 0.166 * u
            p.co.z = min(z, roof - 0.72)
    obj.modifiers.clear()
    obj.data = d
    d.update()
for j in [0, -1]:
    line(trim, [r[j] for r in rows[:6]], 0.22)
line(trim, rows[0], 0.34)
section = "torso"
cloth(
    tan,
    [
        [(x, -d + 0.018 * x * x, z) for x in range(-10, 11, 2)]
        for z, d in [(101, 16), (115, 16), (139, 17), (152, 12)]
    ],
    False,
)
for h in [-1, 1]:
    strips = []
    for z, l, r, y, d in [
        (115, 3, 3.7, -17.7, -17.6),
        (130, 4.4, 11, -19.3, -17.3),
        (142, 5.6, 17, -18.1, -14.6),
        (145, 6, 14, -17.6, -15.4),
        (149, 7, 18, -16.5, -12.4),
        (154, 9, 10, -12.9, -12.4),
    ]:
        strips.append(
            [
                (h * (l + (r - l) * t), y + (d - y) * t - 0.4 * sin(pi * t), z)
                for t in [i / 16 for i in range(17)]
            ]
        )
    cloth(lap, strips, False, 0, 0.48 * h)
    line(trim, [r[-2] for r in strips], 0.176)
    for z in [116, 123, 130, 137]:
        x = (z - 115) * 0.31 + 5
        y = -17.3 - 0.055 * (z - 115)
        ball(gold, (h * x, y, z), (1.27, 0.77, 1.27))
for z, w, d, m in [(106, 21.6, 16.8, boot)]:
    a = tube(
        m,
        [
            (z, 0, -2, w, d),
            (z + 0.4, 0, -2, w, d),
            (z + 6, 0, -2, w + 0.4, d + 0.4),
            (z + 6.5, 0, -2, w + 0.4, d + 0.4),
        ],
        0.34,
    )
    line(trim, a[0], 0.23, True)
    line(trim, a[-1], 0.23, True)
tube(
    red,
    [
        (149, 0, -3, 10, 10),
        (152, 0, -3, 12, 12),
        (157, 0, -3, 11.7, 11.9),
        (158, 0, -3, 11.4, 11.5),
        (158.4, 0, -3, 10.5, 11),
        (157.7, 0, -3, 7, 7.8),
        (156, 0, -3, 5, 6),
    ],
    0.43,
)


def silk(z, w, d, tilt):
    return [
        (
            w * t,
            -d + 2.2 * t * t + 0.31 * cos(10 * t + z * 0.25) + 0.13 * sin(17 * t - z * 0.32),
            z + t * tilt + 0.32 * sin(4 * t + z * 0.22),
        )
        for t in [i / 18 for i in range(-18, 19)]
    ]


cloth(
    red,
    [
        silk(*p)
        for p in [
            (142, 3, 18.5, 0),
            (146, 4, 18, 1),
            (150, 6, 17, 1.8),
            (153, 7, 16, 1.3),
            (155, 8, 15.9, 1),
            (156, 8, 15, 0.5),
            (156.6, 7.8, 14.7, 0.4),
            (156.1, 7, 11, 0.2),
        ]
    ],
    False,
    2,
    0.48,
)
for j in range(3):
    rows = []
    for k in range(10):
        u = k / 9
        row = []
        for i in range(49):
            t = i / 24 - 1
            x = (6.1 + j * 0.86) * t
            z = 147.6 + j * 2.95 + u * 4.2 + (-1) ** j * t * 1.13 + 0.5 * t * t + 0.31 * sin(6 * t + j)
            y = (
                -18.85
                + j * 0.78
                + 3.3 * t * t
                - 0.48 * sin(pi * u)
                + 0.22 * cos(t * 11 + u * 1.6 + j)
                + 3.6 * u**6
                + 3 * t**6
            )
            row.append((x, y, z))
        rows.append([(x, y, z - max(0, t - 5) * 0.53 - u**6 * 0.92) for x, y, z in row for t in [abs(x)]])
    cloth(red, rows, False, 2, 0.18)
line(gold, [(-5, -18.9, 106), (5, -18.9, 106), (5, -18.9, 112), (-5, -18.9, 112)], 0.66, True)
line(gold, [(0, -19, 109), (6, -19, 109)], 0.39)


def gauge(x, y, z):
    ball(boot, (x, y + 1, z), (6.3, 2, 6.3))
    ball(iv, (x, y - 0.79, z), (5, 0.52, 5))
    circle(gold, x, y - 1, z, 5.32, 0.81)
    circle(black, x, y - 1.26, z, 4.42, 0.17)
    for i in range(25):
        a = (i - 12) * 0.19
        line(
            black if i < 21 else red,
            [(x + k * sin(a), y - 1.39, z + k * cos(a)) for k in [3 if i % 4 == 0 else 3.6, 4.15]],
            0.108,
        )
    line(red, [(x - 1, y - 1.49, z - 1), (x + 2.7, y - 1.49, z + 2.6)], 0.2)
    ball(gold, (x, y - 1.72, z), (0.66, 0.3, 0.66))


gauge(0, -20, 141)
for j in range(2):
    line(
        tan if j == 0 else gold,
        [(4 + i * 0.42, -20.5 + 0.0065 * i * i, 137 - 12 * sin(pi * i / 22) - i * 0.4) for i in range(23)],
        0.46 - j * 0.24,
    )
ball(gold, (13.24, -17.34, 128.2), (1.07, 0.75, 1.07))
line(boot, [(13.24, -17.3, 128.2), (13.24, -12.5, 128.2)], 0.77)
for mod in coatobj.modifiers:
    if mod.type == "SUBSURF":
        mod.levels = mod.render_levels
b.context.view_layer.update()
surf = BVHTree.FromObject(coatobj, b.context.evaluated_depsgraph_get())


def fit(x, z, lift=0.16):
    return (x, surf.ray_cast((x, 50, z), (0, -1, 0))[0].y + lift, z)


def ring(r, dy):
    return [fit(r * sin(tau * j / 96), 137 + r * cos(tau * j / 96), dy) for j in range(96)]


cloth(dark, [ring(r, 0.08) for r in [0.004] + [i * 0.25 for i in range(1, 33)]], True, 1, -0.31)
line(trim, ring(7.55, 0.18), 0.218, True)
for i in range(8):
    a = i * pi / 4
    dist = 7.2 if i % 2 == 0 else 5.25
    cloth(
        trim,
        [
            [
                fit(
                    r * sin(a) + u * cos(a),
                    137 + r * cos(a) - u * sin(a),
                    0.22 + 0.41 * (1 - abs(q)) * (1 - j / 20),
                )
                for q in [-1, 0, 1]
                for u in [q * (1 - j / 20) * 1.39]
            ]
            for j in range(21)
            for r in [dist * j / 20]
        ],
        False,
        0,
        0.16,
    )
ball(sea, fit(0, 137, 0.43), (1.4, 0.51, 1.4))
section = "head"
ball(dark, (0, -5.6, 181.6), (11.1, 13.3, 7.1))
rows = []
for t in [0, 0.22, 0.46, 0.72, 0.92, 1]:
    row = []
    for i in range(144):
        a = tau * i / 144
        u = (1 + cos(3 * a)) * 0.5
        r = 9 + t * (4 + 10 * u**1.6) + 3 * sin(pi * t) * (1 - u)
        row.append(
            (
                r * sin(a),
                -5 - (r + 2) * cos(a),
                176 + (0.9 + 9 * (1 - u)) * t * t + 1.3 * sin(a) - 1.3 * sin(t * pi),
            )
        )
    rows.append(row)
cloth(dark, rows, True, 2, 0.67)
line(trim, rows[-1], 0.46, True)
line(tan, rows[-2], 0.25, True)
for j in range(3):
    ball([red, gold, sea][j], (10.7 + j * 0.43, -15, 182), (3 - j * 0.79, 1.4, 3 - j * 0.79))
