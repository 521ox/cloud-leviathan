"""The sounding master. All fittings are in bind-space metres."""

from math import cos, pi, sin, tau


def build(w):
    root = w.group('captain')
    tails = w.group('coat_tails', (0, 1.07, .085), root)
    atlas = 'captain'
    batches = {}

    # Sections wind from +X towards +Z, ordered from sole to crown.
    def solid(rows):
        n = len(rows[0])
        end = (len(rows) - 1) * n
        faces = [list(range(n)), list(reversed(range(end, end + n)))]
        for k in range(0, end, n):
            for i in range(n):
                a, b = k + i, k + (i + 1) % n
                faces.append([a, a + n, b + n, b])
        return [v for row in rows for v in row], faces

    def sections(profile, n, warp=None):
        rows = []
        for y, x, z, rx, rz in profile:
            row = []
            for i in range(n):
                t = tau * i / n
                p = x + rx * cos(t), y, z + rz * sin(t)
                row.append(warp(*p, t) if warp else p)
            rows.append(row)
        return rows

    def add(name, finish, rows, parent=root, edge=0, tint=None):
        key = parent, finish, edge, tint
        label, verts, faces = batches.setdefault(key, (name, [], []))
        v, f = solid(rows)
        base = len(verts)
        verts.extend(v)
        faces.extend([[base + i for i in face] for face in f])

    def loft(name, finish, profile, parent=root, n=12, edge=0, warp=None, tint=None):
        add(name, finish, sections(profile, n, warp), parent, edge, tint)

    def cord(name, finish, points, r, parent=root, sides=7):
        w.pipe(name, points, r, finish, parent, sides=sides, bevel=.0007, atlas=atlas)

    def gem(name, finish, center, radii, parent=root, n=10, tint=None):
        w.oval(name, center, radii, finish, parent, segments=n, rows=6,
               smooth=True, bevel=0, atlas=atlas, tint=tint)

    def hoop(name, center, radius, wire, finish='gold', parent=root, n=20):
        w.ring(name, center, (0, 0, 1), radius, wire, finish, parent,
               segments=n, sides=6, bevel=.0005, atlas=atlas)

    # A fluted riding coat with the placket pulled diagonally across the ribs.
    def pleat(x, y, z, t):
        r = 1 + (.022 + .025 * cos(13*y)) * sin(8*t + 5*y)
        return x*r, y, z*r

    loft('Storm broadcloth', 'navy', [
        (.908, 0, .014, .184, .134), (.979, 0, .012, .18, .135),
        (1.054, 0, 0, .148, .113), (1.119, 0, 0, .139, .107),
        (1.153, 0, -.004, .15, .12), (1.175, 0, 0, .144, .115),
        (1.285, 0, -.01, .184, .137), (1.368, 0, -.012, .206, .145),
        (1.434, 0, 0, .224, .126), (1.486, 0, 0, .191, .11),
        (1.522, 0, 0, .086, .081)], n=24, warp=pleat)
    loft('Sash', 'red', [(1.008, 0, .006, .18, .139), (1.041, 0, 0, .169, .133),
                         (1.096, 0, 0, .154, .122)], n=24,
         warp=lambda x, y, z, t: (x, y + .17*x, z))
    loft('Sam Browne', 'leather', [(1.05, 0, 0, .165, .134), (1.115, 0, 0, .157, .125)],
         n=24, edge=.004)
    for y, rx, rz in [(1.055, .166, .135), (1.108, .159, .128)]:
        loft('Belt piping', 'bronze', [(y, 0, 0, rx, rz), (y+.005, 0, 0, rx, rz)], n=24, edge=.001)

    def buckle(x, y, z, width, height, parent):
        frame = w.box('Pierced buckle', (x, y, z), (width, height, .014),
                      'gold', parent, bevel=.002, atlas=atlas)
        hole = [[(x + a*width*.36, h, z + b*.03) for a,b in [(1,1),(-1,1),(-1,-1),(1,-1)]]
                for h in (y-height*.32, y+height*.32)]
        w.cut(frame, *solid(hole))
        cord('Tongue', 'gold', [(x-width*.44, y, z), (x+.005, y, z)], .003, parent)

    buckle(0, 1.081, -.138, .094, .062, root)
    cord('Lapel roll', 'red', [(-.11, 1.492, -.077), (-.113, 1.445, -.121),
         (.062, 1.306, -.15), (.08, 1.19, -.106), (.073, 1.108, -.099)],
         [.036, .033, .017, .011, .006])
    for s, side in [(-1, 'l'), (1, 'r')]:
        leg = w.group('leg_' + side, (s*.091, .934, 0), root)
        arm = w.group('arm_' + side, (s*.222, 1.433, 0), root)

        def limb(name, finish, profile, parent, n=12, edge=0):
            loft(name, finish, [(y, s*x, z, a, b) for y, x, z, a, b in profile], parent, n, edge)

        limb('Breeches', 'slate', [(.418,.107,0,.058,.06), (.506,.11,-.019,.068,.076),
             (.542,.109,-.024,.075,.082), (.563,.108,-.014,.068,.074),
             (.59,.11,-.008,.077,.088), (.616,.11,-.004,.073,.083),
             (.76,.102,0,.091,.114), (.89,.091,.009,.099,.12), (.973,.087,0,.091,.095)], leg)
        limb('Hessian boots', 'leather', [(.033,.116,-.065,.072,.142),
             (.07,.116,-.068,.075,.144), (.098,.115,-.057,.071,.13),
             (.135,.113,-.008,.056,.077), (.16,.112,0,.055,.064),
             (.175,.112,.003,.062,.068), (.19,.112,0,.056,.065),
             (.222,.112,.008,.058,.069), (.34,.11,.017,.072,.083),
             (.42,.109,.005,.07,.077), (.465,.108,-.009,.068,.077)], leg, 14)
        limb('Stacked heel', 'obsidian', [(0,.116,.025,.061,.053), (.046,.116,.025,.064,.054)], leg, edge=.004)
        limb('Welt', 'obsidian', [(.009,.116,-.072,.074,.148), (.042,.116,-.072,.078,.148)], leg, 16, .004)
        for y, x, z, a, b, h in [(.183,.112,.002,.063,.073,.029), (.404,.109,0,.079,.089,.068)]:
            limb('Turned cuff', 'leather', [(y,x,z,a,b), (y+h,x,z,a+.005,b+.004)], leg, edge=.004)
            limb('Boot braid', 'bronze', [(y+.004,x,z,a+.002,b+.002), (y+.012,x,z,a+.003,b+.003)], leg, edge=.001)
        buckle(s*.112, .198, .076, .044, .031, leg)

        # Two swept, lined gores. Each angular section doubles back along its lining.
        rows = []
        for y, spread, trail, gap in [(.505+.083*s,.262,.305,.32), (.65,.254,.263,.23),
                                      (.82,.223,.205,.115), (.965,.192,.166,.018), (1.076,.15,.127,-.025)]:
            strip = []
            for i in range(11):
                u = i/10
                t = gap + (1.68-gap)*u
                fold = .014*sin(5*pi*u+3*y) * (1.33-y)
                strip.append((s*(spread+fold)*sin(t), y + (1.076-y)*(.37*u**3+.07*cos(2*pi*u)),
                              .015 + (trail+fold)*cos(t)))
            if s > 0:
                strip.reverse()
            rows.append(strip + [(x*.927, h, z*.925) for x, h, z in reversed(strip)])
        add('Swallowtails', 'red', rows, tails)
        cord('Silk hem', 'gold', rows[0][:11], .006, tails)
        for j in (0, 10):
            cord('Braid', 'gold', [r[j] for r in rows], .004, tails)
        cord('Tail dart', 'navy', [r[5] for r in rows], [.004,.012,.014,.013,.01], tails)

        limb('Gathered sleeves', 'navy', [(.991,.289,-.071,.051,.056),
             (1.126,.29,-.013,.068,.076), (1.15,.288,.009,.058,.062),
             (1.176,.286,.012,.07,.075), (1.196,.278,.012,.065,.073),
             (1.222,.273,.009,.071,.082), (1.332,.252,0,.079,.087),
             (1.409,.231,0,.089,.096), (1.462,.221,0,.076,.082), (1.492,.21,0,.045,.055)], arm)
        limb('Epaulette', 'red', [(1.408,.241,0,.086,.105), (1.456,.227,0,.093,.106),
             (1.495,.205,0,.08,.083), (1.508,.199,0,.051,.058)], arm, 14)
        limb('Shoulder bullion', 'gold', [(1.412,.241,0,.09,.109),(1.428,.237,0,.093,.111)], arm, 14, .002)
        limb('Gauntlets', 'leather', [(.806,.282,-.123,.031,.037), (.843,.287,-.126,.039,.052),
             (.903,.291,-.112,.035,.054), (.952,.29,-.09,.04,.044),
             (1.016,.292,-.063,.065,.069), (1.064,.292,-.044,.077,.083)], arm)
        for y, z, a in [(.957,-.09,.046), (1.043,-.05,.077)]:
            limb('Rank band', 'gold', [(y,.292,z,a,a+.006), (y+.012,.292,z+.004,a+.002,a+.009)], arm, edge=.002)
        for i in range(4):
            z = -.163+.023*i
            cord('Curled finger', 'leather', [(s*.299,.85,z), (s*.295,.803+.005*i,z),
                 (s*.271,.78+.007*i,z+.004), (s*.253,.797+.007*i,z+.008)], [.014,.014,.012,.009], arm, 6)
        cord('Thumb', 'leather', [(s*.278,.897,-.14),(s*.259,.851,-.172),(s*.249,.826,-.15)], [.024,.018,.013], arm)
        for y, z in [(1.181,-.099),(1.255,-.12),(1.329,-.144),(1.403,-.136)]:
            gem('Frog button', 'gold', (s*.084,y,z), (.011,.011,.008), n=8)
        strap = [(s*.115,1.111,.084),(s*.152,1.295,.104),(s*.151,1.431,.109),
                 (s*.146,1.498,.054),(s*.149,1.496,-.052),(s*.139,1.428,-.101),
                 (s*.106,1.328,-.137),(s*.088,1.111,-.11)]
        cord('Harness', 'leather', strap, .022, sides=8)
        cord('Brass welt', 'bronze', [(x+s*.017,y+.006,z*1.08) for x,y,z in strap], .004)

    # The manometer sits clear of the collar. Bore a true open bezel around the dial.
    cy = 1.322

    def drum(lo, hi, r, n=32):
        return solid(sections([(lo,0,0,r,r),(hi,0,0,r,r)], n,
                              lambda x,y,z,t: (x,cy-z,y)))

    w.mesh('Movement', *drum(.092,.174,.146), 'bronze', root, bevel=.006, atlas=atlas)
    bezel = w.mesh('Sight glass mount', *drum(.161,.203,.135), 'gold', root, bevel=.003, atlas=atlas)
    w.cut(bezel, *drum(.135,.226,.115))
    w.mesh('Enamel dial', *drum(.174,.19,.116), 'navy', root, bevel=.002, atlas=atlas)
    hoop('Chapter ring', (0,cy,.195), .076, .004, n=32)
    for i in range(-10,11):
        t = i*pi/12
        r = .081 if i%3 == 0 else .093
        cord('Graduation', 'red' if i>7 else 'ivory',
             [(a*sin(t),cy+a*cos(t),.195) for a in (r,.108)], .004 if i%3 == 0 else .0025, sides=5)
    for i in range(8):
        t = i*pi/4
        gem('Bezel screw', 'steel', (.125*sin(t),cy+.125*cos(t),.204), (.006,.006,.004), n=8)
    cord('Indicator', 'gold', [(-.041,cy-.042,.204), (0,cy,.206), (.069,cy+.074,.206)], [.011,.009,.002])
    hoop('Oculus', (0,cy,.213), .044, .009)
    w.oval('Pilot light', (0,cy,.212), (.04,.04,.019), 'turquoise', root,
           segments=18, rows=8, smooth=True, bevel=0, atlas='crystal')
    for s in (-1,1):
        cord('Capillary', 'copper', [(s*.127,1.359,.149),(s*.164,1.34,.143),
             (s*.168,1.24,.14),(s*.132,1.173,.151),(s*.064,1.139,.154),(s*.064,1.084,.118)], .011)
        gem('Valve', 'gold', (s*.064,1.139,.154), (.019,.023,.019))

    loft('Neck', 'skin', [(1.472,0,0,.065,.064),(1.607,0,-.011,.054,.064)])
    loft('Standing collar', 'red', [(1.459,0,0,.116,.113),(1.495,0,0,.103,.101),
         (1.557,0,0,.117,.112)], n=20, warp=lambda x,y,z,t:(x,y+.35*z,z))
    cord('Collar piping', 'gold', [(.117*cos(i*pi/12),1.557+.039*sin(i*pi/12),.112*sin(i*pi/12))
         for i in range(-6,19)], .005)
    # Flatten the facial plane while retaining the occipital dome and narrow jaw.
    loft('Portrait', 'skin', [(1.551,0,-.066,.029,.032),(1.563,0,-.049,.047,.059),
         (1.594,0,-.021,.068,.086),(1.635,0,-.013,.082,.097),
         (1.659,0,-.01,.082,.092),(1.676,0,-.012,.085,.098),
         (1.726,0,-.004,.088,.101),(1.778,0,0,.067,.077),(1.794,0,0,.035,.042)],
         n=20, warp=lambda x,y,z,t:(x,y,z-.014*sin(2*t)**2 if z<-.04 else z))
    loft('Bridge', 'skin', [(1.612,0,-.11,.013,.009),(1.622,0,-.115,.015,.018),
         (1.631,0,-.115,.01,.017),(1.673,0,-.1,.009,.01)], n=8)
    cord('Mouth', 'red', [(-.022,1.599,-.108),(0,1.596,-.113),(.021,1.6,-.108)], [.001,.004,.001])
    loft('Chignon', 'hair', [(1.562,0,.056,.058,.038),(1.616,0,.046,.089,.072),
         (1.714,0,.022,.102,.103),(1.775,0,0,.087,.09)], n=16)
    for s in (-1,1):
        gem('Ear', 'skin', (s*.082,1.635,-.002), (.016,.032,.02))
        hoop('Earring', (s*.092,1.597,-.009), .014,.003,n=12)
        gem('Eye', 'ivory', (s*.034,1.651,-.105), (.017,.006,.007))
        gem('Iris', 'obsidian', (s*.033,1.651,-.111), (.006,.003,.006), n=8)
        cord('Brow', 'hair', [(s*.014,1.665,-.11),(s*.043,1.674,-.108),(s*.062,1.669,-.098)], [.004,.005,.001])
        cord('Temple curl', 'hair', [(s*.059,1.743,-.075),(s*.083,1.699,-.069),
             (s*.084,1.647,-.039),(s*.075,1.606,-.053)], [.023,.019,.012,.002])
        for j in range(3):
            cord('Nape wave', 'hair', [(s*(.021+j*.025),1.739,.08), (s*(.023+j*.027),1.67,.11-j*.013),
                 (s*(.042+j*.021),1.614,.099-j*.013),(s*(.024+j*.019),1.575,.107-j*.01)], [.026,.024,.021,.005])

    # Three cocked edges rise between the prow and two swept rear corners.
    loft('Crown', 'navy', [(1.712,0,0,.127,.132),(1.788,0,0,.119,.127),
         (1.834,0,0,.107,.111),(1.85,0,0,.083,.088)], n=24)
    loft('Hatband', 'red', [(1.748,0,0,.127,.134),(1.786,0,0,.123,.131)], n=24, edge=.002)

    def cock(x,y,z,t):
        lobe = sin(3*t)
        rise = (y-1.723)/.068
        return x*(1+.17*lobe), y + rise*(.037-.053*lobe) + .08*x, z*(1+.17*lobe)

    brim = sections([(1.723,0,0,.121,.131),(1.736,0,0,.181,.188),
                     (1.77,0,0,.205,.215),(1.791,0,0,.209,.219)], 36, cock)
    # Hollow upper surface follows the tipped brim back down to the crown.
    brim.extend([[(x*.95,y+.009,z*.95) for x,y,z in row] for row in reversed(brim[:-1])])
    add('Cocked felt', 'navy', brim, edge=.002)
    cord('Admiralty lace', 'gold', brim[3]+[brim[3][0]], .007)
    # Winged compass badge on the tall rear fold, pitched to follow the felt.
    hoop('Compass rose', (0,1.819,.183), .022,.004,n=16)
    cord('Lodestone', 'gold', [(0,1.781,.177),(0,1.82,.19),(0,1.861,.19)], [.002,.01,.002])
    for s in (-1,1):
        for j in range(3):
            cord('Flight pin', 'gold', [(s*.022,1.805+j*.011,.181),
                 (s*.046,1.807+j*.011,.184),(s*(.063+.013*j),1.813+j*.013,.188)], [.004,.005,.001])
        gem('Goggle', 'glass', (s*.052,1.779,-.128), (.041,.041,.022))
        hoop('Eyepiece', (s*.052,1.779,-.141), .041,.008)
    cord('Nosepiece', 'bronze', [(-.015,1.776,-.143),(0,1.786,-.15),(.015,1.776,-.143)], .006)

    for (parent, finish, edge, tint), (name, verts, faces) in batches.items():
        w.mesh(name, verts, faces, finish, parent, bevel=edge, smooth=not edge,
               relief=.0006 if not edge else 0, atlas=atlas, tint=tint)
