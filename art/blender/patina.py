"""Bind-space finish charts. The original projection remains the second UV set."""
import numpy as np
from finishes import PALETTES, linear


def assign(w):
    for p in w.parts:
        if p.atlas in ('Tidefire','filament','pericardium'):continue
        name=p.source.name.split('.')[0].split(' ',2)[-1]
        f=p.finish
        tint=linear(PALETTES[f][1])[:3]
        if name=='Enamel dial':
            layer='dial'; tint=(1,1,1)
        elif p.atlas in ('hide_ventricle','ichor'):
            layer='muscle'; tint=(1,.91,.92) if p.atlas=='hide_ventricle' else (.95,.38,.49)
        elif f=='ivory' and w.domain=='leviathan':
            layer='bone'; tint=(1,1,1)
        elif f in ('hide','shell'):
            layer='scales'; tint=(.65,.82,.73) if f=='hide' else (1,1,1)
        elif name in ('Deck edge','Gilt lattice','Grating webs','Joist caps'):
            layer='trim'; tint=(1,1,1)
        elif f in ('bronze','gold','copper'):
            layer='brass'; tint={'gold':(1,1,1),'bronze':(.8,.56,.45),'copper':(.94,.49,.68)}[f]
        elif f in ('boilerplate','navy','verdigris'):
            layer='navy'; tint=(.66,1,.57) if f=='verdigris' else (1,1,1)
        elif f in ('iron','steel'):
            layer='cast'; tint=(.63,.68,.78) if f=='iron' else (1,1,1)
        else:layer='grain'
        p.surface=p.atlas+'@'+layer
        p.tint=tuple(a*b for a,b in zip(p.tint,tint))
        p.trim=(name,layer)
        if layer=='dial':
            verts=p.source.data.vertices
            p.trim=(name,layer,sum(v.co.x for v in verts)/len(verts),sum(v.co.z for v in verts)/len(verts))


def coordinates(part,face):
    name,layer=part.trim[:2]
    x,y,z=face.T
    if layer=='dial':
        centre,height=part.trim[2:]
        return np.column_stack((.5+(x+part.parent.pos.x-centre)/.62,.5+(z+part.parent.pos.z-height)/.62))
    a,b,c=face[1]-face[0]; d,e,f=face[2]-face[0]
    axis=np.argmax((abs(b*f-c*e),abs(c*d-a*f),abs(a*e-b*d)))
    u,v=((y,z),(x,z),(x,y))[axis]
    if name=='Royal antler':
        # Growth rings follow the sweeping centreline. Unwrap across the
        # underside seam before interpolation, including the tapered tip.
        r=np.abs(x)
        cy=np.interp(r,[5,7,9,11,14,17,20],[29,27,25,23,21,18,14])
        cz=np.interp(r,[5,7,9,11,14,17,20],[-4,-2,1,3.7,5.7,6.7,6.6])
        u=(r-y+z)/1.72
        v=np.unwrap(np.arctan2(z-cz,y-cy))/np.pi
        return np.column_stack((u/2,v))
    if layer=='trim':
        if name=='Gilt lattice':
            u=(abs(x)*.55-z*.835)/3
            v=(abs(x)*.835+z*.55-9.42)/.85
            return np.column_stack((u,1-(.5+np.clip(v,-.44,.44))/4))
        # Diamond tread across the open webs; riveted straps on their rims.
        lane=1 if name=='Deck edge' else 3
        if np.ptp(y)>np.ptp(x):u,v=y,x if axis==2 else z
        width=.074 if name=='Grating webs' else .19
        t=np.clip((v-(v.min()+v.max())*.5)/width,-.45,.45)
        return np.column_stack((u/1.4,1-(lane+.5+t)/4))
    scale={'scales':6.8,'bone':2,'muscle':1.12,'grain':.71,'cast':.84,'brass':1.04,'navy':1.44}[layer]
    return np.column_stack((u/scale,v/scale))
