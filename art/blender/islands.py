"""The broken cloisters. Coordinates are absolute, Y up, in metres."""

from math import cos, sin, pi, tau, sqrt
from random import Random


def _loft(rows):
    # Each cross-section winds toward the start of the sweep.
    n = len(rows[0])
    verts = [v for row in rows for v in row]
    faces = [list(range(n)), list(reversed(range(len(verts)-n, len(verts))))]
    for k in range(0, len(verts)-n, n):
        for i in range(n):
            a, b = k+i, k+(i+1) % n
            faces.append([a, a+n, b+n, b])
    return verts, faces


def _round(x, z, profile, n, phase=0):
    return _loft([[(x+r*cos(phase+tau*i/n), y, z+r*sin(phase+tau*i/n))
                   for i in range(n)] for y, r in profile])


def _wall(outline, z, depth):
    return _loft([[(x, y, d) for x, y in outline] for d in (z+depth/2, z-depth/2)])


def _stem(path, n=6):
    rows = []
    for i, (x, y, z, r) in enumerate(path):
        a, b = path[max(0, i-1)], path[min(i+1, len(path)-1)]
        dx, dy, dz = (b[j]-a[j] for j in range(3))
        # Parallel transport the first spoke around bends.
        if not rows:
            u = (0, 0, 1) if abs(dz) < abs(dx)+abs(dy) else (1, 0, 0)
        norm = sqrt(dx*dx+dy*dy+dz*dz)
        d = (dx/norm, dy/norm, dz/norm)
        dot = sum(p*q for p, q in zip(d, u))
        u = [p-dot*q for p, q in zip(u, d)]
        length = sqrt(sum(p*p for p in u))
        u = [p/length for p in u]
        v = [u[j-2]*d[j-1]-u[j-1]*d[j-2] for j in range(3)]
        rows.append([tuple(c+r*(u[j]*cos(tau*k/n)+v[j]*sin(tau*k/n))
                           for j, c in enumerate((x, y, z))) for k in range(n)])
    return _loft(rows)


class _Stonework:
    def __init__(self, w, name, radius):
        self.w = w
        self.root = w.group('island_'+name)
        self.r = radius
        self.rng = Random(711+radius)
        self.batches = {}

    def put(self, label, shape, finish, bevel=.025, **options):
        verts, faces = self.batches.setdefault((label, finish, bevel, tuple(options.items())), ([], []))
        start = len(verts)
        verts.extend(shape[0])
        faces.extend([[start+i for i in face] for face in shape[1]])

    def finish(self):
        for (label, mat, bevel, options), (verts, faces) in self.batches.items():
            self.w.mesh(label, verts, faces, mat, self.root, bevel=bevel, **dict(options))

    def terrace(self):
        r, rng = self.r, self.rng
        self.put('Landing bed', _round(0, 0, [(-.85, r*.98), (-.09, r)], 48), 'slate', .065)
        self.put('Compass', _round(0, 0, [(-.14, .24*r), (0, .24*r)], 32), 'paving')
        for ring, (inner, outer, count) in enumerate(((.24, .48, 16), (.48, .74, 24), (.74, 1, 32))):
            for i in range(count):
                a = tau*(i+.35*ring)/count
                b = a+tau/count
                rim = outer*r-(rng.uniform(0, .055*r) if ring == 2 else 0)
                self.put('Radial flags', _loft([[(d*cos(t), y, d*sin(t)) for t, d in
                         ((a+.001, inner*r+.02), (a+.001, rim), (b-.001, rim), (b-.001, inner*r+.02))]
                         for y in (-.135, rng.uniform(-.014, 0))]), 'paving', .022,
                         tint=((1, .97, .9), (.83, .88, .91), (.75, .8, .8))[ring])
            for i in range(32):
                a, b = tau*i/32, tau*(i+1)/32-.002
                self.put('Inlaid meridians', _loft([[(d*cos(t), y, d*sin(t)) for t, d in
                         ((a, inner*r-.06), (a, inner*r+.08), (b, inner*r+.08), (b, inner*r-.06))]
                         for y in (-.07, .014)]), 'bronze', .009, density=1.4)

        # Broad fault planes continue through several beds before shearing off.
        for layer, (top, bottom, width, foot, mat) in enumerate((
                (-.42, -.28*r, 1, .89, 'rock'), (-.21*r, -.4*r, .95, .78, 'slate'),
                (-.32*r, -.7*r, .85, .51, 'rock'), (-.58*r, -1.28*r, .58, .09, 'obsidian'))):
            rows = [[], [], []]
            for i in range(28):
                a = tau*i/28
                fault = rng.uniform(.92, 1.08)
                for row, y, scale in zip(rows, (bottom, .72*top+.28*bottom, top), (foot, width*1.04, width)):
                    d = r*scale*fault
                    row.append((d*cos(a)+.14*y, y*rng.uniform(.94, 1.06), d*sin(a)-.08*y))
            self.put('Fault beds', _loft(rows), mat, relief=.012*r, density=.24)
        for i in range(29):
            a = tau*i/29
            size = rng.uniform(.105, .225)*r
            offset = rng.uniform(.7, .92)*r
            depth = rng.uniform(.38, 1.17)*r
            rows = [[], [], [], []]
            for j in range(7):
                t = tau*j/7+a
                f = size*rng.uniform(.74, 1.23)
                for row, h, width in zip(rows, (1, .49, .21, .08), (.09, .78, 1, .81)):
                    d = offset*(1-.29*h)
                    row.append((d*cos(a)+width*f*cos(t), -depth*h*(1+.19*sin(2*t)),
                                d*sin(a)+width*f*sin(t)+depth*h*.1))
            self.put('Hanging basalt', _loft(rows), ('rock', 'slate', 'rock')[i % 3],
                     relief=.007*r, density=.32)
            if i % 3 == 0:
                for j in range(3):
                    t = a+.073*(j-1)
                    self.gem(.97*r*cos(t), -.27*r, .97*r*sin(t), size*(.62-.13*j), t)
            if i % 2:
                self.vine(a, rng.uniform(.27, .86)*r)

    def gem(self, x, y, z, s, a):
        shape = _loft([[(x+s*(h*.54*cos(a)+w*cos(tau*i/5)), y+h*s,
                         z+s*(h*.54*sin(a)+w*sin(tau*i/5))) for i in range(5)]
                       for h, w in ((-1, .035), (-.24, .31), (.51, .27), (1, .026))])
        self.put('Dawn ore', shape, 'ember', .012, atlas='crystal')

    def vine(self, a, length):
        path = []
        for j in range(8):
            t = j/7
            d = self.r*(.94+.17*sin(min(1, t*4)*pi/2))
            x, z = d*cos(a)+.35*sin(j), d*sin(a)+.35*cos(j)
            y = .09-length*t
            path.append((x, y, z, .105-.065*t))
            self.frond(x, y, z, a+(-1)**j*1.2, .78+.25*sin(j), -.54, 'moss')
        self.put('Trailing ivy', _stem(path, 5), 'moss', relief=.009, atlas='gardens')

    def frond(self, x, y, z, a, s, droop, mat):
        # Folded blade: raised midrib, asymmetrical shoulders and a swept tip.
        rows = []
        for t, w, lift in ((0, .045, 0), (.38, .32, .18), (.77, .22, .14), (1, .018, 0)):
            rows.append([(x+s*(t*cos(a)-u*sin(a)), y+s*(lift+droop*t*t+h),
                          z+s*(t*sin(a)+u*cos(a))) for u, h in
                         ((-w, 0), (0, -.16*w), (w, .12*w), (0, .48*w))])
        self.put('Folded sprays', _loft(rows), mat, relief=.012, atlas='gardens',
                 tint=(1, .65, .34) if mat == 'leaf' else (.78, 1, .86))

    def tree(self, x, z, s, wind):
        def branch(points):
            path = [(x+wind*s*u, s*v, z+s*d, s*r) for u, v, d, r in points]
            self.put('Storm pine', _stem(path, 8), 'bark', relief=.043, atlas='gardens')
            return path[-1][:3]

        branch([(0, -.08, 0, .23), (-.14, .21, .03, .15), (-.16, .37, .11, .128),
                (.09, .53, .09, .108), (.27, .64, -.05, .077), (.21, .82, -.12, .058),
                (.38, .95, -.08, .038), (.66, 1, .03, .019)])
        for j in range(6):
            a = tau*j/6
            branch([(-.1, .24, .04, .092), (.16*cos(a), .07, .16*sin(a), .067),
                    (.36*cos(a+.3), .018, .36*sin(a+.3), .029),
                    (.49*cos(a), -.014, .49*sin(a), .009)])
        for i, (u, v, d, end, height, reach) in enumerate((
                (-.14, .37, .1, -.37, .62, .22), (.09, .53, .09, .58, .64, .43),
                (.27, .64, -.05, .87, .81, -.3), (.21, .82, -.12, .09, .98, -.32),
                (.38, .95, -.08, .68, 1.06, .04))):
            tip = branch([(u, v, d, .065), (.56*u+.44*end, v+.028, reach*.7, .047),
                          (end-.13, height-.035, reach, .034), (end, height, reach, .014)])
            for j in range(12):
                a = j*2.4
                scale = self.rng.uniform(.29, .49)*s
                self.frond(*tip, a, scale*(1+.37*wind*cos(a)), .08-.05*j,
                           'leaf' if j < 5 else ('jade' if i % 2 else 'moss'))

    def pier(self, x, z, h, s, broken=False):
        for mat, profile in (
                ('slate', [(-.1, 1.44), (.28, 1.44), (.45, 1.25)]),
                ('stone', [(.38, 1.21), (.6, 1.21), (.78, .92), (1.12, .82)]),
                ('bronze', [(.76, .95), (.86, 1), (.99, .95)])):
            self.put('Attic bases', _round(x, z, [(y*s, r*s) for y, r in profile], 12),
                     mat, .041, density=1.5)
        rows = [[], [], []]
        for i in range(36):
            a = tau*i/36
            flute = .85 if i % 3 == 1 else 1
            chip = self.rng.uniform(-.54, .23)*s if broken else 0
            for row, y, width in zip(rows, (.91*s, h*.47, h+chip), (.84, .79, .69)):
                row.append((x+s*width*flute*cos(a), y, z+s*width*flute*sin(a)))
        points, faces = _loft(rows)
        if broken:
            # Give the irregular fracture a shared triangulation. Otherwise
            # the two bevel stacks tessellate a twisted 36-gon independently.
            rim = faces.pop(1)
            center = len(points)
            points.append((x, sum(p[1] for p in rows[-1])/len(rim), z))
            faces.extend((center, rim[i-1], k) for i, k in enumerate(rim))
        self.put('Reeded drums', (points, faces), 'stone', .034, density=1.2)
        if broken:
            return
        for mat, profile in (('bronze', [(-.84, .74), (-.7, .82), (-.58, .77)]),
                             ('stone', [(-.62, .74), (-.27, 1.13), (-.16, 1.14), (0, 1.32)])):
            self.put('Bell capitals', _round(x, z, [(h+y*s, r*s) for y, r in profile], 16), mat, .036)
        for sign in (-1, 1):
            for face in (-1, 1):
                path = []
                for j in range(14):
                    t = j/13
                    a, r = 2.6+tau*1.21*t, .59-.49*t
                    path.append((x+sign*s*(.91+r*cos(a)), h+s*(-.39+r*sin(a)),
                                 z+face*.84*s, s*(.113-.047*t)))
                self.put('Gilt volutes', _stem(path, 6), 'bronze', .014, smooth=True, density=1.4)

    def gate(self, x, z, h, radius, s, broken=False):
        for side in (-1, 1):
            ruin = broken and side == 1
            self.pier(x+side*(radius+.65*s), z, h*.46 if ruin else h, s, ruin)
        if broken:
            rib = [(x+d*cos(pi*i/19), h+d*sin(pi*i/19))
                   for d, steps in ((radius+.79*s, range(11, 20)), (radius, range(19, 10, -1)))
                   for i in steps]
            self.put('Exposed arch core', _wall(rib, z, 1.45*s), 'slate', .035)
        else:
            edge, crown = radius+1.37*s, h+radius+1.25*s
            outline = [(x-edge, h-.08), (x+edge, h-.08), (x+edge, crown-1.33*s),
                       (x+.52*radius, crown), (x+.22*radius, crown-.38*s),
                       (x, crown+.44*s), (x-.44*radius, crown), (x-edge, crown-1.44*s)]
            wall = self.w.mesh('Carved tympanum', *_wall(outline, z, 1.52*s), 'stone', self.root, bevel=.07)
            arch = [(x-radius, h-s), (x+radius, h-s)] + [
                (x+radius*cos(pi*i/24), h+radius*sin(pi*i/24)) for i in range(25)]
            self.w.cut(wall, *_wall(arch, z, 3*s))
            for side in (-1, 1):
                cx, cy = x+side*(radius+.1*s), h+.62*radius
                self.w.cut(wall, *_wall([(cx+.43*s*cos(tau*i/8), cy+.59*s*sin(tau*i/8))
                                         for i in range(8)], z, 3*s))
            self.gem(x, crown+.31*s, z, 1.27*s, 0)
        for i in range(11 if broken else 0, 19):
            a, b = pi*i/19+.004, pi*(i+1)/19-.004
            outer = radius+s*(1.36 if i == 9 else .93)
            inner = radius-.1*s
            outline = [(x+d*cos(t), h+d*sin(t)) for d, t in
                       ((inner, a), (outer, a), (outer, b), (inner, b))]
            self.put('Voussoirs', _wall(outline, z, 1.94*s), 'paving' if i % 3 else 'stone', .047)
            for face in (-1, 1):
                lip = [(x+d*cos(t), h+d*sin(t)) for d, t in
                       ((inner, a), (inner+.16*s, a), (inner+.16*s, b), (inner, b))]
                self.put('Archivolt', _wall(lip, z+face*.98*s, .11*s), 'bronze', .014)


def build(w):
    isle = _Stonework(w, 'small', 11)
    isle.terrace()
    isle.gate(-1, -6.9, 8, 3.5, 1, broken=True)
    isle.tree(7, 1.4, 7.2, 1)
    isle.pier(-7, 3, 3.7, 1.2, broken=True)
    isle.finish()

    isle = _Stonework(w, 'medium', 20)
    isle.terrace()
    isle.gate(3, -11, 12, 6.3, 1.52)
    isle.tree(-12, -2, 12, -1)
    isle.tree(14, 6, 7, -1)
    for z, h in ((-3, 8), (4, 4), (10, 5.6)):
        isle.pier(10.3, z, h, 1.36, broken=True)
    isle.finish()

    isle = _Stonework(w, 'large', 34)
    isle.terrace()
    isle.gate(-5, -21, 22, 9, 2.3)
    isle.gate(14, -16, 13, 6.1, 1.7)
    isle.gate(-21, -7, 11, 5.5, 1.55, broken=True)
    for x, z, h in ((-26, 4, 7), (-26, 12, 12), (22, 0, 16), (22, 9, 8), (22, 18, 5)):
        isle.pier(x, z, h, 2, broken=True)
    isle.tree(-17, 11, 17, -1)
    isle.tree(26, -8, 13, -1)
    isle.tree(13, 21, 9, -1)
    isle.finish()
