"""Starfall's eroded, root-bound foundation and its small ground cover."""
from math import cos, sin, tau
from random import Random
import bpy
from mathutils import Vector
from tree import _leaf, _loft, _PALETTE


def _escarpment(piles):
    """Strike runs diagonally across the cable face (negative Y)."""
    pick = Random(906).uniform

    def bed(x, y, z, length, width, depth, turn, dip, shear, mat='rock', density=.28):
        verts, faces = piles.setdefault((mat, 'ledge', density), ([], []))
        # Fracture corners, recessed seam, then a thin overhanging lip.
        rim = [(-1,-.32), (-.83,-.76), (-.54,-.79), (-.43,-1), (.12,-.93),
               (.29,-.68), (.62,-.87), (.96,-.49), (1,.13), (.71,.84),
               (.24,.91), (-.35,.74), (-.89,.57)]
        rim = [(u*pick(.87,1.09), v*pick(.85,1.1)) for u,v in rim]
        n = len(rim)
        c,s = cos(turn),sin(turn)
        foot = pick(.32,.71)
        for row,(h,r) in enumerate(((-1,foot),(-.88,foot+.13),(-.51,.85),(-.39,.81),
                                    (-.32,1),(-.14,1),(0,.92),(0,.59))):
            k = len(verts)
            for i,(u,v) in enumerate(rim):
                a = length*u*r
                b = width*v*r
                verts.append((x+c*a-s*b-h*shear, y+s*a+c*b-h*depth*.12,
                              z+h*depth+dip*a+.09*b+.06*depth*r*sin(5*u+3*v)))
                j,l = k+i,k+(i+1)%n
                if row: faces.append((j-n,l-n,l,j))
            if not row: faces.append(tuple(reversed(range(k,k+n))))
        faces.append(tuple(range(k,k+n)))

    # A broad crown shears down to a displaced keel. The shorter eastern
    # shelf breaks away early, leaving open sky under the right shoulder.
    bed(0,0,-.56,10.8,10.4,4.6,.16,.012,-.8,density=.2)
    bed(-1,.2,-2.7,9.8,8.7,5.2,-.37,.14,-1.4,'slate',.19)
    bed(-2,-1,-5.6,7.3,6.5,5.1,.38,-.19,-1.7,density=.21)
    bed(-3.4,.6,-8.7,4.4,4.1,4.95,-.3,.29,2.2,'slate',.2)
    bed(2.5,-1,-6.5,3.9,3.3,4.4,-.78,.32,-2.7)
    bed(-5.7,-5.8,-1.14,6.2,4.5,4.8,.49,-.23,.9,density=.34)
    bed(-5.4,-5.8,-4.45,5.2,3.2,3.8,.43,-.31,2.1,'slate')
    bed(-2.7,-7,-6.6,4.1,2,2.7,-.24,.25,-1.1)
    bed(1.3,-8.1,-.68,5.4,3.5,3.3,-.07,.07,-1.6,density=.36)
    bed(3.6,-7.2,-3.15,4.6,3,2.1,.41,.26,-1.9,'slate',.33)
    bed(7.5,-4.8,-1.26,5.2,3.7,2.7,.93,.17,-.3,density=.34)
    bed(8.2,2,-1,3.9,5.5,5.3,-.21,-.24,-2)
    bed(2,7,-1,6.8,4,3.9,.21,.09,-.4)
    bed(-6,5,-.78,6.2,4.4,4.3,-.86,.08,1.7)
    bed(-8.6,.2,-2.8,4.2,4.8,2.3,.64,.33,1)
    for x,y,z,a,b,t in [(-8,-5,.29,4.7,2.9,.93),(-6.8,-8.5,-1.4,3.9,2.2,.23),
                        (5.9,-7.5,.22,3.5,2.6,.54),(8.9,-4.7,-2.29,3.8,2.1,1.04),
                        (8.8,3,.14,3.2,2.3,1.36),(-3,8,.21,4.7,2.7,-.27)]:
        bed(x,y,z,a,b,1.22,t,pick(-.12,.12),.24,'lichen',.39)

    # Mineral seams tucked under the two exposed lips.
    for x,y,z in ((-6.9,-9.1,-3.1),(3.2,-9.4,-2.6)):
        for i in range(4):
            bed(x+i*.4,y+pick(-.19,.19),z+.1*i,.33,.51,pick(.8,1.86),
                .21,.14,.47,'turquoise',.48)

    roots = (*piles.setdefault(('wood','root',.46), ([], [])), [])
    sprays = []
    for x,y,dx,dy,length in [(-9,-4,-3,-1,6.7),(-7,-6,-2.5,-3,3.4),
                              (-5,-7,-.8,-4.1,7.9),(-4.2,-7,.3,-4.1,4.4),
                              (3,-7,1,-4,3.1),(6,-6,2,-3.7,5.6),(9,-2,2.9,-1.4,3.9)]:
        path = [(x,y,-.43,.23),(x+.43*dx,y+.43*dy,.38,.19),
                (x+.92*dx,y+.92*dy,.11,.137)]
        for j in range(11):
            t = j/10
            p = (x+dx+.26*sin(8*t+x)+t*t*.8, y+dy+.21*cos(9*t+y),
                 -.28-length*t, .127*(1-t)+.014)
            path.append(p)
            if j<8 and j%3!=2: sprays.append(p[:3])
        _loft(roots,path,7)
        a,b,c,_ = path[6]
        _loft(roots,[(a,b,c,.084),(a-.56,b-.28,c-.49,.063),
                     (a-.81,b-.15,c-1.5,.039),(a-.61,b-.37,c-2,.009)],5)
    return sprays


def build(rock, foliage):
    rng = Random(3352)
    pick = rng.uniform
    piles = {}

    def outcrop(x, y, z, rx, ry, depth, material, shape, n=9, turn=0):
        # Paired support rings keep ledges sharp under Catmull-Clark subdivision.
        # Concentrate texture area on the stones within arm's reach. Most of
        # the cliff surface is below the walkable crest, facing the mist.
        density = .3 if shape=='meadow' else .38 if x*x+y*y>56 else 1
        verts, faces = piles.setdefault((material, shape, density), ([], []))
        profile = [(-1, .27),(-.82,.66),(-.52,.82),(-.26,1),(-.12,1),(-.035,.93),(0,.76),(0,.32)]
        twist = pick(-.32,.32)
        incline = pick(-.12,.12) if shape not in ('path','meadow') else 0
        broken = shape in ('boulder','pebble')
        if broken:
            # Keep the approach to the chest at (0, 2) clear of loose stone.
            if y<3.1+1.4*ry and abs(x)<1.15+1.4*rx:
                x = (1 if x>0 else -1)*(1.15+1.4*rx)
            profile = [(-1,.28),(-.76,.79),(-.53,.98),(-.37,1),(-.23,.91),(-.11,.68),(-.048,.57),(0,.23)]
        variation = [pick(.72,1.26) if shape not in ('path','meadow') else pick(.93,1.02) for _ in range(n)]
        for row,(h,r) in enumerate(profile):
            k=len(verts)
            for i in range(n):
                a = turn + (i+.5)*tau/n + twist*h
                amplitude = variation[i] * (1 if shape in ('path','meadow') else pick(.94,1.06))
                if shape=='path':
                    u,v = [max(-1,min(1,t*1.23)) for t in (cos(a),sin(a))]
                else:
                    u,v = cos(a),sin(a)
                height = z+h*depth+incline*rx*r*u
                if shape=='meadow':
                    height += max(0,r-.74)*(.35*sin(a*6)+.22*cos(a*11)-.55)
                if broken:
                    height += depth*r*(.086*sin(3*a+twist*10)+.10*cos(a-twist*9)+.13*sin(a+twist*26))
                    u += .29*sin(twist*31)*(1-r)
                verts.append((x+rx*r*u*amplitude, y+ry*r*v*amplitude,height))
                j,l=k+i,k+(i+1)%n
                if row: faces.append((j-n,l-n,l,j))
            if not row: faces.append(tuple(reversed(range(k,k+n))))
        faces.append(tuple(range(k,k+n)))

    sprays = _escarpment(piles)
    # Resume the original seeded meadow and close-up scatter at their exact
    # draw offsets, independent of the cliff geometry.
    for _ in range(254): rng.random()
    outcrop(0,0,-.02,11.6,11.6,1.5,'lichen','meadow',28)
    for _ in range(6916-254-29): rng.random()
    for row in range(11):
        for side in [-1,1]:
            outcrop(side*.75,-9.6+row*.91,.017+pick(-.009,.009),.785,.48,.39,'paving','path',12)
    for i in range(30):
        x=pick(-6.5,5)
        y=pick(-1.5,4.3)
        if (-4<x<4 and y<2) or -1<x<.65: continue
        w=pick(.55,1.7)
        outcrop(x,y,pick(.47,1.65),w,1.07*w,w+1,'rock','boulder',11)
    for i in range(135):
        x,y=pick(-7,6),pick(-5.7,4)
        if abs(x)<1.12:continue
        w=pick(.15,.83)
        mat='lichen' if rng.random()<.34 else 'rock'
        outcrop(x,y,.45*w,w,w*pick(.54,1),w*1.31,mat,'pebble',7)

    for (mat,shape,density),(verts,faces) in piles.items():
        mesh=bpy.data.meshes.new('Starfall.'+shape)
        mesh.from_pydata(verts,[],faces,shade_flat=False);mesh.update()
        obj=bpy.data.objects.new(mesh.name,mesh);bpy.context.collection.objects.link(obj)
        amount={'path':.009,'meadow':.018,'pebble':.043,'boulder':.16,
                'ledge':.046 if mat=='turquoise' else .13 if mat=='lichen' else .29,'root':.028}[shape]
        rock(obj,mat,amount,density)

    # Blades and fallen leaves use the same baked leaf relief as the canopy.
    verts,faces,colors=[],[],[]
    tex=[]
    for i in range(560):
        x,y=pick(-7.5,6.8),pick(-7,5)
        if abs(x)<1.4 or x*x+y*y>82:continue
        height=pick(.13,.56)
        for j in range(11):
            sx,sy=x+pick(-.19,.19),y+pick(-.19,.19)
            a=pick(0,tau);h=height*pick(.55,1.18);d=pick(.08,.32);w=pick(.021,.058)
            base=len(verts)
            tint=rng.choice([(0.43,.36,.066),(.125,.21,.035),(.245,.33,.072),(.66,.44,.119)])
            for u,v in ((0,0),(1,0),(.84,.57),(.50,1),(.16,.57)):
                s=(u-.5)*w
                verts.append((sx+v*v*d*cos(a)+s*sin(a),sy+v*v*d*sin(a)-s*cos(a),-.035+h*v))
                colors.append(tuple(k*(.24+v) for k in tint)+(1,));tex.append((u,v))
            faces.extend([(base,base+1,base+2),(base,base+2,base+4),(base+4,base+2,base+3)])
    from tree import _RIM
    for _ in range(215):
        x,y=pick(-5.5,2.3),pick(-6,.5)
        start=len(verts)
        _leaf((verts,faces,colors),pick,Vector((x,y,.04)),pick(0,tau),rng.choice(_PALETTE))
        tex.extend([(.5,.36),*_RIM])
        for i in range(start,len(verts)):
            v=verts[i];v.z=(v.z-.04)*.07+(.036 if abs(x)<1.5 else .016)
    for x,y,z in sprays:
        for j in range(5):
            a = j*2.4+z
            span = pick(.35,.83)
            tone = rng.choice(((.36,.6,.08),(.73,.86,.16),(1,.48,.035),(.18,.43,.055)))
            base = len(verts)
            for u,v in ((.5,0),(1,.44),(.5,1),(0,.44),(.5,.39)):
                w = (u-.5)*.55
                verts.append((x+span*(v*cos(a)-w*sin(a)),y+span*(v*sin(a)+w*cos(a)),
                              z+span*(.24*sin(v*3)-v*v*.73-abs(w)*.51)))
                colors.append(tuple(k*(.55+.51*v) for k in tone)+(1,))
                tex.append((u,v))
            for i in range(4): faces.append((base+4,base+(i+1)%4,base+i))
    mesh=bpy.data.meshes.new('Grass and leaf litter')
    mesh.from_pydata(verts,[],faces);mesh.update()
    uv=mesh.uv_layers.new(name='UVMap')
    uv.data.foreach_set('uv',[u for loop in mesh.loops for u in tex[loop.vertex_index]])
    col=mesh.color_attributes.new(name='Col',type='FLOAT_COLOR',domain='POINT')
    col.data.foreach_set('color',[v for color in colors for v in color])
    obj=bpy.data.objects.new(mesh.name,mesh);bpy.context.collection.objects.link(obj)
    foliage(obj)
