"""The cardiac engine. All dimensions are in hold space, including moving parts."""
from math import cos, sin, pi, tau, sqrt


X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
HOT = dict(atlas='filament')
BLOOD = dict(atlas='ichor')
METAL = dict(atlas='machinery')


def angles(n):
    return [i * tau / n for i in range(n)]


def loft(rows, loop=False):
    """Sections wound counterclockwise looking back towards the first section."""
    n, m = len(rows[0]), len(rows)
    faces = []
    for i in range(m if loop else m - 1):
        a, b = i * n, (i + 1) % m * n
        for j in range(n):
            k = (j + 1) % n
            faces.append((a+j, a+k, b+k, b+j))
    if not loop:
        faces.extend([list(reversed(range(n))), list(range((m-1)*n, m*n))])
    return [p for row in rows for p in row], faces


def turn(center, axis, profile, n=20, loop=False):
    x, y, z = center
    def point(d, u, v):
        if axis == Y:
            return x+u, y+d, z-v
        if axis == X:
            return x+d, y+u, z+v
        return x+u, y+v, z+d
    return loft([[point(d, r*cos(a), r*sin(a)) for a in angles(n)]
                 for d, r in profile], loop)


def slug(center, axis, r, length, n=8):
    return turn(center, axis, [(-length/2, r), (length/2, r)], n)


def bloc(center, size):
    x, y, z = center
    w, h, d = [v/2 for v in size]
    return loft([[(x-w, y-h, t), (x+w, y-h, t), (x+w, y+h, t), (x-w, y+h, t)]
                 for t in (z-d, z+d)])


def radial(c, a, profile, depth):
    x, y, z = c
    return loft([[(x+r*cos(a)-t*sin(a), y+r*sin(a)+t*cos(a), f)
                  for r, t in profile] for f in (z-depth/2, z+depth/2)])


def batch(w, name, parts, finish, parent, bevel=.01, **kw):
    vertices, faces = [], []
    for vs, fs in parts:
        offset = len(vertices)
        vertices.extend(vs)
        faces.extend([[offset+i for i in f] for f in fs])
    return w.mesh(name, vertices, faces, finish, parent, bevel=bevel, **kw)


def lathe(w, name, center, axis, profile, finish, parent, n=24, **kw):
    return w.mesh(name, *turn(center, axis, profile, n), finish, parent, **kw)


def bolts(w, parent, c, radius, count, size, axis=Z, finish='gold'):
    x, y, z = c
    def position(a):
        u, v = radius*cos(a), radius*sin(a)
        return (x+u, y+v, z) if axis == Z else (x+u, y, z+v)
    batch(w, 'Forged studs', [slug(position(a), axis, size, size*1.25, 6)
                             for a in angles(count)], finish, parent, size*.12, **METAL)


def nave(w, hall):
    # Shell extends below both open grates. The rear sunrise sits beyond a bored wall.
    # The grates hide most of the bilge. Reserve the large islands for broadside
    # plating and the uninterrupted wall surrounding the oculus.
    w.box('Bilge', (0, -1.1, 0), (25, .3, 27), 'obsidian', hall, density=.13, atlas='bulkhead')
    w.box('Spandrel', (0, 14.25, 0), (25, .5, 27), 'navy', hall, density=.43, atlas='bulkhead')
    w.box('Aft pressure door wall', (0, 6.5, 13.22), (25, 15, .5), 'boilerplate', hall,
          density=1.05, atlas='bulkhead')
    wall = w.box('Sunward bulkhead', (0, 6.5, -12.7), (25, 15, .8), 'boilerplate', hall,
                 density=1.72, atlas='bulkhead')
    w.cut(wall, *slug((0, 10, -12.7), Z, 2.46, 2, 64))
    w.box('Dawn glass', (0, 10, -13.25), (6, 6, .15), 'ivory', hall, **HOT)
    clouds = w.group('Cirrus')
    for i in range(4):
        w.oval('Stratus', ((-1)**i*1.55, 8.45+i*.71, -13.09),
               (2.2, .15+i*.04, .11), 'glass', clouds, segments=12, rows=6,
               relief=.045, tint=(.64, .87, 1), **HOT)
    for r, d, f in [(2.57, .19, 'bronze'), (2.84, .07, 'gold'), (1.95, .045, 'iron'),
                    (.54, .06, 'gold'), (.3, .09, 'bronze')]:
        w.ring('Rose tracery', (0, 10, -12.2), Z, r, d, f, hall, segments=48, sides=6)
    batch(w, 'Solar rays', [radial((0, 10, -12.21), a,
          [(.34, -.08), (1.88, -.04), (2.49, -.16), (2.49, .16), (1.88, .04), (.34, .08)], .16)
          for a in angles(8)], 'bronze', hall)
    bolts(w, hall, (0, 10, -12.02), 2.57, 32, .062)
    # The return hatch is visible from the lower landing.
    lathe(w, 'Iris lock', (0, 5.6, 12.88), Z, [(-.16, 1.52), (.16, 1.52)], 'steel', hall, 40)
    for r, f in [(1.5, 'bronze'), (1.31, 'iron'), (.48, 'gold')]:
        w.ring('Hatch seals', (0, 5.6, 12.76), Z, r, .072, f, hall, sides=6)
    batch(w, 'Iris leaves', [radial((0, 5.6, 12.7), a,
          [(.38, -.09), (1.31, .38), (1.31, .48), (.38, .02)], .07)
          for a in angles(10)], 'bronze', hall)
    bays = [-11.7, -7.9, -4, 0, 4, 8, 12.4]
    for s in [-1, 1]:
        w.box('Hull plating', (12.36*s, 6.5, 0), (.56, 15, 27), 'boilerplate', hall,
              density=1.52, atlas='bulkhead', tint=(.74, .91, 1.08))
        batch(w, 'Clinker strakes', [bloc((12*s, y, 0), (.12, .13, 26))
              for y in range(1, 13, 2)], 'bronze', hall)
        for z in bays:
            path = [(s*x, y, z) for x, y in [(11.99, -.5), (11.99, 7.4), (11.58, 9.3),
                    (10.28, 11.05), (8.23, 12.27), (4.8, 13.09), (0, 13.63)]]
            w.pipe('Whalebone vault', path, [.21, .26, .33, .37, .26, .18, .24], 'iron', hall, sides=8)
            w.pipe('Inlaid soffit', [(x-s*.18, y-.21, f+.15) for x, y, f in path[1:]], .06,
                   'gold', hall, sides=6)
            w.pipe('Flying knee', [(11.97*s, 6.45, z), (11.38*s, 8.9, z), (9.6*s, 10.47, z),
                   (6.5*s, 12.68, z)], [.13, .18, .09, .19], 'bronze', hall, sides=7)
        for x, y, r, f in [(11.98, 4.44, .19, 'copper'), (11.97, 5, .13, 'bronze'),
                           (10.5, 10, .26, 'copper'), (9.85, 10.6, .16, 'gold'),
                           (5.4, 12.5, .19, 'verdigris')]:
            w.pipe('Pressure main', [(x*s, y, -12.42), (x*s, y, 13)], r, f, hall)
            batch(w, 'Expansion glands', [slug((x*s, y, z), Z, r*1.31, .18, 10)
                  for z in bays], 'steel', hall)
        for z in (-9.8, -2, 2, 10.2):
            c = (11.94*s, 7.92, z)
            w.mesh('Sealed sidelights', *slug(c, X, .89, .17, 24), 'glass', hall,
                   tint=(.38, .68, 1), **HOT)
            w.ring('Scuttle', c, X, .91, .13, 'bronze', hall, segments=24, sides=6)
            batch(w, 'Mullion', [bloc((11.82*s, 7.92, z), size)
                  for size in [(.12, 1.8, .065), (.12, .065, 1.8)]], 'iron', hall)
    for x, y, z, cold in [(-1.3, 8.2, 3, False), (0, 9.7, -10, True)] + [
            (x*s, y, z, cold) for s in (-1, 1) for x, y, z, cold in
            [(6.3, 5.8, -4.15, False), (9.5, 7.9, -7.63, True), (4.25, 6.55, 8.5, False)]]:
        w.pipe('Lamp flex', [(x, y+.25, z), (x, 14, z)], .028, 'iron', hall, sides=6)
        lathe(w, 'Scallop hood', (x, y, z), Y, [(.17, .32), (.23, .32), (.34, .14),
              (.43, .09)], 'bronze', hall, 12)
        w.oval('Mantle', (x, y, z), (.165, .284, .165), 'glass' if cold else 'ember', hall,
               segments=10, rows=6, smooth=True, **HOT)
        batch(w, 'Lamp cage', [slug((x+.19*cos(a), y-.05, z+.19*sin(a)), Y, .016, .53, 5)
              for a in angles(6)] + [slug((x, y-.31, z), Y, .225, .062, 12)], 'iron', hall, .003)


def floors(w, hall):
    # Ramp surface is y=1+z/2; shear the whole lattice to meet the two floors exactly.
    for width, low, high, level, slope in [(24, -13, 6, 0, 0), (24, 6, 13, 4, 0), (5, -2, 6, 1, .5)]:
        def beam(x, y, z, a, b, c):
            pts, fs = bloc((x, y, z), (a, b, c))
            return [(u, v+level+slope*t, t) for u, v, t in pts], fs
        length, mid = high-low, (low+high)/2
        n, m = width*6, length*5
        batch(w, 'Grating webs', [beam((i+.5)/6-width/2, -.056, mid, .066, .112, length)
              for i in range(n)] + [beam(0, -.091, low+(j+.5)/5, width, .076, .048)
              for j in range(m)], 'iron', hall, .007, density=.55)
        batch(w, 'Joist caps', [beam(i-width/2, -.052, mid, .138, .11, length)
              for i in range(0, width+1, 2 if not slope else 1)] +
              [beam(0, -.062, low+i, width, .122, .119) for i in range(length+1)], 'steel', hall)
        for s in (-1, 1):
            batch(w, 'Deck edge', [beam(s*(width/2-.094), -.105, mid, .18, .22, length)], 'bronze', hall)
        if slope:
            batch(w, 'Toe cleats', [beam(0, -.006, low+i*.4, 4.63, .046, .058)
                  for i in range(1, 20)], 'bronze', hall, .006)
            batch(w, 'Ramp stringers', [beam(x, -.255, mid, .16, .29, length)
                  for x in (-2.35, 0, 2.35)], 'iron', hall)
    w.box('Furnace breast', (0, 1.88, 6.43), (24, 3.76, .74), 'boilerplate', hall,
          density=1.34, atlas='bulkhead')
    w.box('Upper undercroft', (0, 3.53, 9.5), (24, .21, 7), 'navy', hall, density=.22, atlas='bulkhead')
    batch(w, 'Banked embers', [bloc((x, -.67, 0), (.24, .08, 26))
          for x in (-8.5, -4.5, -2.2, 2.2, 4.5, 8.5)], 'ember', hall, tint=(.57, .23, .1), **HOT)
    for s in (-1, 1):
        for x in (4.2, 7.27, 10.34):
            w.box('Fire box', (s*x, 1.47, 6), (2.46, 1.6, .09), 'ember', hall, **HOT)
            batch(w, 'Clinker teeth', [bloc((s*x+i*.215, 1.47, 5.93), (.159, 1.79, .14))
                  for i in range(-5, 6)] + [bloc((s*x, y, 5.95), (2.64, .19, .19))
                  for y in (.66, 1.46, 2.28)], 'iron', hall)
        batch(w, 'Rail posts', [bloc((s*(2.55+i*1.52), 4.48, 6), (.091, 1, .12))
              for i in range(7)], 'iron', hall)
        for y in (4.38, 4.94):
            w.pipe('Handrail', [(s*2.51, y, 6), (s*11.8, y, 6)], .058, 'bronze', hall)
        # The two steam origins sit in navigable space. Only the translucent jet
        # crosses the aisle; metal terminates at the sump collider or the grating.
        z = -5.83
        port = lathe(w, 'Blowdown flange', (s*2.8, 1.32, z), X,
                     [(-.21, .31), (-.125, .31), (-.09, .238), (.09, .238),
                      (.125, .31), (.21, .31)], 'bronze', hall, **METAL)
        w.cut(port, *slug((s*2.8, 1.32, z), X, .118, .62, 16))
        batch(w, 'Flange dogs', [slug((s*3.01, 1.32+.247*cos(a), z+.247*sin(a)), X,
              .039, .061, 6) for a in angles(10)], 'steel', hall, .004, **METAL)
        w.pipe('Drain cock', [(s*2.8, .42, z), (s*2.8, 1.22, z)], .132, 'copper', hall)
        w.ring('Bilge vent', (4.5*s, .012, -4.65), Y, .36, .034, 'gold', hall, segments=18, sides=5)
        batch(w, 'Diffuser', [slug((s*4.5, .002, -4.65+i*.104), X, .035, .57, 6)
              for i in range(-2, 3)], 'verdigris', hall)
        for path in [[(s*2.99, 1.32, z), (s*3.52, 1.32, z), (s*4.1, 1.32, z), (s*4.32, 1.32, z)],
                     [(s*4.5, 0, -4.65), (s*4.5, .36, -4.65), (s*4.5, .84, -4.65), (s*4.5, 1.08, -4.65)]]:
            w.pipe('Condensation', path, [.042, .066, .114, .022], 'glass', hall, sides=7,
                   relief=.022, atlas='pericardium', tint=(.72, .89, 1))


def wheel(w, parent, c, r, teeth, phase, depth):
    x, y, z = c
    # Equal module, trapezoidal addenda. Continuous rim leaves the webs open to light.
    rows = []
    module = 2*r/teeth
    bore = r-2.45*module
    for a in angles(teeth):
        for fraction, height in [(-.32, -1.15), (-.145, .87), (.145, .87), (.32, -1.15)]:
            t = a+phase+fraction*tau/teeth
            tip = r+height*module
            rows.append([(x+u*cos(t), y+u*sin(t), z+v*depth/2) for u, v in
                         [(bore, -1), (bore, 1), (tip, 1), (tip, -1)]])
    w.mesh('Hobbed crown', *loft(rows, True), 'steel', parent, bevel=.012, **METAL)
    spokes = 8 if teeth > 20 else 5
    for side in [-1, 1]:
        w.ring('Polished race', (x, y, z+side*depth*.5), Z, bore+module*.44, module*.21,
               'gold', parent, segments=teeth*2, sides=6, **METAL)
    batch(w, 'Swept cast spokes', [radial(c, a, [(u*r, v*r) for u, v in
          [(.1, -.09), (.45, -.041), (bore/r+.035, -.03), (bore/r+.035, .17),
           (.51, .073), (.37, .047), (.1, .099)]], depth*.74) for a in angles(spokes)],
          'bronze', parent, .015, **METAL)
    if teeth >= 32:
        for sign in (-1, 1):
            batch(w, 'Spoke beads', [radial((x, y, z+sign*.37*depth), a,
                  [(u*r, v*r) for u, v in [(.224, -.025), (.46, -.009), (.84, .032),
                   (.84, .08), (.47, .019), (.224, .022)]], .037)
                  for a in angles(spokes)], 'gold', parent, .006, **METAL)
        # Paired eccentric weights key the angular position even in silhouette.
        batch(w, 'Balance cheeks', [radial((x, y, z+.08), a,
              [(u*r, v*r) for u, v in [(.61, -.131), (.812, -.197), (.857, 0),
               (.812, .197), (.61, .131)]], .25) for a in (-pi/8, pi/8)], 'iron', parent, **METAL)
        batch(w, 'Balance pins', [slug((x+r*.74*cos(a), y+r*.74*sin(a), z+.22),
              Z, .078, .093, 8) for a in (-.51, -.28, .28, .51)], 'bronze', parent, **METAL)
    hub = lathe(w, 'Journal boss', c, Z, [(-depth*.72, .19*r), (-depth*.33, .248*r),
                (depth*.33, .248*r), (depth*.55, .19*r), (depth*.89, .19*r)], 'copper', parent, **METAL)
    w.cut(hub, *slug(c, Z, r*.098, depth*3, 16))
    bolts(w, parent, (x, y, z+depth*.89), r*.147, spokes, r*.023)
    bolts(w, parent, (x, y, z+depth*.5), bore+module*.93, spokes*2, module*.22, finish='bronze')


def engines(w, hall, s, side):
    # Even tooth counts: the pinion starts a half tooth out of phase on either side.
    for name, x, r, teeth, phase in [('Fly', 5.36, 2.24, 32, 0), ('Pinion', 8.72, 1.12, 16, pi/16)]:
        c = (s*x, 5.92, -8.35)
        wheel(w, w.group(side+name, c), c, r, teeth, phase, .49)
        lathe(w, 'Line shaft', c, Z, [(-4, r*.19), (-3.62, r*.24), (-3.36, r*.094),
              (.47, r*.094), (.51, r*.124), (.64, r*.124)], 'steel', hall, 16, **METAL)
        w.beam('Bearing brace', (s*x, 5.92, -9.2), (s*10, 10.5, -10), .31, .34, 'iron', hall)
    x, z = 8.72*s, -6.36
    c = (x, 0, z)
    # Paired stuffing boxes receive the through rod at both stroke extremes.
    for center, body in [(c, [(-.1, .97), (.23, .97), (.34, .81), (1.23, .72),
                           (1.37, .82), (1.48, .82), (1.57, .47), (1.73, .47)]),
                         (c, [(5.18, .43), (5.35, .43), (5.44, .83), (5.59, .87),
                           (5.68, .74), (6.71, .74), (6.79, .87), (6.95, .87), (7.14, .51), (7.23, .26)])]:
        # The top lip is only 6 mm thick. A mismatched Boolean bore left
        # overlapping cap triangles across the opening after beveling.
        profile = body + [(body[-1][0], .254), (body[0][0], .254)]
        w.mesh('Steam cylinder', *turn(center, Y, profile, 28, loop=True), 'copper', hall, **METAL)
    for y, r in [(.24, .84), (1.45, .72), (5.44, .76), (6.94, .76)]:
        bolts(w, hall, (x, y, z), r, 12, .067, Y, 'steel')
    batch(w, 'Cylinder hoops', [slug((x, y, z), Y, r, .082, 24) for y, r in
          [(.51, .817), (1.15, .779), (1.7, .493), (5.22, .459), (5.76, .787),
           (6.51, .787), (6.62, .787)]], 'bronze', hall, **METAL)
    ram = w.group(side+'Ram', (x, 3.44, z))
    lathe(w, 'Polished piston rod', (x, 3.44, z), Y, [(-3.1, .213), (-.35, .213),
          (-.29, .365), (.29, .365), (.35, .229), (3.28, .229)], 'steel', ram, **METAL)
    lathe(w, 'Crosshead', (x, 3.44, z), Y, [(-.31, .47), (-.26, .56), (-.17, .56),
          (-.12, .49), (.12, .49), (.17, .56), (.26, .56), (.31, .47)], 'bronze', ram, **METAL)
    for d in [-1, 1]:
        gx = x+d*.65
        w.pipe('Guide spindle', [(gx, 1.32, z), (gx, 5.55, z)], .081, 'steel', hall, **METAL)
        guide = lathe(w, 'Sliding shoe', (gx, 3.44, z), Y, [(-.32, .16), (-.2, .191),
                      (.2, .191), (.32, .16)], 'verdigris', ram, 16, **METAL)
        w.cut(guide, *slug((gx, 3.44, z), Y, .09, .86, 12))
    lathe(w, 'Wrist pin', (x, 3.44, z+.47), Z, [(-.23, .225), (.12, .225),
          (.16, .182), (.22, .182)], 'steel', ram, 16, **METAL)
    bolts(w, ram, (x, 3.44, z+.7), .125, 6, .03)
    for d in (-1, 1):
        w.pipe('Bypass loop', [(x+s*.44, 6.48, z+d*.32), (x+s*.75, 6.48, z+d*.32),
               (x+s*.9, 6.25, z+d*.32), (x+s*.9, .94, z+d*.32), (x+s*.72, .75, z+d*.32),
               (x+s*.51, .75, z+d*.32)], .092, 'bronze', hall, **METAL)
    nozzle = lathe(w, 'Relief trumpet', (8.02*s, 5.87, -6.12), X,
                   [(-.16, .19), (-.09, .19), (0, .13), (.09, .19), (.16, .19)], 'gold', hall, 16)
    w.cut(nozzle, *slug((8.02*s, 5.87, -6.12), X, .086, .6, 12))
    w.pipe('Steam riser', [(x, 7, z), (x, 8.19, z), (x-s*.42, 8.7, z),
           (s*5.6, 9.32, z), (s*4.9, 10.11, z), (s*4.9, 13.4, z)], .225, 'copper', hall)


def gauge(w, parent, i, x, y, z):
    c = (x, y, z)
    lathe(w, 'Manometer', c, Z, [(-.24, .24), (-.16, .355), (-.025, .355),
          (.01, .32)], 'bronze', parent, 28, **METAL)
    w.mesh('Enamel dial', *slug((x, y, z+.016), Z, .305, .025, 32), 'ivory', parent, bevel=.004)
    w.ring('Dial bezel', (x, y, z+.035), Z, .322, .033, 'gold', parent, segments=28, sides=6, **METAL)
    for start, stop, finish in [(0, 21, 'obsidian'), (21, 25, 'red')]:
        batch(w, 'Calibration', [radial((x, y, z+.033), pi/2+2-j/6,
              [(.186 if j%4 == 0 else .225, -.009), (.279, -.009), (.279, .009),
               (.186 if j%4 == 0 else .225, .009)], .009) for j in range(start, stop)],
              finish, parent, .001, density=2)
    pivot = (x, y, z+.059)
    needle = w.group('Needle'+str(i), pivot)
    w.mesh('Pointer', *radial(pivot, pi/2, [(-.09, -.029), (.265, -.005), (.265, .005),
           (-.09, .029)], .015), 'red', needle, bevel=.002)
    w.mesh('Pivot cap', *slug((x, y, z+.071), Z, .043, .041, 10), 'gold', needle, bevel=.004)


def stations(w):
    for i, (x, bottom, z) in enumerate([(-6, 4, 9), (6, 4, 9), (-7, 0, -3), (7, 0, -3)]):
        y = bottom+1.4
        station = w.group('Service'+str(i), (x, y, z))
        w.box('Service plinth', (x, bottom+.155, z), (1.99, .31, 1.95), 'iron', station, bevel=.05)
        front = -.49 if i == 1 else -.095
        w.box('Valve chest', (x, bottom+1.08, z+(front-.965)/2),
              (1.89, 1.77, .965+front), 'verdigris', station, bevel=.09)
        for d in (-1, 1):
            u = x+d*.807
            w.pipe('Elbow', [(u, bottom+.2, z+.55), (u, y-.24, z+.55), (u, y, z+.41),
                   (u, y+.04, z-.23)], .118, 'copper', station, sides=12, **METAL)
            batch(w, 'Couplings', [slug((u, bottom+h, z+.55), Y, .159, .096, 10)
                  for h in (.39, .97)], 'bronze', station, **METAL)
        gauge(w, station, i, x+(.59 if i != 3 else -.59), bottom+1.73, z+front+.222)
        # Rear inspection cover, with the feed line visible from the ramp side.
        lathe(w, 'Inspection plate', (x, bottom+1, z-.976), Z, [(-.042, .44),
              (-.019, .58), (.04, .58)], 'copper', station, **METAL)
        bolts(w, station, (x, bottom+1, z-1.009), .503, 12, .039)
        batch(w, 'Louvers', [bloc((x, bottom+1+j*.111, z-1.035),
              (.69-.039*j*j, .054, .055)) for j in range(-3, 4)], 'iron', station, .008)
        batch(w, 'Latch lights', [bloc((x+d*.73, bottom+.23, z+.986), (.29, .048, .03))
              for d in (-1, 1)], 'ember', station, .004, **HOT)
        if i == 0:
            c = (x, y-.25, z+.73)
            valve = w.group('Governor', c)
            lathe(w, 'Packing nut', c, Z, [(-.95, .39), (-.65, .39), (-.46, .18),
                  (-.38, .18), (-.35, .08), (.12, .08)], 'gold', station, 12, **METAL)
            w.ring('Pressure wheel', c, Z, .536, .067, 'red', valve, segments=36)
            batch(w, 'Valve spider', [radial(c, a, [(.07, -.068), (.51, -.033),
                  (.54, .044), (.12, .059)], .07) for a in angles(6)], 'bronze', valve, **METAL)
            w.mesh('Crank grip', *slug((x+.53, y-.25, z+.827), Z, .061, .235, 12), 'ivory', valve)
        elif i == 1:
            # Local Z starts at zero, so Hold.update's absolute slider channel keeps its socket.
            c = (x, y-.29, z)
            rotor = w.group('Cartridge', c, station)
            batch(w, 'Slide rails', [bloc((x+d*.29, bottom+.32, z+.132), (.08, .07, 1.54))
                  for d in (-1, 1)], 'steel', station, **METAL)
            lathe(w, 'Oil filter', c, Y, [(-.76, .47), (-.63, .47), (-.59, .384),
                  (.54, .384), (.59, .465), (.69, .465), (.8, .27)], 'bronze', rotor, **METAL)
            batch(w, 'Filter pleats', [slug((x+.388*cos(a), y-.29, z+.388*sin(a)), Y,
                  .038, 1.15, 5) for a in angles(28)], 'ivory', rotor, .004)
            batch(w, 'Filter braid', [slug((x, y-.29+h, z), Y, .435, .044, 24)
                  for h in (-.45, -.18, .09, .36)], 'steel', rotor, .006, **METAL)
        elif i == 2:
            wheel(w, station, (x, .93, z+.234), .56, 20, 0, .24)
            w.pipe('Oil feed', [(x-.5, 1.69, z-.15), (x-.5, 1.89, z+.48),
                   (x-.37, 1.92, z+.65), (x, 1.92, z+.65), (x, 1.78, z+.65)], .058, 'gold', station)
            pivot = (x, 1.707, z+.65)
            feed = w.group('Oiler', pivot, station)
            drip = w.group('Drip', pivot, feed)
            w.oval('Oil bead', pivot, (.052, .089, .052), 'jade', drip, segments=10, rows=7, smooth=True)
        else:
            armor = w.box('Split armor', (x, 1.14, z-.04), (1.18, 1.85, .31), 'steel', station, bevel=.028)
            crack = [(-.13, 2.16), (.05, 1.87), (-.093, 1.61), (.064, 1.45),
                     (-.042, 1.19), (.121, .97), (-.034, .79), (.02, .56)]
            edges = [(u-.037, v) for u, v in crack] + [(u+.037, v) for u, v in reversed(crack)]
            w.cut(armor, *loft([[(x+u, v, f) for u, v in edges] for f in (z-.25, z+.25)]))
            w.pipe('Hot seam', [(x+u, v, z+.047) for u, v in crack], .035, 'ember', station, sides=6, **HOT)
            batch(w, 'Armor dogs', [slug((x+d*.49, h, z+.124), Z, .056, .052, 6)
                  for d in (-1, 1) for h in (.45, .85, 1.25, 1.8)], 'bronze', station, .005)


# Height, lateral drift of septum, sagittal drift, transverse and sagittal radii.
# The twist puts the pointed apex forward and to the observer's right.
MYOCARDIUM = [
    (1.62, 1.01, -5.14, .09, .11), (1.74, .99, -5.14, .39, .37),
    (2.06, .86, -5.21, .78, .66), (2.51, .64, -5.39, 1.21, 1.06),
    (3.04, .44, -5.59, 1.63, 1.39), (3.67, .18, -5.77, 1.96, 1.67),
    (4.28, -.03, -5.91, 2.14, 1.9), (4.98, -.16, -6, 2.22, 2.03),
    (5.49, -.21, -6, 2.19, 2.01), (5.88, -.23, -6.04, 2.04, 1.85),
    (6.14, -.25, -6.07, 1.83, 1.61), (6.47, -.19, -6.16, 1.65, 1.37),
    (6.8, -.12, -6.22, 1.37, 1.12), (7.02, -.1, -6.29, .91, .76),
    (7.09, -.07, -6.29, .28, .29)]


def muscle(t, a, extra=0):
    i = min(int(t), len(MYOCARDIUM)-2)
    h, x, z, rx, rz = [u+(v-u)*(t-i) for u, v in zip(MYOCARDIUM[i], MYOCARDIUM[i+1])]
    twist = a+.106*t-.71
    # A pair of rolled ventricular walls divided by a helical interventricular sulcus.
    fold = 1-.102*cos(twist)**24+.038*sin(3*twist+.52)+.018*sin(7*a+.43*t)
    return (x+(rx*fold+extra)*sin(a), h, z+(rz*fold+extra)*cos(a))


def tissue(w, organ):
    for gap, finish, atlas, relief in [(0, 'heart', 'hide_ventricle', .036),
                                       (.118, 'glass', 'pericardium', .012)]:
        rows = [[muscle(t, a, gap) for a in angles(36)] for t in range(len(MYOCARDIUM))]
        w.mesh('Ventricular mantle', *loft(rows), finish, organ, relief=relief, atlas=atlas, density=1.45)
    for s in (-1, 1):
        w.oval('Auricle', (s*1.38-.18, 6.28+.14*s, -5.94), (.84, .92, 1.18), 'heart', organ,
               segments=18, rows=11, relief=.069, atlas='hide_ventricle')
    # Trace both descending arteries on the same interpolated anatomy as the membrane.
    for a0 in (0, pi):
        def trunk(t):
            return a0+.71-.106*t+.052*sin(t*1.38)
        path = [muscle(i/2, trunk(i/2), .068) for i in range(24, 1, -1)]
        w.pipe('Coronary artery', path, [.153-i*.0057 for i in range(len(path))],
               'heart', organ, relief=.012, sides=9, **BLOOD)
        for s in (-1, 1):
            for j in range(5):
                t = 5.1+1.34*j+.29*s
                end = 1.1+.38*sin(j*2+s)
                def branch(u, fork=0):
                    b = t-u*(3.21-.42*j)+.18*sin(7*u+j)+fork
                    return muscle(b, trunk(b)+s*(u*end+.066*sin(u*11)), .069)
                w.pipe('Circumflex', [branch(k/10) for k in range(11)],
                       [.083-.0065*k for k in range(11)], 'red' if j%2 else 'heart',
                       organ, relief=.006, sides=7, **BLOOD)
                for d in (-1, 1):
                    w.pipe('Arteriole', [branch(.43+k*.069, d*k*.146) for k in range(7)],
                           [.044-.005*k for k in range(7)], 'heart', organ, sides=5, smooth=True,
                           bevel=0, **BLOOD)
    for i in range(3):
        # Oblique coronary belt at the atrioventricular boundary.
        w.pipe('Atrioventricular groove', [muscle(9.4+.69*sin(a)+i*.22, a, .073)
               for a in [pi+k*(tau-.06)/36 for k in range(37)]], .091 if not i else .041,
               'heart' if i != 1 else 'red', organ, sides=7, relief=.007, **BLOOD)
    # A brass valve is stitched into the larger wall, beating with it.
    c = (-1.23, 5.36, -4.21)
    lathe(w, 'Prosthetic valve', c, Z, [(-.51, .46), (.14, .474), (.19, .43),
          (.21, .3)], 'bronze', organ, **METAL)
    w.ring('Suture ring', (-1.23, 5.36, -4.005), Z, .344, .034, 'gold', organ, sides=6, **METAL)
    bolts(w, organ, (-1.23, 5.36, -4.045), .409, 14, .029)
    w.oval('Ruby valve', (-1.23, 5.36, -3.998), (.289, .289, .105), 'heart', organ,
           segments=16, rows=8, smooth=True, **BLOOD)
    batch(w, 'Valve cusps', [radial((-1.23, 5.36, -3.89), a,
          [(0, -.015), (.279, -.046), (.294, .032), (.056, .015)], .062)
          for a in angles(3)], 'gold', organ, .006, **METAL)


def suspension(w, hall):
    # Umbilicals terminate well inside the beating tissue so the joins stay buried.
    arch = [(-.55, 6.23, -5.69), (-.56, 7.12, -5.57), (-.53, 7.77, -5.69),
            (-.19, 8.21, -5.91), (.4, 8.39, -6.13), (1.05, 8.22, -6.43),
            (1.39, 7.82, -6.81), (1.51, 7.07, -7.24), (1.32, 4.72, -7.8), (.84, .4, -7.8)]
    w.pipe('Aortic arch', arch, [.67, .56, .51, .5, .49, .48, .47, .45, .4, .33],
           'heart', hall, relief=.04, sides=16, atlas='hide_ventricle')
    for i in range(3):
        x = -.37+i*.57
        z = -5.88-.27*i
        w.pipe('Arch branch', [(x, 7.97, z), (x, 8.61, z), (x+.06, 9.02, z),
               (x+.61, 9.83, z), (x+.91, 10.62, z), (x+.91, 13.98, z)],
               [.28, .191, .153, .126, .101, .15], 'heart', hall, relief=.02, **BLOOD)
        lathe(w, 'Cannula', (x+.91, 10.78, z), Y, [(-.19, .16), (-.12, .16),
              (-.09, .125), (.51, .125), (.56, .183), (.66, .183)], 'gold', hall, 12, **METAL)
    for s in [-1, 1]:
        w.pipe('Pulmonary trunk', [(s*.21, 5.95, -5.12), (s*.47, 6.62, -4.91),
               (s*1.2, 7.21, -4.89), (s*2.31, 7.33, -5.14), (s*2.84, 7.76, -5.56),
               (s*3.04, 8.88, -5.83), (s*3.04, 10.7, -5.83)],
               [.44, .39, .33, .317, .28, .23, .23], 'heart', hall, sides=14,
               relief=.026, atlas='hide_ventricle')
        lathe(w, 'Venous coupling', (s*3.04, 9, -5.83), Y, [(-.32, .31), (-.2, .31),
              (-.14, .272), (.31, .272), (.37, .35), (.51, .35), (.56, .245),
              (4.86, .245)], 'bronze', hall, 16, **METAL)
        for j in range(3):
            x, z = s*(1.97+.34*j), -6.81+.49*j
            w.pipe('Vena cava', [(s*1.13, 5.78, -6), (x, 6.35, z), (x+s*.23, 7.25, z-.31),
                   (x+s*.37, 7.81+j*.3, z-.81), (s*3.7, 8.12+j*.36, -7.43),
                   (s*4.9, 9.32+j*.21, -6.36)], [.27, .21, .174, .17, .12, .14],
                   'red', hall, relief=.016, sides=9, **BLOOD)
        w.pipe('Costal spine', [(s*1.71, .44, -7.83), (s*1.79, 3.02, -8.23),
               (s*1.61, 5.83, -8.46), (s*1.9, 8.54, -8.04), (s*3.12, 13.71, -7.94)],
               [.42, .28, .36, .22, .18], 'bronze', hall, sides=10)
        for j in range(6):
            h = 1.99+j*.907
            reach = (2.16, 2.54, 2.75, 2.86, 2.89, 2.71)[j]
            # Hollow-fluted tapered ribs, with a recessed middle fillet and twin gilded lips.
            sections, fillet, lips = [], [], [[], []]
            for k in range(17):
                u = k/16
                a = -1.04+u*(2.08-.17*sin(j*.9))
                width = .265*(1-.85*u**3)*(.94+.24*cos(8*u))
                thick = .151*(1-.69*u**4)
                y = h+.57*cos(pi*u)-.265*sin(pi*u)+.13*s*u
                def point(d, v):
                    return (s*(reach+thick*d)*cos(a), y+width*v,
                            -6+(2.67+thick*d)*sin(a))
                section = [point(d, v) for d, v in [(-.93, -.48), (-.5, -1), (.59, -.89),
                           (1, -.56), (.73, 0), (1, .56), (.59, .89), (-.5, 1), (-.93, .48)]]
                sections.append(section[::s])
                fillet.append(point(.76, 0))
                for edge, v in zip(lips, [-.58, .58]):
                    edge.append(point(1, v))
            w.mesh('Fluted costal blade', *loft(sections), 'ivory', hall, bevel=.017, **METAL)
            # Raised nail heads in the dark chased field, clustered towards the heel.
            batch(w, 'Costal studs', [slug(fillet[k], X, .046-.0019*k, .105, 7)
                  for k in range(4, 13)], 'bronze', hall, .004, **METAL)
            w.pipe('Intaglio', fillet, [.042-.0019*k for k in range(17)], 'obsidian', hall,
                   sides=5, bevel=0, smooth=True, **METAL)
            for edge in lips:
                w.pipe('Gilt margin', edge, [.035-.0016*k for k in range(17)], 'gold', hall,
                       sides=5, bevel=0, smooth=True, **METAL)
            w.oval('Costal garnet', fillet[-1], (.082, .073, .089), 'red', hall,
                   segments=8, rows=5, smooth=True, **BLOOD)
    c = (0, 0, -6)
    lathe(w, 'Sump', c, Y, [(-.15, 2.95), (.26, 2.95), (.47, 2.81), (.57, 2.81),
          (.69, 2.42), (.83, 2.42)], 'iron', hall, 48)
    for r, h, finish in [(2.83, .43, 'bronze'), (2.43, .81, 'gold'), (1.86, .85, 'copper')]:
        w.ring('Sump rim', (0, h, -6), Y, r, .074, finish, hall, segments=40, sides=6)
    bolts(w, hall, (0, .61, -6), 2.66, 32, .071, Y)
    w.mesh('Hot well', *slug((0, .826, -6), Y, 1.81, .04, 36), 'ember', hall, **HOT)
    batch(w, 'Heat sink', [bloc((i*.19, .874, -6), (.082, .067, 2*sqrt(1.84**2-(i*.19)**2)))
          for i in range(-9, 10)], 'iron', hall)


def build(w):
    hall = w.group('Cathedral')
    nave(w, hall)
    floors(w, hall)
    for s, side in [(-1, 'Port'), (1, 'Starboard')]:
        engines(w, hall, s, side)
    stations(w)
    tissue(w, w.group('Ventricle', (0, 4.4, -5.9)))
    suspension(w, hall)
