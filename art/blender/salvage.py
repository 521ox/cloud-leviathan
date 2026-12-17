"""Boarding spoils, gun casualties and the captive cable traveller (Y up)."""

from math import cos, pi, sin, tau
from random import Random

from fortress import Foundry, circle, loft, slab, turned


def arch(a,b,outer,inner):
    # Barrel vault swept along X. The lining leaves room for the rolled charts.
    arc = [(sin(i*pi/12),-cos(i*pi/12)) for i in range(13)]
    profile = [(outer*y,outer*z) for y,z in arc]
    if inner:
        profile.extend((inner*y,inner*z) for y,z in reversed(arc))
    return loft([[(x,.65+y,z) for y,z in profile] for x in (a,b)])


def scroll(d,z,height,span,tilt):
    # One continuous sheet, with exposed spiral ends and a loose outer lip.
    def section(x):
        strip = []
        for i in range(19):
            a = i*tau/12-.9
            r = .04+.0037*i
            strip.append((x,height+x*tilt+r*cos(a),z+r*sin(a)))
        return strip

    rows = []
    for x in (-span,span):
        edge = section(x)
        inside = [(x,y-.012*cos(i*tau/12-.9),v-.012*sin(i*tau/12-.9))
                  for i,(_,y,v) in enumerate(edge)]
        rows.append(edge+inside[::-1])
    d.add(loft(rows),'ivory',.002)
    for x in (-span*.67,span*.67):
        d.drum(height+x*tilt,z,x-.032,x+.032,.112,'turquoise',10,'x',.005)
    for x in (-.092,.092):
        d.drum(height+x*tilt,z,x-.016,x+.016,.11,'gold',10,'x',.004)


def treasure(w):
    root = w.group('treasure')
    d = Foundry(w,root)
    lid = Foundry(w,w.group('chest_lid',(0,.65,-.446),root))
    coffer = w.box('Lacquered coffer',(0,.344,0),(1.48,.59,.854),'navy',root,bevel=.024)
    w.cut(coffer,*slab((0,.565,0),(1.307,.74,.707)))
    d.box((0,.102,0),(1.52,.105,.89),'bronze')
    d.strap((0,.201,.434),(1.37,.072,.021),0)
    lid.strap((0,.68,.46),(1.36,.053,.018),0)
    for s in (-1,1):
        d.box((0,.609,s*.428),(1.52,.068,.054),'gold',bevel=.009)
        d.box((s*.728,.609,0),(.068,.068,.842),'gold',bevel=.009)
        for t in (-1,1):
            d.box((s*.675,.055,t*.367),(.17,.11,.156),'iron')
            d.box((s*.707,.341,t*.389),(.11,.507,.114),'bronze')
            for h in (.192,.547):
                d.drum(s*.707,h,t*.451-.018,t*.451+.018,.031,'gold',6,'z',.005)
        x = s*.462
        d.box((x,.371,.439),(.114,.464,.039),'bronze',bevel=.008)
        d.drum(.65,-.446,x-.115,x+.115,.051,'bronze',10,'x',.008)
        d.drum(.65,-.446,x-.139,x+.139,.031,'gold',8,'x',.006)
        lid.add(arch(x-.061,x+.061,.451,.407),'gold',.008)
        lid.add(arch(s*.696-.044,s*.696+.044,.436,0),'bronze',.011)
        lid.add(arch(s*.74-.012,s*.74+.012,.354,0),'navy',.008)
        lid.box((x,.628,.472),(.084,.212,.034),'leather',bevel=.007)
        buckle = w.box('Pierced hasp',(x,.536,.499),(.156,.154,.044),'gold',
                       lid.root,bevel=.009)
        w.cut(buckle,*slab((x,.536,.499),(.082,.083,.13)))
        lid.drum(x,.535,.47,.538,.028,'bronze',6,'z',.005)
        lid.box((0,.677,s*.425),(1.47,.055,.038),'gold',bevel=.008)
    lid.add(arch(-.69,.69,.422,.375),'navy')
    lid.add(arch(-.048,.048,.434,.412),'bronze',.006)
    d.drum(0,.387,.424,.477,.208,'bronze',12,'z')
    d.drum(0,.387,.476,.493,.171,'verdigris',12,'z',.006)
    star = [(u*r,.387+v*r) for i,(u,v) in enumerate(circle(10,pi/2))
            for r in [.163 if i%2==0 else .073]]
    d.add(loft([[(x,y,z) for x,y in star] for z in (.49,.532)]),'gold',.007)
    w.box('Lamplit lining',(0,.46,0),(1.285,.062,.692),'ember',root,
          bevel=.016,atlas='filament')
    scroll(d,-.195,.643,.581,.079)
    scroll(d,.025,.679,.52,-.084)
    scroll(d,.236,.601,.602,.045)
    d.pour()
    lid.pour()


def burst_barrel(d):
    # The muzzle has peeled open; continue the torn outer shell down the bore.
    rim = circle(12)
    tears = (.19,-.04,.07,-.13,.23,.02,-.07,.16,-.09,.1,-.06,.03)
    rows = []
    for z,y,x,r,flare in ((.95,.53,-.21,.28,0),(.76,.56,-.16,.47,0),
                          (.29,.62,-.08,.51,0),(-.28,.66,.04,.405,0),
                          (-.84,.55,.21,.328,0),(-1.18,.417,.38,.32,0),
                          (-1.5,.466,.54,.386,1),(-1.5,.466,.54,.284,1),
                          (-1.15,.417,.38,.218,0),(-.58,.604,.128,.208,0)):
        row = []
        for i,(u,v) in enumerate(rim):
            radius = r+flare*(.077 if i%2 else -.031)
            row.append((x+radius*u,y+radius*v,z+flare*tears[i]))
        rows.append(row)
    d.add(loft(rows[::-1]),'bronze',.019,(.38,.31,.29))
    d.drum(.128,.604,-.645,-.61,.216,'obsidian',12,'z')
    for x,y,z,r in ((-.143,.57,.7,.482),(-.074,.624,.254,.51),(.082,.635,-.45,.39)):
        d.ring((x,y,z),r,.045,'iron',(0,0,1),14)
    d.drum(-.21,.53,.914,1.08,.188,'copper',8,'z')
    d.drum(.619,.21,-.973,.703,.16,'iron',10,'x')
    d.drum(.619,.21,-1.043,-.891,.221,'bronze',8,'x')


def wreck(w):
    root = w.group('wreck')
    d = Foundry(w,root)
    rng = Random(390)
    edge = [(u*r,v*r) for u,v in circle(26) for r in [rng.uniform(1.31,1.79)]]
    d.add(loft([[(x*k,y,-z*k) for x,z in edge] for y,k in
                ((.001,1),(.034,.91),(.082,.54))]),'obsidian',.006)
    d.turn(0,.19,[(.029,1.146),(.135,1.094),(.208,.931)],'iron',12)
    d.band((0,.086,.19),1.142,.094,2,count=12)
    d.studs(0,.19,.148,1.045,9,.053)
    burst_barrel(d)
    # One cheek remains on its bearing; the opposite half has torn off the bed.
    cheek = w.mesh('Split bearing',*turned(.62,.21,[(-.89,.357),(-.654,.357)],12,'x'),
                   'bronze',root,bevel=.017)
    w.cut(cheek,*turned(.62,.21,[(-1,.188),(-.57,.188)],10,'x'))
    d.box((-.779,.351,.21),(.252,.42,.617),'iron')
    d.turn(1.128,.542,[(.048,.353),(.195,.41),(.277,.358)],'bronze',9)
    d.drum(1.128,.542,.26,.335,.198,'iron',8)
    for i,(u,v) in enumerate(circle(14,.17)):
        length = rng.uniform(1.43,1.853)
        rise = rng.uniform(.09,.52) if i%3 else rng.uniform(.54,.89)
        rows = []
        for radius,y,width,height in ((.72,.119,.116,.088),(1.17,.18,.092,.068),
                                      (length,rise,.018,.014)):
            rows.append([(u*radius-v*a,y+b,v*radius+u*a) for a,b in
                         ((-width,-height),(width,-height),(width,height),(-width,height))])
        d.add(loft(rows),'wood' if i%3 else 'bronze',.009,(.29,.21,.16))
    for i,(u,v) in enumerate(circle(11,.38)):
        r = rng.uniform(1.18,1.57)
        x,z = u*r,v*r
        k = rng.uniform(.58,1.26)
        d.turn(x,z,[(.001,.175*k),(.117*k,.138*k),(.176*k,.059*k)],'obsidian',5)
        w.mesh('Banked coal',*turned(x,z,[(.14*k,.068*k),(.211*k,.028*k)],5),
               'ember',root,bevel=.006,atlas='filament')
    d.pour()


def trolley(w):
    root = w.group('trolley')
    d = Foundry(w,root)
    # A 78 mm radius cable sits in the waists of both sheaves along local Z.
    for z in (-.193,.193):
        d.turn(.217,z,[(-.102,.166),(-.068,.166),(-.036,.131),(.036,.131),
                       (.068,.166),(.102,.166)],'gold',14,'x',.007)
        d.drum(.217,z,-.184,.184,.069,'iron',10,'x',.008)
        d.drum(.217,z,-.203,.203,.043,'gold',6,'x',.006)
        d.drum(-.127,z,-.16,.16,.036,'bronze',8,'x',.006)
    for s in (-1,1):
        x = s*.138
        plate = w.box('Keeper plate',(x,.079,0),(.056,.39,.566),'verdigris',root,bevel=.019)
        w.cut(plate,*turned(.128,0,[(x-.08,.082),(x+.08,.082)],8,'x'))
        for z in (-.193,.193):
            d.pipe([(x,-.057,z),(s*.239,-.193,z*.64),(s*.36,-.298,0),
                    (s*.36,-.35,0)],.028,'leather',6)
        d.drum(-.35,0,s*.363-.039,s*.363+.039,.073,'gold',10,'x',.007)
        d.drum(-.35,0,s*.211-.102,s*.211+.102,.053,'leather',10,'x',.006)
        for a in (.119,.301):
            d.drum(-.35,0,s*a-.012,s*a+.012,.057,'bronze',8,'x',.004)
    d.drum(-.35,0,-.4,.4,.036,'steel',10,'x',.006)
    d.pour()


def build(w):
    treasure(w)
    wreck(w)
    trolley(w)
