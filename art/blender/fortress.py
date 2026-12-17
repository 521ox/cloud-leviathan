"""The Sunward Arsenal. Metres, Y up, forward along -Z."""

from math import cos, sin, pi, tau
from random import Random
import numpy as np
import studies


def circle(n, phase=0):
    return [(cos(phase+i*tau/n), sin(phase+i*tau/n)) for i in range(n)]


def loft(rows):
    """Closed sections, CCW looking back along the sweep."""
    n = len(rows[0])
    end = (len(rows)-1)*n
    faces = [list(reversed(range(n))), list(range(end, end+n))]
    for k in range(0, end, n):
        for i in range(n):
            a, b = k+i, k+(i+1)%n
            faces.append([a, b, b+n, a+n])
    return [p for row in rows for p in row], faces


def ribbon(rows):
    # Fix the diagonal of each twisted skin before Bevel and Simple subdivision
    # diverge. Use matching diagonals on the front and back of the thin solid.
    points, faces = loft(rows)
    triangles = faces[:2]
    for i, (a, b, c, d) in enumerate(faces[2:]):
        if i % 4 == 2:
            triangles.extend(((a, b, d), (b, c, d)))
        else:
            triangles.extend(((a, b, c), (a, c, d)))
    return points, triangles


def turned(x, z, profile, n=16, axis='y'):
    rim = circle(n, pi/n)

    def point(h, u, v):
        if axis == 'z':
            return x+u, z+v, h
        if axis == 'x':
            return h, x+u, z+v
        return x+u, h, z-v

    return loft([[point(h, r*u, r*v) for u, v in rim] for h, r in profile])


def slab(center, size, angle=0):
    x, y, z = center
    a, b, c = (d*.5 for d in size)
    return loft([[(x+u*cos(angle)-v*sin(angle), h, z-u*sin(angle)-v*cos(angle))
                  for u, v in ((-a,-c), (a,-c), (a,c), (-a,c))] for h in (y-b, y+b)])


class Foundry:
    """Accumulate disconnected solids of matching finish on one moving part."""

    def __init__(self, w, root, atlas=None):
        self.w = w
        self.root = root
        self.atlas = atlas
        self.batches = {}

    def add(self, shape, finish, bevel=.016, tint=None):
        verts, faces = self.batches.setdefault((finish, bevel, tint), ([], []))
        k = len(verts)
        verts.extend(shape[0])
        faces.extend([[i+k for i in face] for face in shape[1]])

    def pour(self):
        for (finish, bevel, tint), (verts, faces) in self.batches.items():
            self.w.mesh('Fitted '+finish, verts, faces, finish, self.root,
                        bevel=bevel, tint=tint, atlas=self.atlas)
        self.batches.clear()

    def box(self, center, size, finish, angle=0, bevel=.016, tint=None):
        self.add(slab(center, size, angle), finish, bevel, tint)

    def turn(self, x, z, profile, finish, n=16, axis='y', bevel=.016):
        self.add(turned(x, z, profile, n, axis), finish, bevel)

    def drum(self, x, z, a, b, r, finish, n=16, axis='y', bevel=.016):
        self.turn(x, z, [(a,r), (b,r)], finish, n, axis, bevel)

    def bore(self, name, x, z, profile, finish, cutter, axis='y', n=20):
        body = self.w.mesh(name, *turned(x,z,profile,n,axis), finish, self.root,
                           bevel=.018, atlas=self.atlas)
        self.w.cut(body, *turned(x,z,cutter,n,axis))

    def band(self, center, radius, width, lane=0, axis='y', count=32):
        # Hollow collar: no cap through a muzzle, sight or skylight.
        x,y,z = center
        a,b,h = {'x':(y,z,x), 'y':(x,z,y), 'z':(x,y,z)}[axis]
        r = radius - min(.025,width*.25)
        rows = [(h-width/2,radius),(h+width/2,radius),(h+width/2,r),(h-width/2,r)]
        verts,faces = turned(a,b,rows,count,axis)
        del faces[:2]
        for i in range(count):
            j=(i+1)%count
            faces.append((3*count+i,3*count+j,j,i))
        self.w.mesh('Chased collar',verts,faces,'bronze' if lane==0 else 'steel',self.root,bevel=0)
        studies.finish(self.w.parts[-1], 'trim', (lane,center,radius,width,'xyz'.index(axis)))

    def strap(self, center, size, lane=1, angle=0):
        axes = np.array([(cos(angle),0,-sin(angle)),(0,1,0),(sin(angle),0,cos(angle))])
        _,cross,run = np.argsort(size)
        self.w.mesh('Inlay',*slab(center,size,angle),'steel' if lane else 'bronze',self.root,bevel=0)
        studies.finish(self.w.parts[-1], 'trim', (lane,center,axes[run],axes[cross]/size[cross]))

    def pipe(self, path, r, finish='copper', n=8):
        self.w.pipe('Conduit', path, r, finish, self.root, sides=n, bevel=.006, atlas=self.atlas)

    def beam(self, a, b, width, finish, depth=None):
        self.w.beam('Brace', a, b, width, depth or width, finish, self.root,
                    bevel=.014, atlas=self.atlas)

    def ring(self, p, r, tube, finish='gold', axis=(0,1,0), n=24):
        self.w.ring('Hoop', p, axis, r, tube, finish, self.root, segments=n,
                    sides=6, bevel=.004, atlas=self.atlas)

    def oval(self, p, radii, finish):
        self.w.oval('Finial', p, radii, finish, self.root, segments=12, rows=7,
                    relief=.003, atlas=self.atlas)

    def studs(self, x, z, y, radius, count=12, r=.055, axis='y'):
        for u, v in circle(count):
            self.drum(x+radius*u, z+radius*v, y-.035, y+.035, r, 'gold', 6, axis, .006)


def banner(parent, name, anchor, length, width):
    # Runtime cloth weights are local +X for streamers and -Y for house standards.
    w = parent.w
    flag = Foundry(w, w.group(name, anchor, parent.root), parent.atlas)
    x, y, z = anchor
    hanging = name.startswith('flag_house')

    def point(t, v, depth):
        notch = max(0, t-.69)*(1-abs(v))*.76
        run = length*(t-notch)
        cross = width*.5*v*(1-.32*t)
        billow = t*(.13*sin(9*t+v)+.06*cos(16*t-v))+depth
        if hanging:
            return x+billow, y-run, z+cross
        return x+run, y+cross-width*.5-.32*t*t, z+billow

    for a, b, mat in [(-1,-.87,'gold'), (-.87,-.67,'red'), (-.67,0,'navy'), (0,.67,'navy'),
                      (.67,.87,'red'), (.87,1,'gold')]:
        rows = []
        for i in range(17):
            t = i/16
            lo, hi = a+.004, b-.004
            vs = [lo, hi]
            row = [point(t,v,-.021) for v in vs]+[point(t,v,.021) for v in reversed(vs)]
            rows.append(row[::-1] if hanging else row)
        flag.add(ribbon(rows), mat, .004)
    for side in (-1,1):
        for k in range(2):
            rows = []
            for i in range(7):
                t = .08+.2*k+i*.055
                v = .51*(1-abs(i-3)/3)-.26
                row = [point(t,q,side*.037+d) for q,d in
                       ((v-.07,-.012),(v+.07,-.012),(v+.07,.012),(v-.07,.012))]
                rows.append(row[::-1] if hanging else row)
            flag.add(ribbon(rows), 'ivory', .003)
    flag.pour()


def floor(d):
    bed = d.w.box('Keel plate', (0,-.49,0), (24,.62,40), 'iron', d.root,
                  bevel=.065, atlas=d.atlas, density=.16)
    d.w.cut(bed, *slab((0,-.4,0), (2.52,2,2.52)))
    rng = Random(731)
    oak = [(1,.96,.93), (.87,.76,.69), (1.14,1.05,.94), (.98,.84,.71)]
    for i in range(48):
        x = i*.5-11.75
        runs = [(-20,-1.5),(1.5,20)] if abs(x)<1.5 else [(-20,20)]
        for start, end in runs:
            a = start
            while a < end:
                b = a + (rng.uniform(1.3,5.8) if a == start else rng.uniform(4,6.7))
                if b > end-1.4:
                    b = end
                tint = rng.choice(oak)
                studies.board(d, x, a, b, tint)
                d.drum(x,a+.12,-.018,.006,.042,'bronze',6,bevel=.004)
                a = b
    for s in (-1,1):
        d.box((s*1.84,0,0), (.1,.018,39.6), 'gold', bevel=.004)
        for z in (-14,-10,-6,-2,2,6,10,14):
            for x in (2,6,10):
                d.box((s*x,.002,z), (.39,.032,.39), 'iron', pi/4)
                d.drum(s*x,z,.015,.045,.103,'gold',8)
    for z in (-9,9):
        d.ring((0,0,z),1.32,.024,'bronze',n=40)
        for i,(u,v) in enumerate(circle(8)):
            r = 1.56 if i%2==0 else .86
            for side, mat in ((1,'gold'),(-1,'verdigris')):
                tri = [(0,0),(.24*side,.38),(0,r)]
                if side < 0:
                    tri.reverse()
                d.add(loft([[(a*v+b*u,y,z+a*u-b*v) for a,b in tri]
                            for y in (-.014,.012)]), mat, .004)


def bulwarks(d):
    # Continuous rubbing strakes below the rail; rope spans between cast knees.
    for side in (-1,1):
        for end, extent, length in ((False,12,40),(True,20,24)):
            def pos(a, y, out=0):
                q = side*(extent+out)
                return (a,y,q) if end else (q,y,a)

            def rail(a, y, out, span, height, depth, mat):
                d.box(pos(a,y,out), (span,height,depth) if end else (depth,height,span), mat)

            rail(0,-.82,0,length,.86,.48,'verdigris')
            rail(0,-1.29,0,length,.13,.59,'gold')
            rail(0,.12,-.08,length,.34,.47,'iron')
            rail(0,1.17,-.1,length,.13,.18,'bronze')
            rail(0,1.25,-.1,length,.045,.12,'gold')
            d.strap(pos(0,1.17,-.195), (length,.107,.018) if end else (.018,.107,length),0)
            d.strap(pos(0,.14,-.322), (length,.177,.029) if end else (.029,.177,length))
            for a in range(-length//2,length//2,4):
                x, _, z = pos(a+2,0,-.1)
                d.turn(x,z,[(-.08,.27),(.34,.27),(.54,.13),(1.26,.13)],'verdigris',8)
                d.drum(x,z,1.24,1.39,.18,'gold',8)
                d.pipe([pos(a+j,.86-.26*sin(j*pi/4),-.1) for j in range(5)],.049,'leather',6)
                rail(a+2,-.8,.25,3.81,.69,.12,'navy')
                for t in (.4,3.6):
                    u,h,v = pos(a+t,-.78,.32)
                    d.oval((u,h,v),(.085,.085,.085),'gold')
                rail(a,.63,-.08,.64,1.38,.56,'verdigris')
                rail(a,1.34,-.08,.75,.12,.65,'gold')
                rail(a,.6,.22,.39,.88,.08,'iron')
                if not end:
                    d.beam(pos(a,-.32,.16),pos(a,-4.3,-2.2),.47,'iron',.68)
                    d.beam(pos(a,-1.3,.12),pos(a,-3.84,-1.25),.24,'bronze')
        for j,z in enumerate((-16.9,16.9)):
            x = side*11.78
            d.turn(x,z,[(-1.6,.22),(-.92,.61),(.94,.61),(1.57,.39)],'navy',10)
            for h in (-.7,.25,1.42):
                d.drum(x,z,h,h+.12,.65 if h<1 else .53,'gold',10)
            mast(d,x,z,1.42,5.15)
            banner(d,f'flag_wind_{side+1}_{j*2}',(x,5.15,z),3.72,1.48)
        for z in (-8,8):
            x = side*12.52
            d.drum(x,-.38,z-1.62,z+1.62,.084,'gold',8,'z')
            for dz in (-1.28,1.28):
                d.beam((x,-.38,z+dz),(side*11.96,.14,z+dz),.12,'iron')
            name = 'port' if side<0 else 'star'
            banner(d,f'flag_house_{name}_{z+20}',(x,-.38,z),5.3,2.84)
        for h in (-1.64,-2.06):
            x = side*11.66
            d.pipe([(x-side*2,h-1,-17),(x,h,-15),(x,h,15),(x-side*2,h-1,17)],.16)
            for z in range(-14,15,4):
                d.drum(x,h,z-.09,z+.09,.212,'gold',8,'z')
        for z in (-19.92,19.92):
            d.turn(side*11.92,z,[(-1.5,.35),(-.8,.66),(1.3,.66),(1.64,.47)],'iron',8)
            d.drum(side*11.92,z,1.49,1.65,.57,'gold',8)


def saddle(d):
    # The mantle drops rapidly to either side of the spine. Carry the load
    # across that gap on cambered transverse frames and hanging tie straps.
    for z in range(-18,19,4):
        d.box((0,-1.23,z),(23.62,.92,.43),'iron')
        d.box((0,-1.73,z),(23.54,.14,.62),'bronze')
        for s in (-1,1):
            d.beam((s*11.46,-1.67,z),(s*6,-3.78,z),.4,'verdigris',.48)
            d.beam((s*8.93,-1.6,z),(s*8.93,-2.71,z),.28,'gold')
    for s in (-1,1):
        d.box((s*4,-1.65,0),(.75,1.72,39.78),'wood')
        for z in (-14,-2,14):
            path = [(s*11.76,-1.14,z),(s*11.87,-3.61,z),(s*10.92,-6.42,z),
                    (s*8.87,-8.54,z),(s*6.57,-9,z)]
            for a,b in zip(path,path[1:]):
                d.beam(a,b,1.14,'leather',.26)
            for x,y,_ in path[1:3]:
                d.box((x,y,z),(.49,.45,1.29),'bronze')
                d.drum(y,z,x-.311,x+.311,.161,'gold',8,'x')


def mast(d,x,z,base,top):
    d.turn(x,z,[(base,.19),(base+.46,.19),(base+.68,.095),(top+.13,.056)],'bronze',10)
    d.oval((x,top+.14,z),(.12,.19,.12),'gold')
    d.drum(x,z,base+.38,base+.5,.21,'gold',10)


def lantern(d,z,y,r,n):
    d.turn(0,z,[(y-.46,r*.78),(y-.18,r*1.13),(y,r*1.13)],'bronze',n)
    # Individual panes reveal a second circle of lamps and louvres.
    width = 2*r*sin(pi/n)
    for i,(u,v) in enumerate(circle(n)):
        a = i*tau/n-pi/2
        def bay(distance,height,size,key,tint=None):
            d.box((distance*u,y+height,z-distance*v),size,key,a,0,tint)
        bay(r*cos(pi/n),.59,(width-.078,1.14,.019),'glass')
        bay(r*cos(pi/n)+.018,.84,(width,.042,.06),'gold')
        bay(r*.52,.57,(width*.58,1.15,.075),'wood')
        bay(r*.59,.56,(width*.34,.67,.055),'ember',(.26,.24,.22))
        for h in (.35,.55,.75):bay(r*.63,h,(width*.42,.027,.04),'bronze')
        if i%2==0:
            bay(r*.78,.71,(.026,.93,.026),'bronze')
            bay(r*.78,.42,(.10,.24,.10),'ember')
            for h in (.29,.55):bay(r*.78,h,(.145,.033,.145),'gold')
    for u,v in circle(n,pi/n):
        d.drum(r*u,z+r*v,y,y+1.29,.085,'gold',6)
    d.turn(0,z,[(y+1.14,r*1.18),(y+1.3,r*1.18),(y+1.57,r*.8),
                (y+2,r*.52),(y+2.56,.18)],'verdigris',n)
    d.drum(0,z,y+1.12,y+1.21,r*1.21,'gold',n)
    d.ring((0,y+1.59,z),r*.78,.052)
    d.band((0,y-.09,z),r*1.14,.138,1,count=n)
    d.band((0,y+1.17,z),r*1.221,.078,0,count=n)


def side_windows(d,i):
    a=i*pi/4
    def bay(offset,r,y,size,key,tint=None):
        p=(r*cos(a)+offset*sin(a),y,17-r*sin(a)+offset*cos(a))
        d.box(p,size,key,a-pi/2,0,tint)
    bay(0,2.61,2.56,(1.82,1.52,.08),'wood')
    for offset in (-.56,0,.56):
        bay(offset,2.829,2.56,(.52,1.32,.018),'glass')
        bay(offset,2.68,2.61,(.35,.87,.032),'ember',(.32,.27,.19))
        for y in (2.34,2.62,2.9):bay(offset,2.72,y,(.38,.035,.04),'iron')
        bay(offset,2.865,2.96,(.528,.045,.052),'gold')
    for offset in (-.84,-.28,.28,.84):
        bay(offset,2.76,2.56,(.077,1.41,.31),'bronze')
        bay(offset,2.92,2.56,(.045,1.41,.03),'gold')
    for y in (1.85,3.27):
        bay(0,2.765,y,(1.9,.117,.42),'gold')
        d.strap((2.984*cos(a),y,17-2.984*sin(a)),(1.87,.081,.025),0,a-pi/2)


def castle(d):
    hull = d.w.mesh('Wheelhouse', *turned(0,17,[(-.14,3.06),(.64,3.06),(1,2.81),(3.78,2.68),(4.24,3)],8),
                    'navy', d.root, bevel=.016, atlas=d.atlas)
    d.w.cut(hull, *slab((0,2.56,14.46),(1.94,1.63,1.76)))
    studies.wheelhouse(d)
    for h,r in ((.58,3.12),(1.16,2.86),(3.68,2.79),(4.26,3.09)):
        d.drum(0,17,h,h+.12,r,'gold',8)
    for i,(u,v) in enumerate(circle(8)):
        a = i*pi/4
        if i != 2:side_windows(d,i)
        d.box((2.8*u,4.68,17-2.8*v),(1.38,.76,.46),'verdigris',a-pi/2)
        d.box((2.8*u,5.07,17-2.8*v),(1.44,.11,.54),'gold',a-pi/2)
    for s in (-1,1):
        for z in (14.94,19.06):
            x = s*2.06
            profile = [(0,.88),(.8,.88),(1.1,.7),(4.1,.61),(4.5,.79),(5.12,.79)]
            d.turn(x,z,profile,'navy',24)
            for h,r in ((.82,.9),(4.45,.84),(5.08,.83)):
                d.drum(x,z,h,h+.12,r,'gold',24)
            d.band((x,.34,z),.893,.168,1,count=24)
            d.turn(x,z,[(5.2,.73),(5.5,.5),(6.48,.08)],'copper',24)
            d.oval((x,6.48,z),(.13,.17,.13),'gold')
            d.pipe([(x,5.49,z),(x*.48,6.9,(z+17)/2),(0,10.13,17)],.04,'leather',6)
    d.turn(0,17,[(4.3,2.05),(4.78,2.05),(5.3,1.45),(6.3,1.38)],'iron',12)
    lantern(d,17,6.45,1.64,12)
    mast(d,0,17,8.84,11.92)
    banner(d,'flag_crow',(0,11.92,17),5.9,2.53)


def bridge(d):
    for i in range(25):
        d.box((0,-.09,(i-12)*.4),(3.22,.18,.382),'wood')
    for s in (-1,1):
        x = 1.52*s
        d.strap((x,.105,0),(.18,.023,10),3)
        d.box((x,-.24,0),(.32,.32,10.1),'iron')
        d.box((x,.04,0),(.23,.11,10),'gold')
        for z in (-4.8,0,4.8):
            h = 2.4 if z else 1.35
            d.turn(x,z,[(-.34,.23),(.32,.23),(.5,.13),(h,.1)],'verdigris',8)
            d.oval((x,h,z),(.15,.19,.15),'gold')
        for t in (-1,1):
            for h in (.59,1.13):
                d.pipe([(x,h+.97*(i/8)**2,t*.6*i) for i in range(9)],.06,'leather')
            for i in (2,4,6):
                d.drum(x,t*.6*i,.09,1.13+.97*(i/8)**2,.038,'bronze',6)


def hatch(d):
    frame = d.w.box('Coaming',(0,-.46,0),(3,1.08,3),'verdigris',d.root,bevel=.028,atlas=d.atlas)
    d.w.cut(frame,*slab((0,0,0),(2.46,3,2.46)))
    d.box((0,-1,0),(2.57,.14,2.57),'obsidian')
    for i in range(4):
        d.drum(-.19-i*.22,-1.12,-.51,.51,.046,'gold',8,'x')
    lid = Foundry(d.w,d.w.group('hatch_lid',(0,.13,1.32),d.root),d.atlas)
    lid.box((0,.134,0),(2.58,.106,2.58),'iron',bevel=.038)
    for i in range(9):
        lid.box(((i-4)*.27,.19,0),(.26,.04,2.41),'wood',bevel=.009)
    for s in (-1,1):
        d.drum(.13,1.32,s*.86-.26,s*.86+.26,.11,'gold',12,'x')
        d.strap((s*1.378,.088,0),(.181,.021,2.57),3)
        lid.strap((s*.86,.257,0),(.129,.022,2.45),1)
        d.drum(.18,1.32,s*.83-.32,s*.83+.32,.128,'steel',16,'x')
        d.band((s*.83,.18,1.32),.14,.147,0,'x',16)
        lid.box((s*.86,.223,.03),(.14,.052,2.49),'bronze')
        for i in range(9):
            d.drum(s*1.39,(i-4)*.32,.068,.108,.048,'gold',6)
            d.drum((i-4)*.32,s*1.39,.068,.108,.048,'gold',6)
        lid.box((0,.22,s*1.17),(2.47,.043,.1),'gold')
    lid.drum(0,0,.21,.26,.65,'verdigris')
    lid.ring((0,.26,0),.59,.035)
    lid.ring((0,.339,0),.359,.042,'red')
    for i in range(3):
        lid.box((0,.33,0),(.72,.053,.049),'gold',i*pi/3)
    lid.drum(0,0,.24,.37,.13,'bronze',8)
    lid.pour()


def helm(d):
    d.band((0,.065,0),1.181,.107,1,count=24)
    d.band((0,.83,0),.364,.102,0,count=20)
    d.turn(0,0,[(0,1.16),(.12,1.16),(.26,.86),(.36,.81)],'verdigris')
    d.studs(0,0,.125,1)
    d.turn(0,0,[(.28,.55),(.7,.34),(1.31,.32),(1.48,.42)],'bronze',10)
    d.drum(0,1.34,-.39,.57,.2,'iron',12,'z')
    for s in (-1,1):
        d.pipe([(s*.34,.3,0),(s*.61,.46,0),(s*.61,1.09,0),(s*.89,1.35,0)],.082)
        d.drum(s*.88,1.35,-.16,.17,.247,'gold',14,'z')
        d.drum(s*.88,1.35,.17,.189,.188,'ivory',14,'z')
        d.beam((s*.88,1.29,.2),(s*.79,1.46,.2),.027,'red')
    wheel = Foundry(d.w,d.w.group('wheel',(0,1.34,.6),d.root),d.atlas)
    wheel.ring((0,1.34,.6),.639,.079,'wood',(0,0,1),32)
    wheel.ring((0,1.34,.668),.638,.019,'gold',(0,0,1),32)
    wheel.drum(0,1.34,.49,.74,.21,'gold',16,'z')
    wheel.drum(0,1.34,.73,.78,.136,'jade',8,'z')
    for u,v in circle(8):
        wheel.pipe([(r*u,1.34+r*v,.6) for r in (.12,.28,.57,.75,.85,.93)],
                   [.075,.05,.042,.036,.067,.047],'wood')
        wheel.oval((.64*u,1.34+.64*v,.6),(.089,.089,.09),'gold')
    wheel.pour()


def foundation(d):
    d.band((0,.084,0),1.777,.106,1,count=8)
    d.turn(0,0,[(0,1.76),(.15,1.76),(.31,1.56)],'iron',8)
    d.drum(0,0,.24,.33,1.61,'bronze',8)
    d.drum(0,0,.32,.39,1.48,'verdigris',12)
    d.studs(0,0,.39,1.33)
    for s in (-1,1):
        for t in (-1,1):
            d.turn(s*1.24,t*1.24,[(0,.37),(.29,.37),(.43,.24)],'iron',8)
            d.drum(s*1.24,t*1.24,.42,.51,.158,'gold',6)


def stack(d,x,z,y,top,r):
    d.bore('Flared smokestack',x,z,[(y,r*1.14),(y+.32,r*1.14),(y+.55,r*.9),
           (top-.58,r*.84),(top-.21,r*1.21),(top,r*1.21)],'iron',
           [(top-.85,r*.66),(top-.33,r*.66),(top+.07,r*.96)],n=28)
    d.band((x,top-.147,z),r*1.219,.114,1,count=28)
    d.drum(x,z,top-.844,top-.81,r*.66,'obsidian')
    d.ring((x,top-.055,z),r*1.19,.058)
    d.drum(x,z,y+.25,y+.34,r*1.2,'gold')
    for h,mat in ((top-.83,'copper'),(top-.62,'gold')):
        d.ring((x,h,z),r*.87,.047,mat,n=16)
    for u,v in circle(8):
        d.drum(x+u*r*.91,z+v*r*.91,y+.32,top-.76,.037,'bronze',6)


def gauge(d,x,y,z,r):
    d.drum(x,y,z-.19,z,r,'bronze',28,'z')
    d.drum(x,y,z,z+.024,r*.84,'ivory',28,'z')
    d.ring((x,y,z+.022),r*.9,.028,'gold',(0,0,1),32)
    for i in range(19):
        a=(i-3)*pi/12
        d.beam((x+r*.62*cos(a),y+r*.62*sin(a),z+.028),
               (x+r*.79*cos(a),y+r*.79*sin(a),z+.028),.011,'red' if i<3 else 'iron')
    for u,v in circle(12)[:7]:
        d.drum(x+r*.65*u,y+r*.65*v,z+.02,z+.047,.024,'iron',6,'z',.004)
    d.beam((x-r*.12,y-r*.16,z+.05),(x+r*.38,y+r*.55,z+.05),.04,'red')


def furnace(d,forge):
    furnace = d.w.mesh('Firebox',*turned(0,0,[(.36,1.28),(.61,1.38),(1.77,1.38),
                        (2.22,1.23),(2.59,.89 if forge else 1.1)],36),
                       'slate' if forge else 'copper',d.root,bevel=.025)
    d.w.cut(furnace,*turned(0,1.23,[(.84,.517),(1.64,.517)],28,'z'))
    d.band((0,.67,0),1.398,.139,1,count=36)
    d.band((0,1.774,0),1.397,.075,2,count=36)
    d.band((0,1.88,0),1.447,.1,0,count=36)
    for i,(u,v) in enumerate(circle(12)):
        if v < -.8:continue
        d.strap((1.385*u,1.238,-1.385*v),(.034,.978,.107),1,i*tau/12)
    # Set the heat behind the iron grate, hotter near the foot of the firebox.
    d.add(turned(0,1.23,[(.85,.51),(.91,.51)],28,'z'),'ember',.009,
          (1,.49,.19) if forge else (.28,.067,.015))
    for i in range(5):
        d.box(((i-2)*.144,1.018+.024*(i%2),.949),(.132,.091,.065),'ember',.09*(i-2),.009)
    d.ring((0,1.23,1.32),.523,.078,'gold',(0,0,1),32)
    d.studs(0,1.23,1.381,.523,10,.043,'z')
    for i in range(-2,3):
        h = (.51**2-(i*.17)**2)**.5
        d.drum(i*.17,1.2,1.23-h,1.23+h,.038,'iron',6)
    for h,r in ((.51,1.44),(1.82,1.43),(2.18,1.28)):
        d.drum(0,0,h,h+.117,r,'iron',20)
        d.ring((0,h+.07,0),r,.028)
    for s in (-1,1):
        d.pipe([(s*.51,.54,-.83),(s*1.29,.54,-.83),(s*1.56,.79,-.83),
                (s*1.56,2.16,-.83),(s*1.23,2.57,-.69),(s*.44,2.57,-.34)],.126)
        for h in (.91,1.93):
            d.drum(s*1.56,-.83,h,h+.136,.189,'gold',10)
        d.turn(s*1.21,.72,[(.42,.18),(.64,.314),(1.57,.314),(1.84,.19)],'bronze',22)
        d.band((s*1.21,1.385,.72),.325,.094,0,count=22)
        d.pipe([(s*1.21,1.78,.72),(s*1.21,2.29,.72),(s*.83,2.64,.63),
                (s*.52,2.64,.36)],.078,'gold')
    if forge:
        d.turn(0,.34,[(2.28,.88),(2.59,.98),(2.89,.64)],'bronze',12)
        stack(d,0,.34,2.76,4.28,.55)
        d.box((0,.63,1.38),(1.57,.19,.64),'iron')
        for s in (-1,1):
            d.turn(s*.73,-.83,[(2.16,.24),(2.94,.28),(3.28,.14)],'copper',10)
            d.ring((s*.73,2.92,-.83),.28,.036)
        for i in range(7):
            d.box(((i-3)*.17,.75,1.42),(.12,.063,.49),'ember')
    else:
        d.oval((0,2.42,0),(1.16,.57,1.16),'verdigris')
        for x,top in ((-.56,5.88),(.56,4.96)):
            stack(d,x,.38,2.52,top,.399)
        gauge(d,0,2.23,1.38,.335)
        d.pipe([(-.56,3.52,.38),(-.56,3.52,-.48),(-.31,3.52,-.76),
                (.31,3.52,-.76),(.56,3.52,-.48),(.56,3.52,.38)],.098)
        d.ring((0,3.52,-.91),.272,.036,'red',(0,0,1),16)
        d.drum(0,3.52,-.98,-.73,.081,'gold',8,'z')
        for i in range(3):
            u,v = circle(6)[i]
            d.beam((-.27*u,3.52-.27*v,-.91),(.27*u,3.52+.27*v,-.91),.043,'red')


def artillery(d,aa):
    w = d.w
    key = 'flak' if aa else 'turret'
    yaw = Foundry(w,w.group(key+'_base',(0,.87,0),d.root))
    gun = Foundry(w,w.group(key+'_barrel',(0,1.79,0),yaw.root))
    d.turn(0,0,[(.38,1.26),(.57,1.26),(.75,1.05),(.84,1.05)],'iron',32)
    d.band((0,.469,0),1.278,.097,1)
    yaw.band((0,.904,0),1.177,.084,0)
    d.ring((0,.76,0),1.062,.051)
    for i,(u,v) in enumerate(circle(24)):
        d.box((1.236*u,.56,-1.236*v),(.16,.16,.099),'bronze',i*tau/24)
    yaw.drum(0,0,.831,.97,1.16,'verdigris',20)
    yaw.studs(0,0,.974,1.04,16)
    for side in (-1,1):
        x = side*.833
        yaw.add(loft([[(x+a,y,z) for a,z in ((-r,b),(r,b),(r,-b),(-r,-b))]
                      for y,r,b in ((.94,.18,.68),(1.18,.17,.57),(1.88,.122,.304))]),'navy')
        yaw.drum(1.79,0,x-.19,x+.19,.38,'bronze',24,'x')
        yaw.drum(1.79,0,x-.23,x+.23,.24,'gold',20,'x')
        yaw.drum(1.79,0,x-.26,x+.26,.131,'iron',6,'x')
        yaw.pipe([(x,1.16,.35),(x,1.35,.69),(x,1.79,.79),(x,1.88,.26)],.067)
        if aa:
            yaw.box((side*1.143,1.56,.16),(.32,.68,.79),'verdigris')
            for j in range(5):
                yaw.turn(side*1.14,j*.147-.14,[(1.84,.062),(2.13,.062),(2.29,.017)],'gold',8)
    gun.drum(1.79,0,-.86,.86,.181,'iron',12,'x')
    gun.turn(0,1.79,[(-.43,.476),(-.29,.64),(.48,.64),(.73,.48)],'navy',28,'z')
    gun.band((0,1.79,.378),.657,.142,1,'z',28)
    gun.band((0,1.79,-.206),.654,.097,0,'z',28)
    gun.drum(0,1.79,.69,.82,.5,'bronze',12,'z')
    gun.drum(0,1.79,.81,.91,.337,'iron',8,'z')
    gun.studs(0,1.79,.82,.413,10,.043,'z')
    for x in (-.468,.468):
        gun.drum(x,2.091,-.81,.51,.144,'bronze',10,'z')
        gun.drum(x,2.091,-1.21,-.805,.085,'steel',10,'z')
    if aa:
        for x in (-.283,.283):
            gun.bore('Autocannon',x,1.79,[(-1.96,.201),(-1.75,.201),(-1.66,.136),
                     (-1.04,.136),(-.88,.229),(-.21,.229)],'steel',
                     [(-2.04,.098),(-1.43,.098)],'z',20)
            gun.band((x,1.79,-.438),.236,.119,1,'z',20)
            for j in range(4):
                z = -1.09+j*.149
                gun.drum(x,1.79,z,z+.067,.255,'iron',12,'z')
            gun.ring((x,1.79,-1.87),.2,.027,'gold',(0,0,1),12)
        gun.ring((0,2.61,.26),.203,.024,'gold',(0,0,1),16)
        gun.box((0,2.564,.26),(.027,.51,.028),'bronze')
        gun.box((0,2.61,.26),(.418,.027,.028),'bronze')
    else:
        gun.bore('Bombard',0,1.79,[(-2,.454),(-1.74,.454),(-1.64,.369),
                 (-1.23,.368),(-.72,.49),(-.31,.53)],'iron',
                 [(-2.12,.332),(-1.86,.269),(-.77,.269)],'z',32)
        gun.band((0,1.79,-1.828),.467,.114,0,'z')
        gun.band((0,1.79,-1.424),.376,.156,1,'z')
        gun.drum(0,1.79,-.83,-.79,.274,'obsidian',24,'z')
        gun.ring((0,1.79,-2),.412,.014,'bronze',(0,0,1),32)
        for z,r in ((-1.927,.455),(-1.694,.403),(-1.15,.398),(-.65,.512),(-.422,.54)):
            gun.ring((0,1.79,z),r,.041,'gold',(0,0,1),20)
        for u,v in circle(8):
            gun.beam((u*.367,1.79+v*.367,-1.22),(u*.5,1.79+v*.5,-.69),.052,'bronze')
        gun.drum(0,2.431,-.66,.51,.131,'bronze',10,'z')
        gun.drum(0,2.431,.49,.56,.095,'glass',10,'z')
    yaw.pour()
    gun.pour()


def turbine(d):
    d.turn(0,0,[(.36,.94),(.84,.91),(1.18,.61),(3.49,.328)],'navy',24)
    for height,radius,width,lane in ((.59,.945,.171,1),(1.17,.628,.066,2),
                                     (1.81,.557,.14,0),(2.43,.483,.138,1)):
        d.band((0,height,0),radius,width,lane,count=24)
    for h,r in ((.83,.94),(1.34,.604),(2.7,.466)):
        d.drum(0,0,h,h+.14,r,'gold',12)
    for s in (-1,1):
        d.pipe([(s*1.21,.39,.71),(s*.87,.93,.71),(s*.42,2.98,.71),
                (s*.31,3.51,.49)],.136)
    d.turn(0,3.56,[(-.66,.35),(-.43,.51),(.68,.51),(1.18,.31),(1.44,.085)],'verdigris',16,'z')
    d.drum(0,3.56,-.83,-.52,.208,'steel',12,'z')
    d.ring((0,3.56,.64),.512,.062,'gold',(0,0,1))
    rotor = Foundry(d.w,d.w.group('rotor',(0,3.56,-.76),d.root))
    rotor.turn(0,3.56,[(-1.36,.064),(-1.21,.298),(-.98,.419),(-.69,.381)],'copper',16,'z')
    rotor.ring((0,3.56,-.99),.428,.052,'gold',(0,0,1))
    rotor.ring((0,3.56,-.84),1.81,.036,'bronze',(0,0,1),40)
    rotor.drum(0,3.56,-1.39,-1.27,.165,'navy',16,'z')
    rotor.ring((0,3.56,-1.382),.153,.019,'gold',(0,0,1),24)
    rotor.drum(0,3.56,-1.417,-1.378,.08,'gold',8,'z',.008)
    for u,v in circle(9):
        rotor.drum(.257*u,3.56+.257*v,-1.277,-1.205,.032,'gold',6,'z',.004)
    for i in range(9):
        rows = []
        for r,b,t,skew in studies.BLADE:
            a = i*tau/9+skew
            rows.append([(r*cos(a)-u*sin(a),3.56+r*sin(a)+u*cos(a),-.875+v+u*t/b)
                         for u,v in ((-b,-.031),(b,-.031),(b,.031),(-b,.031))])
        rotor.add(ribbon(rows),'ivory' if i%3 else 'red')
        rotor.pipe([row[3] for row in rows],.031,'gold',6)
    rotor.pour()


def watch(d):
    d.turn(0,0,[(.35,.86),(1.28,.62),(5.39,.317)],'wood',10)
    for s in (-1,1):
        for t in (-1,1):
            d.beam((s*1.24,.42,t*1.24),(s*.61,5,t*.61),.236,'iron')
            d.beam((s*.68,4.19,t*.68),(s*1.26,5.27,t*1.26),.16,'gold')
            for h in (.63,2.67):
                r = 1.23-(h-.63)*.14
                d.beam((s*r,h,t*r),(-s*(r-.269),h+1.96,t*(r-.269)),.106,'bronze')
        d.drum(s*.37,1.29,.35,5.25,.059,'bronze',8)
    for i in range(14):
        d.drum(.61+i*.326,1.29,-.38,.38,.046,'steel',6,'x')
    for h,r in ((.68,1.38),(2.68,1.13),(4.66,.86)):
        for s in (-1,1):
            d.strap((0,h,s*(r+.084)),(2*r,.115,.02),1)
            d.strap((s*(r+.084),h,0),(.02,.115,2*r),1)
            d.box((0,h,s*r),(2*r,.14,.16),'verdigris')
            d.box((s*r,h,0),(.16,.14,2*r),'verdigris')
    d.turn(0,0,[(4.85,.87),(5.29,1.93),(5.56,1.93)],'navy',12)
    d.drum(0,0,5.51,5.64,1.965,'gold',12)
    d.band((0,5.397,0),1.947,.18,1,count=12)
    for i,(u,v) in enumerate(circle(12)):
        d.box((u*1.77,5.99,-v*1.77),(.216,.79,.764),'verdigris',i*tau/12)
    d.ring((0,6.41,0),1.79,.077)
    lantern(d,0,5.94,1.11,10)
    mast(d,0,0,8.24,10.13)
    banner(d,'flag_sentry',(0,10.13,0),2.81,.52)
    banner(d,'flag_vane',(0,9.55,0),1.85,.51)


def hook(d):
    for s in (-1,1):
        d.band((s*.81,1.33,.64),.784,.113,1,'x',24)
        d.beam((s*1.24,.38,.86),(s*.32,5.7,.57),.296,'verdigris')
        d.beam((s*1.24,.38,-.86),(s*.32,4.55,.64),.19,'iron')
        d.beam((s*.32,4.53,.64),(s*.32,5.82,-1.39),.163,'gold')
        d.beam((s*.32,5.44,.59),(s*.32,5.82,-1.39),.197,'iron')
        d.drum(1.33,.64,s*.81-.07,s*.81+.07,.77,'bronze',24,'x')
        d.drum(1.33,.64,s*.81-.18,s*.81+.18,.264,'gold',10,'x')
        d.pipe([(s*.69,1.42,1.11),(s*.31,6.65,.76),(s*.25,6.06,-1.38)],.05,'leather')
    d.drum(1.33,.64,-.79,.79,.476,'iron',16,'x')
    for i in range(14):
        d.ring((i*.106-.69,1.33,.64),.487,.056,'leather',(1,0,0),14)
    d.turn(0,.69,[(4.71,.46),(5.54,.46),(6.74,.18)],'copper',8)
    d.drum(6.61,.69,-.386,.386,.166,'gold',10,'x')
    d.drum(5.82,-1.34,-.38,.38,.31,'bronze',14,'x')
    d.pipe([(0,5.82,-1.53),(0,3.46,-1.53)],.071,'leather')
    d.turn(0,-1.53,[(3.24,.11),(3.42,.31),(3.85,.31),(4.08,.106)],'red',8)
    # Round the forged elbow without shortening the hook's point or shank.
    hook = np.array([(0,3.41,.1),(0,3,.119),(-.293,2.79,.156),(-.32,2.44,.174),
                     (0,2.19,.15),(.317,2.27,.131),(.52,2.73,.027)])
    for _ in range(2):
        a,b = hook[:-1],hook[1:]
        hook = np.vstack([a[0],np.stack((.75*a+.25*b,.25*a+.75*b),axis=1).reshape(-1,3),b[-1]])
    d.pipe([(x,y,-1.53) for x,y,_ in hook], hook[:,2].tolist(), 'gold', 14)


def wall(d):
    d.turn(0,0,[(.37,1.36),(.86,1.53),(2.68,1.322),(2.91,1.56)],'navy',8)
    for i,(u,v) in enumerate(circle(8)):
        a = i*pi/4
        d.strap((1.548*u,1.43,-1.548*v),(.038,1.33,.18),1,a)
        d.strap((1.565*u,3.15,-1.565*v),(.03,.104,.729),0,a)
        for r,y,size,mat in ((1.38,1.39,(.19,1.82,.987),'verdigris'),
                             (1.49,1.46,(.093,1.44,.71),'iron'),
                             (1.32,3.15,(.46,.702,.766),'verdigris'),
                             (1.32,3.49,(.53,.112,.823),'gold')):
            d.box((r*u,y,-r*v),size,mat,a)
        for h in (.944,1.94):
            d.oval((1.528*u,h,-1.528*v),(.091,.091,.091),'gold')
    for h,r in ((.58,1.65),(2.32,1.54),(2.81,1.64)):
        d.drum(0,0,h,h+.142,r,'bronze',8)
    d.drum(0,0,2.93,3,.97,'iron',12)
    d.studs(0,0,3,.81)


def build(w):
    deck = Foundry(w,w.group('deck'),'deckwork')
    floor(deck)
    bulwarks(deck)
    saddle(deck)
    castle(deck)
    deck.pour()
    for make in (bridge,hatch,helm):
        d = Foundry(w,w.group(make.__name__),'deckwork')
        make(d)
        d.pour()
    for name,make in [('turbine',turbine),('watch',watch),('hook',hook),('wall',wall),
                      ('boiler',lambda d: furnace(d,False)),('forge',lambda d: furnace(d,True)),
                      ('cannon',lambda d: artillery(d,False)),('flak',lambda d: artillery(d,True))]:
        d = Foundry(w,w.group(name))
        foundation(d)
        make(d)
        d.pour()
