"""Starfall Relic: the fractured meridian. All dimensions in metres."""

from math import cos, sin, pi, tau, radians, ceil
from random import Random

import bpy
import bmesh
from mathutils import Vector, Matrix


def _loft(rows, loop=False):
    n = len(rows[0])
    faces = []
    for j in range(len(rows) if loop else len(rows) - 1):
        a, b = j * n, ((j + 1) % len(rows)) * n
        for i in range(n):
            k = (i + 1) % n
            faces.append((a+i, a+k, b+k, b+i))
    if not loop:
        faces.extend((tuple(reversed(range(n))), tuple(range(b, b+n))))
    return [p for row in rows for p in row], faces


def _mesh(name, parts):
    verts, faces = [], []
    for points, polys in parts:
        offset = len(verts)
        faces.extend(tuple(offset+i for i in f) for f in polys)
        verts.extend(points)
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(data)
    bm.free()
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = (2.2, .2, 0)
    return obj


def _carve(obj, cutters):
    tool = _mesh('Chisel', cutters)
    mod = obj.modifiers.new('Stonewright', 'BOOLEAN')
    mod.operation = 'DIFFERENCE'
    mod.solver = 'EXACT'
    mod.object = tool
    with bpy.context.temp_override(object=obj, active_object=obj):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    data = tool.data
    bpy.data.objects.remove(tool, do_unlink=True)
    bpy.data.meshes.remove(data)


def _polar(a, r, z, offset=0):
    return Vector((r*sin(a)+offset*cos(a), -r*cos(a)+offset*sin(a), z))


def _turn(profile, n=8, phase=None):
    if phase is None:
        phase = pi/n
    return _loft([[_polar(phase+tau*i/n, r, z) for i in range(n)] for z, r in profile])


def _rod(p, q, r, n=10, tip=None):
    p, q = Vector(p), Vector(q)
    rot = (q-p).to_track_quat('Z', 'Y')
    return _loft([[c + rot @ _polar(i*tau/n, radius, 0) for i in range(n)]
                  for c, radius in ((p, r), (q, tip if tip is not None else r))])


def _plate(outline, front, back, angle=0):
    return _loft([[_polar(angle, d, z, x) for x, z in outline] for d in (front, back)])


def _arc(center, rot, inner, outer, depth, start=0, end=360):
    n = ceil((end-start)/4)
    closed = end-start == 360
    rows = []
    for i in range(n if closed else n+1):
        a = radians(start+(end-start)*i/n)
        rows.append([center + rot @ Vector((r*cos(a), d, r*sin(a)))
                     for r, d in ((inner,-depth/2), (outer,-depth/2),
                                  (outer,depth/2), (inner,depth/2))])
    return _loft(rows, closed)


def build(emit):
    rng = Random(1729)

    def piece(name, key, bevel, *parts):
        emit(_mesh(name, parts), key, bevel)

    def masonry(name, key, profile, count, bevel):
        obj = _mesh(name, [_turn(profile)])
        for i in range(count):
            a = (i*3 % 8 + .5)*pi/4 + rng.uniform(-.09, .09)
            z, r = profile[-1 if i % 3 else 0]
            size = rng.uniform(.12, .29)
            axis = Vector((rng.uniform(-.6, .6), 1, rng.uniform(-.9, .9))).normalized()
            c = _polar(a, r+.025, z)
            _carve(obj, [_rod(c-axis*.37, c+axis*.37, size, 5, size*.43)])
        emit(obj, key, bevel)

    masonry('Sunken foundation', 'slate', [(0,1.94),(.23,1.91),(.34,1.77)], 6, .043)
    masonry('Offering step', 'stone', [(.32,1.69),(.52,1.67),(.61,1.49)], 5, .034)
    piece('Rebate', 'bronze', .018, _turn([(.59,1.36),(.71,1.36)]))
    base = _mesh('House of eight moons', [_turn([(.69,1.29),(1.15,1.22)])])
    niche = [(-.36,.83),(-.26,.766),(.26,.766),(.36,.83),(.36,.98),(.24,1.055),(-.24,1.055),(-.36,.98)]
    _carve(base, [_plate(niche,1.32,1.025,i*pi/4) for i in range(8)])
    emit(base, 'stone', .022)
    for key, r, depth in [('slate',.137,1.046),('gold',.087,1.099)]:
        piece('Lunar seals', key, .009, *[_rod(_polar(a,1.012,.91), _polar(a,depth,.91),r,8)
                                            for a in (i*pi/4 for i in range(8))])
    masonry('Foot cornice', 'slate', [(1.104,1.2),(1.19,1.36),(1.31,1.35)], 4, .027)
    piece('Bell foot', 'stone', .022, _turn([(1.29,1.12),(1.39,1.1),(1.52,.91),(1.66,.86)],16))

    # Rounded stopped flutes cut through three separately fractured drums.
    flutes = []
    for i in range(16):
        a = i*tau/16
        flutes.append(_loft([[_polar(a, .845-.032*(z-1.6)+r*cos(t*tau/14), z, r*sin(t*tau/14))
                               for t in range(14)] for z,r in
                              [(1.77,.045),(1.83,.114),(1.94,.144),(4.04,.136),(4.16,.105),(4.22,.042)]]))
    piece('Exposed heartstone','slate',.009,_turn([(2.29,.613),(3.9,.572)],32))
    for j, (bottom, top) in enumerate([(1.57,2.49),(2.505,3.72),(3.734,4.45)]):
        def rim(z, seam):
            return [_polar(i*tau/64, .819-.032*(z-1.6), z+.055*sin(i*tau/64*3+seam)+.029*cos(i*tau/64*7))
                    for i in range(64)]
        # Close each uneven bed with triangles to preserve the joint through evaluation.
        verts, faces = _loft([rim(bottom,j),rim(top,j+1)])
        faces = faces[:-2]
        for k,z in enumerate((bottom,top)):
            verts.append((0,0,z))
            faces.extend((64*k+i,64*k+(i+1)%64,128+k) for i in range(64))
        drum = _mesh('Fractured flute', [(verts,faces)])
        _carve(drum, flutes)
        for a, z, size in [[(-.54,2.44,.22),(1.33,2.1,.13)],
                           [(.48,3.63,.26),(-1.4,2.59,.2)],[(1.18,4.2,.23),(-.92,3.78,.15)]][j]:
            _carve(drum, [_rod(_polar(a,.84,z-.21,-.17), _polar(a,.79,z+.21,.2), size, 5, .052)])
        if j == 1:
            fracture = [(-.19,3.86),(-.28,3.48),(-.17,3.34),(-.39,3.14),(-.36,3.02),(-.57,2.85)]
            _carve(drum, [_plate(fracture+[(x+.048,z) for x,z in reversed(fracture)],.91,.435)])
        # Flute axes pass through the radial bed seams, producing sub-micron slivers.
        bm = bmesh.new()
        bm.from_mesh(drum.data)
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.0001)
        bm.to_mesh(drum.data)
        bm.free()
        drum.data.update()
        emit(drum,'stone',.012)

    for z, radius in [(1.67,.922),(4.33,.848)]:
        piece('Bound drum', 'bronze', .014, _turn([(z-.118,radius),(z+.118,radius)],32))
        for h in (-.104,.104):
            piece('Fillet', 'gold', .009, _turn([(z+h-.026,radius+.033),(z+h+.026,radius+.033)],32))
        piece('Clinch bolts','gold',.007,*[_rod(_polar(a,radius-.035,z),_polar(a,radius+.042,z),.059,6)
                                           for a in (i*tau/16 for i in range(16))])
    # A palm-leaf clasp bridges the upper stone joint.
    for i in range(8):
        a = i*pi/4
        piece('Descending palmette','bronze',.012,
              _plate([(-.21,4.29),(-.24,4.03),(-.12,3.9),(-.085,3.62),(0,3.39),(.085,3.62),(.12,3.9),(.24,4.03),(.21,4.29)],.805,.673,a))
        piece('Palm vein','gold',.008,_plate([(-.043,4.24),(-.074,4.04),(0,3.603),(.074,4.04),(.043,4.24)],.844,.783,a))
    piece('Capital throat','slate',.025,_turn([(4.41,.85),(4.57,.95),(4.69,1.195)],16))
    masonry('Abacus','stone',[(4.635,1.2),(4.75,1.39),(4.95,1.39)],6,.028)
    piece('Gilt shadow','gold',.013,_turn([(4.931,1.265),(5.033,1.265)]))
    masonry('Broken table','slate',[(5.012,1.485),(5.17,1.47),(5.26,1.29)],5,.032)
    piece('Trunnion seat','bronze',.021,_turn([(5.23,.68),(5.35,.61),(5.51,.365),(5.63,.33)],16))

    hub = Vector((0,0,6.95))
    def tilt(x,z):
        return Matrix.Rotation(radians(z),3,'Z') @ Matrix.Rotation(radians(x),3,'X')

    main = tilt(-8, -9)
    def dial(a,r,d=0):
        return hub + main @ Vector((r*cos(radians(a)),d,r*sin(radians(a))))

    # The missing north-east sector opens the silhouette above the tree.
    rim = _mesh('Pierced ecliptic',[_arc(hub,main,1.287,1.545,.19,59,376)])
    _carve(rim, [_rod(dial(a,1.415,-.17),dial(a,1.415,.17),.078,12)
                 for a in range(66,376,12)])
    emit(rim,'gold',.011)
    for radius in (1.267,1.532):
        piece('Verdigris rail','bronze',.012,_arc(hub,main,radius,radius+.049,.231,58,377))
    piece('Hours','bronze',.006,*[_rod(dial(a,1.414,-.078),dial(a,1.414,-.143),.045,6)
                                  for a in range(72,376,12)])
    for x,z,r,lo,hi,key in [(33,44,1.21,0,360,'bronze'),(-34,-41,1.12,143,461,'gold'),
                            (61,-17,1.63,0,360,'bronze'),(-10,12,.834,0,360,'gold')]:
        rot = tilt(x,z)
        piece('Orbital vane',key,.013,_arc(hub,rot,r,r+.093,.105,lo,hi))
    hinge = main.col[1].cross(tilt(61,-17).col[1]).normalized()
    for s in (-1,1):
        piece('Equatorial bearing','gold',.01,_rod(hub+s*hinge*1.43,hub+s*hinge*1.772,.084,12))
    piece('Polar spindle','iron',.013,_rod(dial(90,1.55),dial(270,1.58),.061))
    piece('Equinox axle','bronze',.012,_rod(dial(180,1.62),dial(0,1.28),.052))

    def ray(a,base,tip,w,d):
        def at(r,s,y):
            return dial(a,r,y)+main @ Vector((-sin(radians(a))*s,0,cos(radians(a))*s))
        points = [at(base,0,d),at(base+.14,w,d),at(tip,0,d),at(base+.14,-w,d),
                  at(base+.16,0,d-.101),at(base+.16,0,d+.071)]
        return points,[(i,(i+1)%4,k) for i in range(4) for k in (4,5)]

    piece('Crown of thorns','gold',.007,*[ray(a,1.479,1.85/cos(radians(8)) if a==90 else 1.75,.092,0)
                                            for a in (6,66,90,114,138,162,186,210,234,306,330)])
    piece('Windrose','gold',.009,*[ray(a,.23,.982 if a%90==0 else .644,.128,-.17)
                                    for a in range(0,360,45)])
    for r,d,width,key in [(.399,.215,.189,'bronze'),(.331,.327,.132,'gold'),(.298,.382,.067,'iron')]:
        piece('Oculus setting',key,.012,_rod(dial(0,0,-d+width),dial(0,0,-d),r,16))
    piece('Starfall lens','turquoise',.007,_loft([[dial(a,r,-d) for a in range(0,360,30)]
                                                 for r,d in [(.283,.346),(.274,.428),(.159,.553),(.082,.57)]]))

    # Forged alternating links follow the sag between two capital anchors.
    links = []
    for i in range(21):
        u = (i-10)/10
        c = Vector((1.17*u,-1.16+.42*u*u,4.02+.83*u*u))
        tangent = Vector((1.17,.84*u,1.66*u)).normalized()
        side = tangent.cross(Vector((0,1,0))).normalized()
        side = Matrix.Rotation(.41+pi/2*(i%2),3,tangent) @ side
        normal = tangent.cross(side)
        rows = []
        for k in range(16):
            t = k*tau/16
            edge = tangent*cos(t)+side*sin(t)
            p = c+tangent*(.111+.058*u*u)*cos(t)+side*.071*sin(t)
            rows.append([p+.022*(edge*cos(b*tau/7)+normal*sin(b*tau/7)) for b in range(7)])
        links.append(_loft(rows,True))
    piece('Votive chain','iron',0,*links)
    for s in (-1,1):
        piece('Chain stud','gold',.012,_rod((1.17*s,-.46,4.85),(1.17*s,-.84,4.85),.089,8))

    piece('Processional spar','bronze',.013,_rod((.77,-.31,5.114),(2.04,-.31,5.114),.063))
    piece('Spar finial','gold',.008,_rod((1.98,-.31,5.114),(2.19,-.31,5.114),.119,8,.024))
    # Split silk tongues, folded around the spar and drawn out to the right.
    def silk(u,t):
        return Vector((1.465+.45*u+.48*t*t+.085*sin(t*8),
                       -.31+.11*sin(u*8+t*6)*(.28+t)+.19*sin(t*7),5.16-t*3.25))
    for left,right,end in [(0,.59,.96),(.602,.85,.86),(.865,1,.65)]:
        rows=[]
        for j in range(25):
            line=[]
            for k in range(7):
                u = left+(right-left)*k/6
                t = j/24*end-(j/24)**6*(.094*k/6+.034*sin(k*4))
                line.append(silk(u,t))
            rows.append([p+Vector((0,-.022,0)) for p in line]+[p+Vector((0,.022,0)) for p in reversed(line)])
        piece('Wind-torn petition','cloth',.005,_loft(rows))
