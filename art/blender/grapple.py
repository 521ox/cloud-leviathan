"""Winch dart and its detachable load. Local +Z follows the cable tangent."""

from math import hypot, pi

from fortress import Foundry, circle, loft


def grapple(w):
    head = w.group('grapple')
    metal = Foundry(w, head)
    metal.bore('Cable ferrule', 0, 0, [(-1.26,.19),(-1.16,.26),(-.87,.26),(-.71,.32)],
               'bronze', [(-1.34,.127),(-.92,.102)], 'z', 12)
    metal.turn(0,0,[(-.83,.32),(-.74,.39),(-.57,.39),(-.5,.315),
                    (-.24,.315),(-.12,.44),(.045,.44),(.19,.23)],'iron',12,'z')
    for z,r in ((-1.1,.277),(-.66,.425),(-.255,.365),(.015,.462)):
        metal.drum(0,0,z-.035,z+.035,r,'gold',12,'z',.01)
    metal.turn(0,0,[(.12,.244),(.21,.24),(.415,.045)],'steel',8,'z')
    w.ring('Induction coil',(0,0,-.418),(0,0,1),.361,.077,'turquoise',head,
           segments=16,sides=6,bevel=.004,atlas='crystal')

    # Each fluke is a forged plate with a lightening eye behind the cutting edge.
    outline = [(.31,-.17),(.49,-.23),(.69,-.173),(.882,.006),(1.015,.28),
               (1.05,.6),(1.008,.853),(.865,1.09),(.594,1.24),(.727,.899),
               (.759,1.005),(.854,.765),(.865,.48),(.784,.307),(.624,.171),(.332,.102)]
    for u,v in circle(4):
        def point(r,z,t=0):
            return (r*u-t*v,r*v+t*u,z)

        jaw = w.mesh('Scalloped fluke', *loft([[point(r,z,t) for r,z in outline]
                                                for t in (.091,-.091)]),
                     'gold',head,bevel=.022,density=1.4)
        eye = [[point(.761+.084*a,.1+.105*b,t) for a,b in circle(8)] for t in (.16,-.16)]
        w.cut(jaw,*loft(eye))
        w.pipe('Knuckle', [point(.475,-.047,t) for t in (-.137,.137)], .144,
               'bronze',head,sides=10,bevel=.014)
        w.pipe('Axle', [point(.475,-.047,t) for t in (-.158,.158)], .081,
               'steel',head,sides=6,bevel=.009)
        w.pipe('Return cylinder',[point(.325,-.697),point(.612,-.343)],.076,
               'copper',head,sides=8,bevel=.009)
        w.pipe('Piston',[point(.575,-.389),point(.818,-.081)],.046,
               'steel',head,sides=6,bevel=.006)
        for t in (-.09,.09):
            w.pipe('Spine inlay',[point(r,z,t) for r,z in
                   ((.883,.167),(.961,.413),(.968,.665),(.909,.867),(.839,.997))],
                   [.014,.035,.038,.026,.008],'verdigris',head,sides=5,bevel=.004)
    metal.pour()


def ore(w):
    root = w.group('ore')
    # Offset strata break up the silhouette before the workshop's rock displacement.
    rows = []
    for h,r,dx,dz in ((-.64,.32,.08,.06),(-.39,.677,0,.014),(.08,.769,-.04,0),
                      (.41,.632,.019,-.075),(.576,.33,-.08,.03)):
        rows.append([(dx+r*u*k,h,dz-.9*r*v*k) for (u,v),k in
                     zip(circle(8,h*.42),(1,.87,1.07,.94,1.04,.93,.92,1.08))])
    w.mesh('Basalt matrix',*loft(rows),'rock',root,relief=.092,tint=(.66,.51,.48))
    for side in (-1,1):
        w.pipe('Native gold',[(x,y,side*z) for x,y,z in
               ((-.56,-.25,.21),(-.442,-.196,.434),(-.184,.082,.621),
                (.067,-.044,.642),(.282,.169,.551),(.51,.204,.268))],
               [.019,.049,.064,.044,.061,.025],'gold',root,sides=5,bevel=.006)
    for i,(tip,r) in enumerate((((-.35,1.24,.17),.254),((.476,.942,-.244),.214),
                               ((.985,.398,.12),.191),((-.939,.34,-.352),.177),
                               ((.19,.54,.913),.159),((-.207,-.46,-.928),.192))):
        # Sweep perpendicular to each growth axis, including the lateral shards.
        x,y,z = tip
        span = hypot(x,z)
        length = hypot(x,y,z)
        u,v = x/span,z/span
        rim = circle(6,i*pi/7)
        rings = [[(x*t+r*k*(a*v-b*u*y/length), y*t+r*k*b*span/length,
                   z*t-r*k*(a*u+b*v*y/length)) for a,b in rim]
                 for t,k in ((.29,.8),(.78,1),(.924,.55),(1,.085))]
        w.mesh('Honey quartz',*loft(rings),'ember',root,bevel=.009,atlas='crystal')


def build(w):
    grapple(w)
    ore(w)
