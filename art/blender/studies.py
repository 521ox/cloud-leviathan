"""Sunward fleet finishes. Metres in bind space, with separate trim lanes."""
from math import cos, sin, tau
import numpy as np


# Radius, half-chord, pitch and sweep. Shared by construction and UV projection.
BLADE = ((.31,.081,.07,0),(.67,.134,.108,.03),(1.46,.37,.132,.16),
         (1.89,.41,.073,.27),(1.97,.28,.046,.29))


def finish(part, surface, trim=()):
    part.atlas = 'joinery'
    part.surface = surface
    part.trim = trim


def board(d, x, a, b, tint):
    d.w.box('Quarterdeck oak', (x,-.1,(a+b)/2), (.486,.2,b-a-.021), 'wood', d.root,
            bevel=.016, tint=tint, density=.4)
    finish(d.w.parts[-1], 'oak')


def wheelhouse(d):
    # Glass sits behind two stepped brass reveals. The bulkhead is open to
    # the room; everything from the instrument shelf back has real parallax.
    def box(label, xyz, size, surface='navy', bevel=.012, lane=None, tint=None):
        key = {'pane':'glass','lamp':'ember','brass':'gold','cast':'iron','cabin':'wood',
               'trim':'bronze','oak':'wood'}.get(surface,surface)
        d.w.box(label, xyz, size, key, d.root, bevel=bevel, tint=tint)
        finish(d.w.parts[-1], surface, () if lane is None else (lane, xyz, size))

    for s in (-1,1):
        box('Wing plate', (s*1.11,2.5,14.39), (.33,2.37,.25))
        box('Fluted stile', (s*1.104,2.5,14.242), (.142,2.37,.07), 'trim', lane=0)
        box('Inside jamb', (s*.95,2.56,14.8), (.055,1.6,.95), 'cabin')
    box('Apron', (0,1.52,14.375), (2.17,.51,.23))
    box('Crown', (0,3.53,14.37), (2.33,.35,.23))
    for h in (1.42,3.55):
        box('Riveted strap', (0,h,14.245), (2.16,.154,.042), 'trim', lane=1)
    for h in (1.755,3.365):
        box('Drip rail', (0,h,14.27), (2.32,.108,.36), 'brass', .022)
        box('Rail inlay', (0,h,14.085), (2.21,.062,.024), 'trim', .006, lane=0)
    for x in (-.945,-.315,.315,.945):
        box('Mullion', (x,2.56,14.315), (.095,1.55,.185), 'brass', .018)
        box('Gasket', (x,2.56,14.21), (.041,1.49,.03), 'cast', .009)
        for y in (1.95,3.16):
            box('Collar', (x,y,14.29), (.126,.085,.207), 'brass')
    for x in (-.63,0,.63):
        box('Crown glass', (x,2.56,14.32), (.556,1.512,.018), 'pane', 0)
        box('Transom', (x,2.995,14.28), (.56,.046,.075), 'brass', .008)
        for side in (-1,1):
            d.w.beam('Sunburst', (x,3,14.274), (x+side*.263,3.308,14.274),
                     .023,.027,'gold',d.root,bevel=.004)
            finish(d.w.parts[-1], 'brass')

    box('Lacquered back', (0,2.56,15.25), (1.95,1.65,.1), 'cabin', tint=(.82,.56,.31))
    for x in (-.87,-.48,.48,.87):
        box('Cabinet rib', (x,2.56,15.15), (.048,1.57,.085), 'brass')
    for y in (1.83,2.18,3.16):
        box('Shelf', (0,y,14.94), (1.86,.074,.56), 'cabin')
        box('Shelf lip', (0,y,14.645), (1.85,.043,.045), 'brass', .007)
    for side in (-1,1):
        x = .675*side
        box('Lamp niche', (x,2.69,15.12), (.29,.81,.09), 'lamp', tint=(.25,.16,.07))
        for i in range(6):
            box('Louvre', (x,2.38+.117*i,15.04), (.32,.031,.072), 'cast', .004)
        box('Lamp arm', (side*.56,2.88,14.73), (.03,.47,.03), 'brass')
        box('Oil lantern', (side*.56,2.59,14.73), (.118,.24,.108), 'lamp')
        for y in (2.46,2.72):
            box('Shade', (side*.56,y,14.73), (.17,.042,.15), 'brass')
        for dx in (-.064,.064):
            box('Cage', (side*.56+dx,2.59,14.682), (.012,.25,.02), 'brass', .003)
    d.w.ring('Chronometer', (0,2.63,15.08), (0,0,1), .246,.033,'gold',d.root,segments=24,sides=6)
    finish(d.w.parts[-1], 'brass')
    for i in range(12):
        a = tau*i/12
        box('Hour mark', (.195*sin(a),2.63+.195*cos(a),15.04), (.024,.036,.027), 'lamp', .003)
    for x,y in ((.113,2.74),(-.154,2.68)):
        d.w.beam('Clock hand',(0,2.63,15),(x,y,15),.018,.018,'gold',d.root,bevel=.003)
        finish(d.w.parts[-1], 'brass')
    for i in range(11):
        h = .16+.035*((i*3)%5)
        x = (i-5)*.135
        box('Logbook', (x,2.216+h/2,14.93), (.117,h,.21), 'cabin',
            tint=((.15,.23,.44),(.83,.23,.14),(.19,.48,.38),(.58,.29,.14))[i%4])
        box('Binding', (x,2.19+h,14.822), (.104,.018,.012), 'brass', .003)
    box('Threshold', (0,.053,14.11), (2.54,.106,.55), 'cast', .024)
    box('Tread', (0,.109,14.055), (2.4,.018,.38), 'trim', .006, lane=3)
    box('Threshold bead', (0,.064,13.83), (2.43,.061,.025), 'trim', .006, lane=2)
    # Skin the narrow front of the octagonal footing without replacing the tower.
    box('Boot plate',(0,.38,14.155),(2.31,.54,.13))
    box('Kick rail',(0,.4,14.082),(2.32,.148,.045),'trim',lane=1)
    box('Waist',(0,.956,14.395),(2.16,.45,.28))
    box('Weld bead',(0,1.08,14.242),(2.17,.056,.03),'trim',.005,lane=2)


FINISHES = {
    'iron': ('cast',(1,1,1)), 'steel': ('cast',(1.35,1.51,1.72)),
    'obsidian': ('cast',(.19,.16,.17)), 'slate': ('cast',(.68,.79,.96)),
    'rock': ('cast',(.75,.64,.52)), 'leather': ('cast',(1.56,.68,.37)),
    'bronze': ('brass',(.82,.63,.47)), 'gold': ('brass',(1,1,1)),
    'copper': ('brass',(1,.52,.32)), 'navy': ('navy',(1,1,1)),
    'verdigris': ('navy',(.66,1.74,1.18)), 'wood': ('oak',(1,1,1)),
    'turquoise': ('lacquer',(.018,.49,.48)), 'jade': ('lacquer',(.015,.28,.23)),
    'ivory': ('lacquer',(.97,.8,.57)), 'red': ('lacquer',(.78,.031,.014)),
    'glass': ('pane',(1,1,1)), 'ember': ('lamp',(1,.49,.19)),
}


def dress(parts):
    # Preserve per-piece tints when batching several finishes on a single pivot.
    for part in parts:
        if part.surface: continue
        layer, tint = FINISHES[part.finish]
        pivot = part.parent.name
        if pivot.startswith('flag_'):
            layer = 'standard' if pivot.startswith('flag_house') else 'pennant'
            tint = {'navy':(.024,.069,.13),'red':(.64,.028,.016),
                    'gold':(.97,.54,.12),'ivory':(.94,.82,.57)}[part.finish]
        elif pivot == 'rotor' and part.finish in ('red','ivory'):
            layer = 'enamel'
            tint = (1,.037,.026) if part.finish == 'red' else (1,1,1)
            part.density = 3.5
        elif part.atlas == 'crystal':
            layer, tint = 'jewel', (.08,.92,1) if pivot == 'grapple' else (1,.55,.16)
        elif pivot == 'turbine' and part.finish == 'verdigris':
            tint = (.65,1,.86)
        part.tint = tuple(a*b for a,b in zip(part.tint,tint))
        finish(part, layer)


def coordinates(part, face):
    """UV0 in bind metres. Blender Z is height and negative Y runs aft."""
    x,y,z = face.T
    if part.surface == 'enamel' and part.parent.name == 'rotor':
        # Recover chord and span from the swept turbine profile. Both skins
        # share the same hem even where the blade twists around its spar.
        stations,widths,_,sweeps = zip(*BLADE)
        r = np.hypot(x,z)
        for _ in range(3):
            skew = np.interp(r,stations,sweeps)
            a = np.rint((np.arctan2(z,x)-skew)*9/tau)*tau/9 + skew
            r = x*np.cos(a) + z*np.sin(a)
        chord = (z*np.cos(a)-x*np.sin(a))/np.interp(r,stations,widths)
        return np.column_stack((.5+chord*.425,.955-(r-.31)*.55))
    if part.trim:
        lane,center,*layout = part.trim
        # Convert the local mesh back to the author's Y-up prefab coordinates.
        p = (face+np.asarray(part.parent.pos))[:,[0,2,1]] * (1,1,-1) - center
        if len(layout) == 3:
            radius,width,axis = layout
            u = np.unwrap(np.arctan2(p[:,(axis+1)%3],p[:,(axis+2)%3]))/tau*max(1,round(tau*radius/2))
            v = p[:,axis]/width
        elif len(layout) == 2:
            along,across = layout
            u,v = p@along/2,p@across
        else:
            size = layout[0]
            if size[0] < size[1]: u,v = z/2,(x-center[0])/size[0]
            elif size[2] > size[1]: u,v = x/2,(y+center[2])/size[2]
            else: u,v = x/2,(z-center[1])/size[1]
        return np.column_stack((u,1-(lane+.5+.87*v)/4))
    axis = np.argmax(np.abs(np.cross(face[1]-face[0],face[2]-face[0])))
    if part.surface == 'oak':
        # Phase the boards by course; keep long fibres parallel to the bow.
        if part.parent.name == 'bridge':
            return np.column_stack((y/2,x/6+np.floor(y.mean()/.4+.5)*.381966))
        if part.parent.name in ('watch','wheel'):
            return np.column_stack((x/2+y/2,z/6))
        course = np.floor(x.mean()*2) + (part.tint[1]-.9)*3
        u,v = ((z,y),(x,z),(x,y))[axis]
        return np.column_stack((u/2+course*.381966,v/6+course*.618034))
    u,v = ((y,z),(x,z),(x,y))[axis]
    return np.column_stack((u/1.5,v/1.5))
