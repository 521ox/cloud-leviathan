"""Restore the baked projection targets to playable pivots and bind-space coordinates."""
from collections import defaultdict

import bpy
import numpy as np
from mathutils import Vector as V
from workshop import blender, game


def pivots(w):
    nodes={}
    def empty(name, pos, parent=None):
        obj=bpy.data.objects.new(name,None)
        bpy.context.collection.objects.link(obj)
        obj.parent=parent;obj.location=pos
        nodes[name]=obj
    for p in w.pivots:
        if p.parent:empty(p.name,p.pos-p.parent.pos,nodes[p.parent.name])
        else:empty(p.name,p.pos)
    if w.domain=='leviathan':
        # The stationary castle and access hatch must not inherit the stride rig.
        for row,z in enumerate((-12,-8,-4,4,8,12)):
            for col,x in enumerate((-8,-4,4,8)):
                empty(f'socket_deck_{4*row+col+1:02d}',blender((x,0,z)))
        empty('hatch_interior_entry',V((0,0,0)))
    return nodes


def split_receiver(w,obj,nodes):
    mesh=obj.data
    ids=np.empty(len(mesh.vertices),dtype=np.int32)
    mesh.attributes['Part'].data.foreach_get('value',ids)
    vertices=np.empty(len(mesh.vertices)*3,dtype=np.float32)
    mesh.vertices.foreach_get('co',vertices)
    vertices=vertices.reshape(-1,3)
    charts=[]
    for layer in mesh.uv_layers:
        uv=np.empty(len(mesh.loops)*2,dtype=np.float32)
        layer.data.foreach_get('uv',uv)
        charts.append((layer.name,uv.reshape(-1,2)))
    sections=defaultdict(list)
    for face in mesh.polygons:
        part=w.parts[ids[face.vertices[0]]]
        sections[part.parent,part.surface].append(face.index)
    mat=obj.active_material
    surfaces={}
    for (pivot,surface),faces in sections.items():
        if surface and surface not in surfaces:
            surfaces[surface]=mat.copy()
            surfaces[surface].name='study_'+surface if w.domain=='fortress' else surface
        paint=surfaces.get(surface,mat)
        target=bpy.data.meshes.new(pivot.name+' · '+paint.name)
        remap={};triangles=[];loops=[];smooth=[]
        for i in faces:
            face=mesh.polygons[i]
            triangles.append(tuple(remap.setdefault(k,len(remap)) for k in face.vertices))
            loops.extend(face.loop_indices)
            smooth.append(face.use_smooth)
        order=np.fromiter(remap.keys(),dtype=np.int32)
        points=vertices[order]-np.asarray(pivot.offset+pivot.pos)
        target.from_pydata(points.tolist(),[],triangles)
        target.polygons.foreach_set('use_smooth',np.array(smooth,dtype=bool))
        if w.domain=='fortress' and surface in ('brass','cast','navy','trim','lacquer','enamel'):
            # Smooth turned flanks but keep their shoulders and flanges crisp.
            target.shade_smooth()
            target.set_sharp_from_angle(angle=.48)
        target.materials.append(paint)
        if surface:
            if w.domain=='fortress':from studies import coordinates
            else:from patina import coordinates
            tiles=[coordinates(w.parts[ids[order[tri[0]]]],points[list(tri)]) for tri in triangles]
            target.uv_layers.new(name='Tile').data.foreach_set('uv',np.asarray(tiles,dtype=np.float32).ravel())
        for name,uv in charts:
            target.uv_layers.new(name=name).data.foreach_set('uv',uv[loops].ravel())
        colors=np.asarray([(*p.tint[:3],1) for p in w.parts],dtype=np.float32)
        color=target.color_attributes.new(name='Col',type='FLOAT_COLOR',domain='POINT')
        color.data.foreach_set('color',colors[ids[order]].ravel())
        target.update()
        child=bpy.data.objects.new('Surface · '+target.name,target)
        bpy.context.collection.objects.link(child)
        child.parent=nodes[pivot.name]
        if w.domain=='leviathan':
            groups={}
            for i,index in enumerate(ids[order]):
                bone=w.parts[index].bone
                weights=bone(*game(points[i])) if callable(bone) else {bone:1.0}
                for name,weight in weights.items():
                    if weight<=0:continue
                    if name not in groups:groups[name]=child.vertex_groups.new(name=name)
                    groups[name].add([i],float(weight),'REPLACE')
        yield child
