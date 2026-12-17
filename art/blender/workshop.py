"""Y-up design tools for the travelling fortress. The only modeler is Blender."""
from dataclasses import dataclass
from math import cos, pi, sin, tau
from numbers import Real

import bmesh
import bpy
from mathutils import Vector as V


def blender(p):
    return V((p[0], -p[2], p[1]))


def game(p):
    return (p[0], p[2], -p[1])


@dataclass(eq=False)
class Pivot:
    name: str
    pos: V
    parent: object
    offset: V


@dataclass
class Part:
    source: object
    finish: str
    parent: Pivot
    bevel: float
    relief: float
    density: float
    atlas: str
    bone: object
    tint: tuple
    surface: str = ''
    trim: tuple = ()


def raw(name, points, faces, smooth=False):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata([blender(p) for p in points],[],list(faces),shade_flat=not smooth)
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(mesh);bm.free();mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def loft(rings, closed=False):
    n=len(rings[0]);faces=[]
    for k in range(len(rings) if closed else len(rings)-1):
        a=k*n;b=(k+1)%len(rings)*n
        for j in range(n):
            h=(j+1)%n
            faces.append((a+j,a+h,b+h,b+j))
    if not closed:
        end=(len(rings)-1)*n
        faces.extend((tuple(reversed(range(n))),tuple(range(end,end+n))))
    return [p for row in rings for p in row], faces


class Workshop:
    def __init__(self, domain):
        self.domain=domain
        self.pivots=[]
        self.parts=[]
        self.cuts=0

    def group(self,name,position=(0,0,0),parent=None):
        # Prefabs share a game origin. Keep them apart during projection to
        # avoid baking, e.g., the cannon's shading into the watchtower.
        if parent is None:
            i=sum(g.parent is None for g in self.pivots)
            stride=92 if self.domain=='islands' else 50 if self.domain=='fortress' else 0
            offset=V(((i%4)*stride,(i//4)*stride,0))
        else:
            offset=parent.offset
        pivot=Pivot(name,blender(position),parent,offset)
        self.pivots.append(pivot)
        return pivot

    def mesh(self,name,vertices,faces,finish,parent,*,bevel=.012,relief=0,density=1,
             atlas=None,smooth=False,bone=None,tint=None):
        obj=raw('Sculpt · '+name,vertices,faces,smooth or relief>0)
        self.parts.append(Part(obj,finish,parent,bevel,relief,density,atlas or self.domain,bone,tint or (1,1,1)))
        return obj

    def cut(self,obj,vertices,faces):
        tool=raw('Cutting die',vertices,faces)
        difference=obj.modifiers.new('Die cut','BOOLEAN')
        difference.operation='DIFFERENCE';difference.solver='EXACT';difference.object=tool
        with bpy.context.temp_override(object=obj,active_object=obj):
            bpy.ops.object.modifier_apply(modifier=difference.name)
        data=tool.data
        bpy.data.objects.remove(tool,do_unlink=True)
        bpy.data.meshes.remove(data)
        if not len(obj.data.polygons):raise ValueError(f'Cut erased {obj.name}')
        obj['DieCut']=True
        self.cuts+=1

    def beam(self,name,a,b,width,depth,finish,parent,**options):
        a,b=V(a),V(b)
        axis=(b-a).normalized()
        side=axis.cross(V((0,1,0)) if abs(axis.y)<.999 else V((0,0,1))).normalized()
        up=side.cross(axis).normalized()
        rings=[[p+side*(width*s*.5)+up*(depth*t*.5) for s,t in ((-1,-1),(1,-1),(1,1),(-1,1))] for p in (a,b)]
        return self.mesh(name,*loft(rings),finish,parent,**options)

    def box(self,name,center,size,finish,parent,**options):
        direction=V((0,0,size[2]*.5))
        return self.beam(name,V(center)-direction,V(center)+direction,size[0],size[1],finish,parent,**options)

    def pipe(self,name,points,radius,finish,parent,*,sides=10,**options):
        path=list(map(V,points)); rings=[]
        side=(path[1]-path[0]).orthogonal().normalized()
        for i,p in enumerate(path):
            axis=(path[min(len(path)-1,i+1)]-path[max(0,i-1)]).normalized()
            up=axis.cross(side).normalized()
            if up.length_squared<.01:up=axis.orthogonal().normalized()
            side=up.cross(axis)
            r=radius if isinstance(radius,Real) else radius[i]
            rings.append([p+r*(cos(tau*j/sides)*side+sin(tau*j/sides)*up) for j in range(sides)])
        return self.mesh(name,*loft(rings),finish,parent,**options)

    def ring(self,name,center,axis,major_radius,tube_radius,finish,parent,*,segments=32,sides=10,**options):
        c=V(center);a=V(axis).normalized();side=a.orthogonal().normalized();up=a.cross(side)
        rings=[]
        for i in range(segments):
            d=side*cos(tau*i/segments)+up*sin(tau*i/segments)
            rings.append([c+d*(major_radius+tube_radius*cos(tau*j/sides))+a*(tube_radius*sin(tau*j/sides)) for j in range(sides)])
        options.setdefault('smooth',True)
        return self.mesh(name,*loft(rings,True),finish,parent,**options)

    def oval(self,name,center,radii,finish,parent,*,segments=16,rows=10,**options):
        c=V(center);x,y,z=radii
        rings=[]
        for i in range(1,rows):
            a=i*pi/rows
            rings.append([c+V((x*sin(a)*cos(tau*j/segments),y*cos(a),z*sin(a)*sin(tau*j/segments))) for j in range(segments)])
        points,faces=loft(rings);del faces[-2:]
        for idx,dy in ((0,y),(len(points)-segments,-y)):
            tip=len(points);points.append(c+V((0,dy,0)))
            faces.extend((tip,idx+j,idx+(j+1)%segments) for j in range(segments))
        options.setdefault('smooth',True)
        return self.mesh(name,points,faces,finish,parent,**options)
