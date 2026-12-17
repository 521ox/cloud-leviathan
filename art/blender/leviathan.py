"""The Bell Diver — a reef grazer carrying a suspended brass citadel."""
from math import cos, sin, pi, tau, radians

import bpy
from mathutils import Vector, Euler


SIDES = (-1, 1)
TAIL = [(0, -10, 16), (0, -11, 23), (.4, -13, 30), (1, -14, 37),
        (1, -13, 44), (0, -10, 51), (-1, -8, 58)]
FINS = ('port', 'starboard')


def limbs():
    for s, side in zip(SIDES, FINS):
        for d, end in ((-1, 'fore'), (1, 'aft')):
            yield s, d, side + '_' + end, (15*s, -13, 10*d), (18*s, -22, 6*d), (17*s, -30, 11*d)


def blend(a, b, start, stop, axis=2):
    def weights(x, y, z):
        t = min(1, max(0, ((x, y, z)[axis]-start)/(stop-start)))
        t = t*t*(3-2*t)
        return {a: 1-t, b: t}
    return weights


def tail_weights(x, y, z):
    i = min(5, max(0, int((z-12.5)/7)))
    return blend('keel' if not i else f'caudal{i-1}', f'caudal{i}', 12.5+7*i, 19.5+7*i)(x, y, z)


def loft(rings):
    """CCW sections viewed from the advancing end of the spine."""
    n = len(rings[0])
    last = n*(len(rings)-1)
    faces = [list(reversed(range(n))), list(range(last, last+n))]
    for k in range(0, last, n):
        for j in range(n):
            a, b = k+j, k+(j+1)%n
            faces.append((a, b, b+n, a+n))
    return [tuple(v) for ring in rings for v in ring], faces


def sweep(path, n=10, width=(1, 0, 0), flute=0):
    # Radius pairs flatten the section into blades, folded sails and muscle bands.
    p = [Vector(row[:3]) for row in path]
    u = Vector(width)
    rings = []
    for i, row in enumerate(path):
        tangent = (p[min(i+1, len(p)-1)]-p[max(0, i-1)]).normalized()
        v = tangent.cross(u).normalized()
        u = v.cross(tangent)
        a, b = row[3], row[-1]
        rings.append([p[i]+(u*(a*cos(t))+v*(b*sin(t)))*(1+flute*cos(4*t))
                      for t in (tau*j/n for j in range(n))])
    return loft(rings)


def shield(x, y, z, span, thickness, length, roll=0, lift=0):
    """Cupped, ridged scute with a trailing thorn and turned-under edges."""
    section = [(-1, 0), (-.94, .35), (-.58, .58), (-.22, .73), (0, 1),
               (.22, .73), (.58, .58), (.94, .35), (1, 0), (.84, -.22),
               (.26, -.08), (0, .02), (-.26, -.08), (-.84, -.22)]
    rings = []
    for t, w, h in ((0, .42, .38), (.12, .84, .72), (.33, 1, 1),
                    (.62, .91, .87), (.86, .49, .54), (1, .045, .08)):
        ring = []
        for a, b in reversed(section):
            u, v = a*w*span, b*h*thickness+lift*t*t
            ring.append((x+u*cos(roll)-v*sin(roll), y+u*sin(roll)+v*cos(roll), z+t*length))
        rings.append(ring)
    return loft(rings)


class Carving:
    def __init__(self, w):
        self.w, self.root = w, w.group('Recoil')
        self.parts = {}

    def add(self, name, material, bone, shape, **kw):
        verts, faces = self.parts.setdefault((name, material, bone, tuple(kw.items())), ([], []))
        offset = len(verts)
        verts.extend(shape[0])
        faces.extend([[i+offset for i in face] for face in shape[1]])

    def flush(self):
        for (name, material, bone, options), (verts, faces) in self.parts.items():
            self.w.mesh(name, verts, faces, material, self.root, bone=bone, **dict(options))


H = 'harness'
FIRE = 'Tidefire'


def hull(c):
    add = c.add
    # Broad, nearly flat back; a deep countershaded belly below the saddle.
    rings = []
    for z, r, bottom in [(-23, 5, -15), (-20, 10, -19), (-16, 13, -22),
                         (-11, 15, -24), (-5, 14, -24), (1, 13, -23),
                         (7, 13.6, -22), (12, 14, -21), (17, 12, -20), (21, 8, -17), (24, 5, -16)]:
        rings.append([(r*cos(t), -10+(8.6 if sin(t)>0 else -10-bottom)*sin(t), z)
                      for t in (tau*j/32 for j in range(32))])
    add('Mantle', 'hide', 'keel', loft(rings), relief=.23)
    add('Throat', 'hide', blend('neck', 'keel', -24, -15), sweep([
        (0,-10,-31,6,5), (0,-10,-27,8,7), (0,-11,-23,9,8),
        (0,-11,-18,11,9), (0,-11,-13,10,8)], 24), relief=.16)
    for j in range(7):
        z = -17+j*4.8
        add('Gorget', 'ivory', 'keel', shield(0,-20+abs(j-2)*.64,z,9,3,8,pi,1),
            relief=.09, tint=(.56,.63,.58))
    for s in SIDES:
        for i in range(10):
            z = -22+i*4.35
            breadth = 1.4*sin(pi*i/9)
            for row in range(3):
                x = (9.1,12.1,11.4)[row]+breadth
                add('Reef plates', 'shell', 'keel', shield(s*x, -5.2-4.9*row, z+row*.85,
                    4.3, 2.7, 7.8, -s*(.82+row*.6), 1.9), relief=.1,
                    tint=(.67+.12*((row+i)%3),1,1.08))
            add('Rib spurs', 'ivory', 'keel', sweep([(10*s,-6,z,1.35), (13*s,-5,z+2,1.18),
                (15*s,-4,z+4,.78), (16*s,-2.8,z+6,.31), (16.4*s,-2.1,z+7,.06)], 12, (0,1,0)), relief=.05)
        for i in range(5):
            z = -19+i*9
            add('Saddle ribs', 'bronze', 'keel', sweep([(9*s,-1.4,z,.78,1.05), (12*s,-1.6,z,.89,1.3),
                (14*s,-3,z,.7,1), (15.5*s,-5.8,z,.55,.85), (16*s,-9,z,.47,.72),
                (15*s,-13,z,.42,.55)], 8, (0,0,1)), atlas=H, bevel=.09)
        for i in range(3):
            add('Suspension', ('iron','copper','gold')[i], 'keel', sweep([
                ((14.2+i*.43)*s,-3-i*.45-2.2*abs(sin(j*pi/12)), -19+j*1.5,.25)
                for j in range(25)], 8), atlas=H, smooth=True)
        for i in range(8):
            z = -20+i*5
            c.w.beam('Gilt lattice', (12*s,-1,z), (14*s,-4,z+2.5), .48,.48,'gold',c.root,
                     bone='keel',atlas=H,bevel=.07)
            c.w.beam('Gilt lattice', (14*s,-4,z+2.5), (12*s,-1,z+5), .48,.48,'gold',c.root,
                     bone='keel',atlas=H,bevel=.07)
    for y, width, depth, mat in [(-2.7,24,39,'leather'),(-1.75,25,40,'bronze'),(-.98,24.5,40,'iron')]:
        c.w.box('Howdah', (0,y,0), (width,1.15,depth),mat,c.root,bone='keel',atlas=H,bevel=.22)


def face(c):
    add, w = c.add, c.w
    add('Cranium','hide','skull',sweep([(0,-9,-40,2.6,1.2),(0,-8.7,-39.5,4.3,2.5),
        (0,-8,-37,5.4,3.1),(0,-7.5,-34,5.8,3.6),(0,-7,-31,7.3,5.2),
        (0,-7.6,-28,8.2,6.2),(0,-8,-25,7.9,6.4),(0,-9,-22,5,4.7)],28),relief=.105,density=1.4)
    add('Chin','hide','jaw',sweep([(0,-12,-40,2.7,.48),(0,-12.6,-39,4.5,1.3),
        (0,-13.3,-36,5,1.85),(0,-13.4,-32,5.9,2.2),(0,-12,-28,6.5,2.9),
        (0,-11,-26,4,2)],24),relief=.1)
    for bone,y in [('jaw',-12.24),('skull',-10.36)]:
        w.oval('Palate',(0,y,-34.5),(4.64,.91,5.47),'heart',c.root,bone=bone,relief=.045,tint=(.53,.35,.38))
    add('Gullet','heart',blend('jaw','skull',-13,-10,1),sweep([(0,-11.24,-38.9,2.9,.5),
        (0,-11.28,-37,3.84,1.46),(0,-11.2,-33,4.42,1.95),(0,-11,-29,5.45,2.4)],16),
        relief=.045,tint=(.19,.12,.16))
    for i in range(3):
        add('Diadem','ivory' if i==0 else 'shell','skull',shield(0,-6.5+2*i,-40+4.5*i,3.8+i,
            1.85,8,0,1.5),relief=.07,atlas=H)
    add('Forehead lance','gold','skull',sweep([(0,-6,-39,.28,.38),(0,-4,-35,.86,.7),
        (0,-2.7,-32,1.5,.89),(0,-1.3,-29,.74,.7),(0,.8,-26,.06,.06)],8),atlas=H,bevel=.07)
    for s, side in zip(SIDES,FINS):
        def blade(name, mat, bone, rows, n=12, **kw):
            add(name,mat,bone,sweep([(s*x,*rest) for x,*rest in rows],n,(0,1,0)),**kw)

        # Oblique forward-facing eyes, with a dark limbal rim and split catchlight.
        normal = Vector((s*.78,.11,-.62)).normalized()
        eye = Vector((s*6.02,-6.85,-32.35))
        for name, mat, distance, size, atlas in [
            ('Socket','obsidian',0,(1.95,1.78,1.92),H), ('Vitreous','glass',.45,(1.65,1.55,1.67),H),
            ('Iris','turquoise',1.47,(.99,1.04,.99),FIRE), ('Pupil','obsidian',2.16,(.37,.83,.37),H),
            ('Glint','ivory',2.43,(.18,.18,.18),FIRE)]:
            p = eye+normal*distance
            if name=='Glint':
                p += Vector((-.22*s,.44,-.14))
            w.oval(name,tuple(p),size,mat,c.root,segments=20,rows=12,atlas=atlas,bone='skull',
                   bevel=0,smooth=True,density=2)
        w.ring('Orbit',tuple(eye+normal*.95),tuple(normal),1.63,.18,'gold',c.root,atlas=H,bone='skull')
        blade('Brow','ivory','skull',[(3,-6,-36,.4),(5.4,-5.68,-34,.84), (7,-5,-32,.9),
            (8.1,-3.85,-29,.97),(9.6,-2.8,-26,.32),(11,-1.9,-24,.04)],relief=.045,atlas=H)
        blade('Cheek','bronze','skull',[(4,-9.5,-36,.43,.3),(6,-9,-34,.8,.5),
            (7.4,-8.8,-31,1.1,.76),(8.4,-8,-28,1.6,.67),(9,-7,-25,.18,.1)],atlas=H,bevel=.09)
        w.oval('Nostril',(s*2.38,-8.26,-39.96),(.84,.7,.4),'obsidian',c.root,bone='skull',atlas=H,smooth=True)
        w.ring('Septum',(s*2.38,-8.26,-40.04),(s*.3,.25,-1),.82,.145,'bronze',c.root,atlas=H,bone='skull')
        blade('Muzzle inlay','gold','skull',[(2.9,-7.88,-40,.13),(3.7,-7.5,-39.46,.19),
            (4.63,-7.17,-38.36,.19),(5.09,-7.04,-36.8,.16),(5.39,-7.34,-35.6,.066)],8,atlas=H,smooth=True)
        for j in range(4):
            w.oval('Freckles',(s*(4.57+.37*j),-8.45+.21*j,-38.54+j*.87),(.29,.23,.32),
                   'turquoise',c.root,segments=10,rows=6,bone='skull',atlas=FIRE,smooth=True)
        blade('Ivory hook','ivory','jaw',[(3.6,-13.1,-36,1.23),(5,-13.4,-37.6,1.14),
            (6.3,-13,-39.6,1),(7.1,-11.6,-41.5,.83),(7.4,-9.5,-42.8,.58),
            (7,-7.5,-43.25,.28),(6.4,-6,-43.45,.045)],16,relief=.047)
        blade('Tusk cuff','gold','jaw',[(4.9,-13.4,-37.5,1.29),(5.5,-13.3,-38.4,1.19)],16,atlas=H,bevel=.065)
        for i in range(8):
            x,z = 1.1+i*.94 if i<4 else 4.5+(i-4)*.25, -39+.18*i*i
            blade('Baleen','ivory','skull',[(x,-9.8,z,.38),(x+.15,-11.2,z,.33),
                (x+.2,-12.24+.19*sin(i),z+.27,.045)],8,relief=.022)
        blade('Royal antler','ivory','skull',[(5,-4,-29,2.2),(7,-2,-27,1.98),(9,1,-25,1.6),
            (11,3.7,-23,1.29),(14,5.7,-21,.86),(17,6.7,-18,.46),(20,6.6,-14,.05)],16,relief=.075)
        blade('Antler shoe','bronze','skull',[(5,-4,-29,2.43),(7,-2,-27,2.2),(8,-.5,-26,2.01)],16,atlas=H,bevel=.13)
        for j in range(3):
            w.ring('Votive band',(s*(7.7+j*.8),-.95+j*1.16,-26.3+j*.8),(s,1.4,1),
                   1.98-j*.18,.19,'gold',c.root,segments=20,bone='skull',atlas=H)
        for i in range(6):
            y = -4.8-i*1.65
            blade('Gill fan','shell',side+'_fan',[(6,y,-28,1.35,.76),(9,y,-26,1.74,1.18),
                (11,y+1-i*.72,-23,1.66,.85),(14-i*.42,y+2.6-i,-20,.96,.54),
                (16-i*.75,y+4-i*1.5,-18,.09,.055)],relief=.075,tint=(.66,1.1,1.2))
            blade('Gill ray','turquoise',side+'_fan',[(8.2,y,-27.8,.16),(9.92,y,-26.74,.26),
                (11.7,y+1-i*.72,-23.58,.21),(14.28-i*.42,y+2.6-i,-20.29,.06)],8,atlas=FIRE,smooth=True)
            blade('Gill spine','ivory',side+'_fan',[(8,y-.56,-27,.53),(9.92,y-.71,-26.42,.38),
                (11.54,y+.29-i*.72,-23.57,.29),(14.18-i*.42,y+2.01-i,-20.27,.15),
                (16-i*.75,y+4-i*1.5,-18,.04)],8,relief=.03)
        for i in range(3):
            blade('Whisker','jade',side+'_beard',[(2+i,-13,-37+i,.53),(3+i,-16,-38+i,.47),
                (4+i*2,-19,-37+i,.38),(6+i*2,-21,-34+i,.28),(8+i*2,-22,-30+i*2,.17),
                (9+i*2,-21,-27+i*2,.06)],10,relief=.035)
            w.oval('Pearl',(s*(9+i*2),-21,-27+i*2),(.42,.43,.67),'ember',c.root,
                   segments=10,rows=6,bone=side+'_beard',atlas=FIRE,smooth=True)


def legs(c):
    add, w = c.add, c.w
    for s,d,key,hip,knee,ankle in limbs():
        arm, shin, foot = key+'_arm', key+'_shin', key+'_paw'
        z = hip[2]
        upper = blend(arm,shin,-19,-25,1)
        lower = blend(shin,foot,-28,-32,1)
        add('Haunch','hide',upper,sweep([(11*s,-7,z,4.3,5.3),(13*s,-10,z,5.6,6.6),
            (*hip,5.5,6.2),(16*s,-16,9*d,4.86,5.3),(17*s,-19,7*d,3.78,4.6),
            (*knee,3.34,3.65),(18*s,-24,7*d,2.75,3.1)],20,flute=.069),relief=.17)
        add('Calf','hide',lower,sweep([(18*s,-20,6*d,2.5,2.6),(*knee,3.23,3.56),
            (18*s,-24,7*d,3.54,3.7),(17.5*s,-26,9*d,2.89,3.32),
            (*ankle,2.37,2.6),(17*s,-32,11*d,2.44,2.78)],18,flute=.064),relief=.115)
        for i in range(4):
            a = i*1.5
            add('Sinew','heart',upper,sweep([(s*(16+a*.35),-13,z-4.6,.74),
                (s*(16+a*.63),-17,8*d-4.2,.63),(s*(17+a*.68),-20,6*d-3.49,.47),
                (s*(18+a*.43),-23,6*d-2.7,.32)],10),relief=.052)
            add('Cord','heart',shin,sweep([(s*(17+i*.76),-22,6*d+2.6,.49),
                (s*(17+i*.86),-25,8*d+3.1,.46),(s*(16+i*.79),-29,11*d+2.2,.23),
                (s*(16+i*.64),-31,11*d+1.9,.26)],8),relief=.042)
        for i in range(3):
            add('Pauldron','shell',arm,shield(s*(14.1+i*1.55),-6.9-i*1.54,z-7+i*.67,
                4.9-i*.36,3.16-i*.32,12-i,-s*(.38+i*.28),2.4),relief=.125)
            add('Spines','ivory',arm,sweep([(s*(15+i),-7-i,z-2+i*2,1.3),
                (s*(17+i),-5-i,z+i*2,1.13),(s*(19+i),-4-i,z+2+i*2,.59),
                (s*(20+i),-3-i,z+5+i*2,.07)],12),relief=.056)

        # Each load-bearing trunnion is bored through to expose its hot bearing.
        def axle(x, end, y, z0, r):
            return sweep([(s*x,y,z0,r),(s*end,y,z0,r)],24,(0,1,0))

        disc = w.mesh('Bell housing',*axle(18.7,21.45,-13,z,3.97),'bronze',c.root,
                      bone=arm,atlas=H,bevel=.14)
        w.cut(disc,*axle(18.3,21.8,-13,z,2.36))
        for x, y, zz, r, bone in [(21.4,-13,z,3.64,arm),(21.14,-22,6*d,2.46,shin)]:
            add('Flywheel','iron',bone,axle(x-1.2,x+.12,y,zz,r*.83),atlas=H,bevel=.08)
            for scale, mat in [(1,'gold'),(.63,'copper'),(.44,'ember')]:
                w.ring('Piston seal',(s*(x+.19),y,zz),(1,0,0),scale*r,.21,mat,c.root,
                       segments=24,sides=7,bevel=.018,atlas=FIRE if mat=='ember' else H,bone=bone)
            add('Arbor','gold',bone,axle(x,x+.69,y,zz,r*.32),atlas=H,bevel=.12)
            for i in range(10):
                t = tau*i/10
                add('Locks','bronze',bone,sweep([(s*xx,y+r*.81*sin(t),zz+r*.81*cos(t),.26)
                    for xx in (x-.44,x+.42)],6,(0,1,0)),atlas=H,bevel=.045)
        for j in SIDES:
            for mat, a, b, r in [('bronze',0,.61,.56),('steel',.5,1,.35),('gold',.56,.65,.69)]:
                add('Ram',mat,arm,sweep([(s*21.07,-14-7*t,z-4*d*t+j*1.1,r)
                    for t in (a,b)],12),atlas=H,bevel=.075)
            add('Braid','copper',upper,sweep([(s*20,-14,z+j*2,.34),(s*21.5,-17,9*d+j*3,.34),
                (s*22,-20,7*d+j*3.35,.34),(s*21,-23,6*d+j*2,.34)],10),atlas=H,smooth=True)
        add('Greave','bronze',shin,sweep([(s*19,-23,6*d,1.35,1.6),(s*20,-25,8*d,1.7,2.62),
            (s*19.65,-27,10*d,1.24,2),(s*19.2,-30,11*d,.56,1.1)],10),atlas=H,bevel=.105)
        add('Cuff','gold',shin,sweep([(s*17,-28.8,10.7*d,2.94,3.08),(*ankle,2.78,2.93)],16),atlas=H,bevel=.11)
        add('Paw','hide',foot,sweep([(*ankle,2.6,2.63),(17*s,-31.3,11*d-.66,3.56,3.91),
            (17*s,-33,11*d-1.3,4.2,4.46),(17*s,-34.2,11*d-1.5,3.68,3.9)],18),relief=.125)
        for j in (-1.5,-.5,.5,1.5):
            x, zz = 17*s+1.79*j, 11*d-abs(j)*-.72
            add('Digits','shell',foot,sweep([(x+j*.48,-34,zz-7,1,1), (x+j*.27,-33.6,zz-5.7,1.24,1.55),
                (x,-32.65,zz-4,1.24,1.65),(x,-32.8,zz-2,.94,1.29)],12),relief=.07)
            add('Talons','ivory',foot,sweep([(x+j*.68,-35,zz-9,.06,.06),(x+j*.56,-34.17,zz-8,.65,.75),
                (x+j*.48,-33.88,zz-7,.92,1.04),(x+j*.3,-33.9,zz-5.9,.89,.94)],12),relief=.044)


def tail(c):
    add = c.add
    sections = []
    for i, (x,y,z) in enumerate(TAIL[:-1]):
        r = (9,6.7,4.9,3.68,2.77,1.92)[i]
        xx, yy, zz = TAIL[i+1]
        for j in range(3):
            t = j/3
            sections.append((x+(xx-x)*t,y+(yy-y)*t,z+7*t,r*(1-.28*t),r*(.88-.19*t)))
        for s in SIDES:
            for k in range(2):
                add('Caudal scales','shell',tail_weights,shield(x+s*r*.53,y+r*(.49-.07*k),z+k*3.5,
                    r*.75,r*.42,6.7,-s*.72,.74),relief=.082)
            add('Lateral line','turquoise',tail_weights,sweep([(x+s*r*.92,y,z,.31),
                (x+s*r,y-.31,z+2,.32),(xx+s*r*.83,yy,zz-1,.23),(xx+s*r*.72,yy,zz,.12)],8),
                atlas=FIRE,smooth=True)
        if i == 0:  # The first caudal segment sits beneath the hatch.
            continue
        add('Saw crest','ivory',tail_weights,sweep([(x,y+r*.74,z,1.16,1.8),
            (x,y+r+.4,z+1,.85,1.28),(x,y+r+1.73,z+2.7,.52,.84),
            (x,y+r+2.32,z+5,.056,.1)],12),relief=.062)
    sections.append((*TAIL[-1],1.27,1.03))
    add('Caudal muscle','hide',tail_weights,sweep(sections,20,flute=.044),relief=.125)
    for s in SIDES:
        for i in range(6):
            reach = 14-i*2.26
            add('Swallowtail','shell' if i%2==0 else 'jade','caudal5',sweep([
                (-1,-8.8,53+i*.52,1.16,1),(-1+s*reach*.28,-8,55+i*.72,2.3,.91),
                (-1+s*reach*.63,-7,57+i*.77,2.02,.72),(-1+s*reach*.88,-5.8,60+i*.27,1.28,.48),
                (-1+s*reach,-5,66-i*1.14,.1,.06)],12),relief=.069)
        add('Leading edge','ivory','caudal5',sweep([(-1,-9,52,.88),(-1+s*5,-8,54,.79),
            (-1+s*10,-7,56,.67),(-1+s*13,-6,60,.41),(-1+s*14,-5,66,.045)],12,(0,1,0)),relief=.045)


def build(w):
    c = Carving(w)
    hull(c)
    face(c)
    legs(c)
    tail(c)
    c.flush()


def skeleton():
    yield 'keel', None, (0,-10,15), (0,-10,-16)
    yield 'neck', 'keel', (0,-10,-16), (0,-9,-25)
    yield 'skull', 'neck', (0,-9,-25), (0,-8,-39)
    yield 'jaw', 'skull', (0,-11,-27), (0,-13,-39)
    for s, side in zip(SIDES,FINS):
        yield side+'_fan', 'skull', (6*s,-8,-28), (13*s,-9,-21)
        yield side+'_beard', 'jaw', (3*s,-13,-36), (8*s,-22,-30)
    for _,d,key,hip,knee,ankle in limbs():
        yield key+'_arm', 'keel', hip, knee
        yield key+'_shin', key+'_arm', knee, ankle
        yield key+'_paw', key+'_shin', ankle, (ankle[0],-34,11*d-6)
    for i, (a,b) in enumerate(zip(TAIL,TAIL[1:])):
        yield f'caudal{i}', f'caudal{i-1}' if i else 'keel', a, b


def pose(clip, t):
    # Rotation deltas in game-space degrees, relative to each parent's motion.
    p = tau*t
    if clip=='walk':
        for s,d,key,*_ in limbs():
            phase = p + (pi if s<0 else 0) + (pi*.78 if d>0 else 0)
            lift = max(0,sin(phase))
            yield key+'_arm', (24*cos(phase)+d*12*lift,0,s*5*lift)
            yield key+'_shin', (-d*32*lift-7*cos(phase),0,0)
            yield key+'_paw', (-16*cos(phase)+d*16*lift-9*sin(phase),0,0)
        for i in range(6):
            yield f'caudal{i}', (3*sin(2*p-i*.7),7*sin(p-i*.82),2*cos(p-i*.5))
    elif clip=='breathe':
        yield 'neck', (3.2*sin(p),1.7*cos(p),0)
        yield 'skull', (1.7*sin(p-.9),2*sin(p),1.5*cos(p))
        yield 'jaw', (-2.6+2.6*cos(p),0,0)
        for s,side in zip(SIDES,FINS):
            yield side+'_fan', (3*sin(p),s*7*cos(p-.5),s*3*sin(p))
            yield side+'_beard', (6*cos(p-.9),s*3*sin(p),s*4*cos(p))
    else:
        def curve(values):
            for (a,x),(b,y) in zip(values,values[1:]):
                if t<=b:
                    f = (t-a)/(b-a)
                    return x+(y-x)*f*f*(3-2*f)

        if clip=='roar':
            arch = curve([(0,0),(.18,-.31),(.4,1),(.65,.91),(.9,-.07),(1,0)])
            gape = curve([(0,0),(.22,.03),(.38,1),(.69,.89),(.85,0),(1,0)])
            yield 'neck', (14*arch,0,0)
            yield 'skull', (17*arch,8*sin(p)*gape,4*sin(p*3)*gape)
            yield 'jaw', (-54*gape,0,0)
            for s,side in zip(SIDES,FINS):
                yield side+'_fan', (0,s*28*arch,s*9*gape)
                yield side+'_beard', (26*arch,s*12*gape,s*9*sin(2*p)*gape)
        else:
            recoil = curve([(0,0),(.19,1),(.5,-.4),(.76,.14),(1,0)])
            yield 'neck', (-11*recoil,13*recoil,0)
            yield 'skull', (4*recoil,7*recoil,-18*recoil)
            yield 'jaw', (-17*abs(recoil),0,0)
            for s,_,key,*_ in limbs():
                yield key+'_arm', (9*recoil,0,s*10*recoil)
                yield key+'_shin', (-18*recoil,0,0)
            for i in range(6):
                yield f'caudal{i}', (3*recoil,-6*recoil,0)


def rig(root, meshes):
    def xyz(point):
        x,y,z = point
        return x,-z,y

    data = bpy.data.armatures.new('BellDiver')
    arm = bpy.data.objects.new('BellDiver',data)
    bpy.context.collection.objects.link(arm)
    arm.parent = root
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for name,parent,head,tail_point in skeleton():
        bone = data.edit_bones.new(name)
        bone.head, bone.tail = xyz(head), xyz(tail_point)
        if parent:
            bone.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    for mesh in meshes:
        mesh.parent = arm
        mesh.modifiers.new('BellDiver','ARMATURE').object = arm

    scene = bpy.context.scene
    fps = scene.render.fps/scene.render.fps_base
    anim = arm.animation_data_create()
    rest = {b.name:b.matrix_local.to_quaternion() for b in data.bones}
    for clip, seconds, steps in [('walk',3.2,32),('breathe',5,24),('roar',2.4,32),('hit',.8,16)]:
        action = bpy.data.actions.new(clip)
        anim.action = action
        for i in range(steps+1):
            frame = 1+round(seconds*fps*i/steps)
            for name,angles in pose(clip,i/steps):
                bone = arm.pose.bones[name]
                q = Euler(tuple(map(radians,xyz(angles)))).to_quaternion()
                bone.rotation_quaternion = rest[name].inverted() @ q @ rest[name]
                bone.keyframe_insert('rotation_quaternion',frame=frame,group=name)
        anim.action = None
        track = anim.nla_tracks.new()
        track.name = clip
        strip = track.strips.new(clip,1,action)
        strip.extrapolation = 'NOTHING'
        track.mute = True
    for bone in arm.pose.bones:
        bone.rotation_quaternion.identity()
    bpy.context.view_layer.update()
    return arm
