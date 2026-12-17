"""Build one domain per headless process, sharing a single projection workflow.

blender --background --factory-startup --python-exit-code 1 --python art/blender/produce.py -- --domain starfall --out art/bakes/starfall
"""
import argparse
import math
from pathlib import Path
import sys
import time
import importlib

import bpy
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from finishes import Finish
from workshop import Workshop
from assemble import pivots, split_receiver

parser = argparse.ArgumentParser()
parser.add_argument('--out',type=Path,required=True)
parser.add_argument('--domain',choices=['starfall','islands','leviathan','fortress','core'],required=True)
parser.add_argument('--size',type=int,default=2048)
parser.add_argument('--samples',type=int,default=16)
parser.add_argument('--device',choices=['OPTIX','CUDA','CPU'],default='OPTIX')
args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
domain=args.domain
out=args.out.resolve()
out.mkdir(exist_ok=True,parents=True)
started=time.monotonic()


def say(*items):
    print(domain.upper(),round(time.monotonic()-started,1),*items,flush=True)


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.world=bpy.data.worlds.new('Daylight')
scene.world.color=(.75,.79,.88)
scene.render.bake.margin_type='EXTEND'
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGB'
scene.render.image_settings.color_depth='8'
scene.view_settings.view_transform='Standard'
scene.render.use_persistent_data=True
scene.render.bake.use_selected_to_active=True
scene.cycles.use_denoising=False
if args.device!='CPU':
    prefs=bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type=args.device
    prefs.refresh_devices()
    for device in prefs.devices:
        device.use=device.type==args.device
    if any(d.use for d in prefs.devices):scene.cycles.device='GPU'
say('Cycles',scene.cycles.device,args.device,'atlas',args.size)

finishes={}
hi={k:[] for k in ['column','bark','rock','leaf']} if domain=='starfall' else {}
low={k:[] for k in hi}
foliage=[]


def select(objects,active=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:o.select_set(True)
    bpy.context.view_layer.objects.active=active or objects[0]


def material(name):
    if name not in finishes:finishes[name]=Finish(name)
    return finishes[name].material


def subdivision(obj,levels,hard=False):
    sub=obj.modifiers.new('Supporting cuts' if hard else 'Sculpt subdivision','SUBSURF')
    sub.subdivision_type='SIMPLE' if hard else 'CATMULL_CLARK'
    sub.levels=sub.render_levels=levels
    sub.show_only_control_edges=False


def relief(obj,strength,scale):
    tex=bpy.data.textures.new('3D fissures • '+obj.name,type='CLOUDS')
    tex.noise_basis='IMPROVED_PERLIN';tex.noise_scale=scale;tex.noise_depth=3
    mod=obj.modifiers.new('Volumetric weathering','DISPLACE')
    mod.texture=tex;mod.texture_coords='GLOBAL';mod.strength=strength;mod.mid_level=.5


def bevel(obj,width,segments):
    mod=obj.modifiers.new('Forged fillets','BEVEL')
    mod.width=width;mod.segments=segments;mod.limit_method='ANGLE';mod.angle_limit=.44
    mod.harden_normals=True;mod.use_clamp_overlap=True


def evaluated(obj):
    graph=bpy.context.evaluated_depsgraph_get()
    mesh=bpy.data.meshes.new_from_object(obj.evaluated_get(graph),depsgraph=graph)
    saved=bpy.data.objects.new('Retopo '+obj.name,mesh)
    bpy.context.collection.objects.link(saved);saved.matrix_world=obj.matrix_world.copy()
    return saved


def prepare(obj,atlas,key,bevel_width=0,amount=0,density=1):
    obj.data.materials.clear();obj.data.materials.append(material(key))
    if atlas=='column':
        if bevel_width:bevel(obj,bevel_width*.84,1)
        target=evaluated(obj)
        obj.modifiers.clear()
        bevel(obj,max(.0025,bevel_width),4)
        subdivision(obj,2 if key in ('slate','stone') else 1,True)
        if key in ('stone','slate'): relief(obj,.026,.14)
        elif key in ('bronze','gold','iron'): relief(obj,.0021,.046)
    else:
        for face in obj.data.polygons:face.use_smooth=True
        if (atlas=='bark' and amount>.01) or (atlas=='rock' and amount>.045):
            subdivision(obj,1)
        target=evaluated(obj)
        obj.modifiers.clear()
        subdivision(obj,3 if amount>.025 else 2)
        relief(obj,amount,max(.035,amount*1.9))
        if atlas=='rock':
            target['density']=density
        elif atlas=='bark':
            target['density']=1 if amount>.02 else .64 if amount>.01 else .34
    hi[atlas].append(obj);low[atlas].append(target)


def join(objects,name):
    select(objects)
    if len(objects)>1:bpy.ops.object.join()
    obj=bpy.context.object
    obj.name=name
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    return obj


def atlas_material(obj,name):
    obj.data.materials.clear()
    mat=bpy.data.materials.new(name);mat.use_nodes=True
    mat.use_backface_culling=name not in ('leaf','gardens','deckwork','fortress','pericardium')
    obj.data.materials.append(mat)
    for face in obj.data.polygons:face.material_index=0
    return mat


def unwrap(name):
    # Smart Project packs in object space. Weight detached components during
    # projection, then restore their exact positions before glTF export and bake.
    weighted=domain!='starfall' or name in ('rock','bark')
    if weighted:
        for piece in low[name]:
            geo=piece.data
            original=geo.attributes.new(name='OriginalPosition', type='FLOAT_VECTOR',domain='POINT')
            coords=np.empty(len(geo.vertices)*3,dtype=np.float32)
            geo.vertices.foreach_get('co',coords)
            if domain!='starfall':
                coords.reshape(-1,3)[:] += np.asarray(piece.location)
                piece.location=(0,0,0)
            original.data.foreach_set('vector',coords)
            geo.vertices.foreach_set('co',coords*piece['density'])
    obj=join(low[name],domain+'.'+name)
    atlas_material(obj,name)
    obj.modifiers.new('Projection topology','TRIANGULATE')
    bpy.ops.object.modifier_apply(modifier='Projection topology')
    # An authored repeating layer stays UV0. Project and bake the unique
    # atlas on the newly appended layer, including after entering edit mode.
    atlas=obj.data.uv_layers.new(name='UVMap')
    obj.data.uv_layers.active=atlas
    atlas.active_render=True
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(64),island_margin=.0024,
                             margin_method='ADD',area_weight=.1,scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    if weighted:
        original=obj.data.attributes['OriginalPosition']
        coords=np.empty(len(obj.data.vertices)*3,dtype=np.float32)
        original.data.foreach_get('vector',coords)
        obj.data.vertices.foreach_set('co',coords)
        obj.data.attributes.remove(original)
        obj.data.update()
    return obj


def leaf_master():
    # One textured template is instanced by the individually folded leaf silhouettes.
    def patch(name,steps,span):
        coords=[];faces=[]
        for j in range(steps+1):
            for i in range(steps+1):
                u=(i/steps-.5)*span;v=(j/steps-.5)*span
                coords.append((u,v,0))
                if i and j:
                    k=len(coords)-1
                    faces.append((k-steps-2,k-steps-1,k,k-1))
        mesh=bpy.data.meshes.new(name);mesh.from_pydata(coords,[],faces);mesh.update()
        obj=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(obj)
        return obj
    base=patch('Leaf master · receiver',1,1)
    atlas_material(base,'LeafTarget')
    tex=base.data.uv_layers.new(name='UVMap')
    for loop in base.data.loops:
        p=base.data.vertices[loop.vertex_index].co
        tex.data[loop.index].uv=(p.x+.5,p.y+.5)
    sculpt=patch('Leaf master · raised veins',120,1.032)
    for vertex in sculpt.data.vertices:
        x,y,_=vertex.co; offset=(y-abs(x)*.54+.5)*11
        vertex.co.z=.016*math.exp(-1450*x*x)+.0035*max(0,math.cos(offset*math.tau))**3+.005*abs(x)
    for o in (base,sculpt):o.location.z=32
    sculpt.data.materials.append(material('leaf'))
    subdivision(sculpt,1);relief(sculpt,.002,.03)
    hi['leaf'].append(sculpt)
    return base


def isolated_atlas(name):
    return domain in ('core','leviathan','islands') or (domain=='fortress' and name in ('fortress','deckwork','joinery'))


def tag_solids(mesh,first):
    # Foundry batches disconnected solids of the same finish. Label them
    # before bevel/subdivision so both evaluated meshes inherit the same IDs.
    parent=list(range(len(mesh.vertices)))
    def root(i):
        while parent[i]!=i:
            parent[i]=parent[parent[i]]
            i=parent[i]
        return i
    for edge in mesh.edges:
        a,b=edge.vertices
        parent[root(a)]=root(b)
    labels={}
    ids=np.fromiter((labels.setdefault(root(i),first+len(labels)) for i in range(len(parent))),dtype=np.float32)
    attr=mesh.attributes.new(name='Solid',type='FLOAT',domain='POINT')
    attr.data.foreach_set('value',ids)
    return first+len(labels)


def separate_projection(mesh):
    # Keep intersecting planks, inlays and trim out of one another's rays.
    # A 3D grid bounds the precision loss even for thousands of parts.
    ids=np.empty(len(mesh.vertices),dtype=np.float32)
    mesh.attributes['Solid'].data.foreach_get('value',ids)
    ids=np.rint(ids).astype(np.int32)
    stride={'islands':128,'leviathan':80}.get(domain,48)
    offsets=np.column_stack((ids%16,ids//16%16,ids//256))*stride
    coords=np.empty(len(mesh.vertices)*3,dtype=np.float32)
    mesh.vertices.foreach_get('co',coords)
    mesh.vertices.foreach_set('co',(coords.reshape(-1,3)+offsets).astype(np.float32).ravel())
    mesh.update()
    return coords


def bake(name,receiver):
    extent={'leaf':512,'filament':512,'crystal':512,'Tidefire':512,'pericardium':512,
            'hide_ventricle':1024,'ichor':1024,'gardens':1536}
    width=min(args.size,extent.get(name,1024 if domain in ('core','leviathan') else args.size))
    trees=receiver.active_material.node_tree
    node=trees.nodes.new('ShaderNodeTexImage')
    node.select=True;trees.nodes.active=node
    # Cycles starts a device transfer per selected source. Freeze the modifier
    # stack after saving the editable study and project one surface per atlas.
    select(hi[name])
    bpy.ops.object.convert(target='MESH')
    isolate=isolated_atlas(name)
    hi[name]=[join(list(bpy.context.selected_objects),'Source.'+name)]
    targets=hi[name]
    for family,objects in hi.items():
        for obj in objects:obj.hide_render=family!=name
    for obj in receivers.values():obj.hide_render=obj!=receiver
    select([*targets,receiver],receiver)
    cage={'column':.021,'bark':.038,'rock':.155,'leaf':.035,'leviathan':.27,'harness':.12,
          'Tidefire':.037,'core':.035,'machinery':.028,'islands':.13,
          'gardens':.067,'hide_ventricle':.058,'pericardium':.04,'ichor':.012}.get(name,.018)
    channels=[('albedo','EMIT'),('normal','NORMAL'),('roughness','ROUGHNESS'),('metallic','EMIT'),('ao','AO')]
    if name=='joinery':channels.extend([('wear','EMIT'),('soil','EMIT')])
    if name in ('core','machinery','bulkhead','harness'):
        channels=[('ao','AO'),('wear','EMIT'),('soil','EMIT')]
    elif name in ('leviathan','hide_ventricle','ichor'):
        channels=[('ao','AO'),('roughness','ROUGHNESS'),('metallic','EMIT')]
    for channel,kind in channels:
        for finish in finishes.values():finish.channel(channel)
        img=bpy.data.images.new(name+'_'+channel,width=width,height=width,float_buffer=True,alpha=False)
        img.colorspace_settings.name='sRGB' if channel=='albedo' else 'Non-Color'
        node.image=img;trees.nodes.active=node
        scene.cycles.samples=args.samples if kind=='AO' else 1
        say('bake',name,channel,'from',len(targets),'high meshes')
        extrusion=cage
        separate=isolate and kind=='NORMAL'
        if separate:
            original=[(o.data,separate_projection(o.data)) for o in (*targets,receiver)]
            for mesh,coords in original[:-1]:
                attr=mesh.attributes.new(name='BakePosition',type='FLOAT_VECTOR',domain='POINT')
                attr.data.foreach_set('vector',coords)
            for finish in finishes.values():finish.projection_space(True)
            # Cast from inside narrow hard-surface recesses; island relief and
            # folded foliage need more clearance to reach their high meshes.
            extrusion={'fortress':.004,'deckwork':.004,'joinery':.004,'core':.004,'machinery':.004,
                       'bulkhead':.004,'islands':.055,'gardens':.09}.get(name,cage)
        result=bpy.ops.object.bake(type=kind,target='IMAGE_TEXTURES',use_selected_to_active=True,
            cage_extrusion=extrusion,max_ray_distance=cage*2.85,margin=max(2,width//310),
            use_clear=True,margin_type='EXTEND',normal_space='TANGENT',normal_g='POS_Y')
        if separate:
            for finish in finishes.values():finish.projection_space(False)
            for mesh,coords in original:
                mesh.vertices.foreach_set('co',coords);mesh.update()
        if 'FINISHED' not in result:raise RuntimeError(f'{name} {channel}: {result}')
        img.filepath_raw=str(out/(name+'_'+channel+'.png'));img.file_format='PNG';img.save()
        pixels=np.empty(width*width*4,dtype=np.float32);img.pixels.foreach_get(pixels)
        say('range',channel,*np.round(np.percentile(pixels[::4],[0,50,99,100]),4))
        node.image=None;bpy.data.images.remove(img)
    trees.nodes.remove(node)
    source=targets.pop()
    mesh=source.data
    bpy.data.objects.remove(source,do_unlink=True)
    bpy.data.meshes.remove(mesh)


def prepare_workshop(w):
    solid=0
    for part in w.parts:
        obj=part.source
        if isolated_atlas(part.atlas):solid=tag_solids(obj.data,solid)
        obj.data.materials.append(material(part.finish))
        if part.finish=='bark':
            attr=obj.data.attributes.new(name='Growth',type='FLOAT_VECTOR',domain='POINT')
            coords=np.empty(len(obj.data.vertices)*3,dtype=np.float32)
            obj.data.vertices.foreach_get('co',coords)
            attr.data.foreach_set('vector',coords)
        if part.relief>0:
            if part.relief>=.016 or part.finish in ('heart','hide','skin','shell'):
                subdivision(obj,1)
        elif part.bevel>0:
            bevel(obj,part.bevel*.82,1)
    # Evaluate all receivers against one dependency graph before mutating sources.
    graph=bpy.context.evaluated_depsgraph_get()
    targets=[bpy.data.meshes.new_from_object(p.source.evaluated_get(graph),depsgraph=graph) for p in w.parts]
    for index,(part,mesh) in enumerate(zip(w.parts,targets)):
        obj=part.source
        obj.location=part.parent.offset
        target=bpy.data.objects.new('Receiver · '+obj.name,mesh)
        bpy.context.collection.objects.link(target)
        target.location=part.parent.offset
        target['density']=part.density
        attr=mesh.attributes.new(name='Part',type='INT',domain='POINT')
        attr.data.foreach_set('value',np.full(len(mesh.vertices),index,dtype=np.int32))
        obj.modifiers.clear()
        if part.relief>0:
            subdivision(obj,3 if part.relief>.08 else 2)
            relief(obj,part.relief,max(.008,part.relief*1.72))
        else:
            bevel(obj,max(.0003,part.bevel),3)
            if part.atlas=='islands' or (domain=='fortress' and obj.get('DieCut')):
                # Simple subdivision fans across concave arch and rim cutouts.
                obj.modifiers.new('Support concave faces','TRIANGULATE').min_vertices=5
            subdivision(obj,2 if len(obj.data.polygons)<220 else 1,True)
            if part.finish in ('stone','slate','paving'):
                relief(obj,min(.031,part.bevel*.55),.16)
            elif part.finish in ('gold','copper','iron','bronze','steel','verdigris'):
                relief(obj,min(.0028,part.bevel*.17),.048)
        hi.setdefault(part.atlas,[]).append(obj)
        low.setdefault(part.atlas,[]).append(target)


receivers={}
if domain=='starfall':
    import column, ground, tree
    column.build(lambda obj,key,w:prepare(obj,'column',key,bevel_width=w))
    tree.build(lambda obj,d:prepare(obj,'bark','bark',amount=d),foliage.append)
    ground.build(lambda obj,key,d,w:prepare(obj,'rock',key,amount=d,density=w),foliage.append)
else:
    design=importlib.import_module(domain)
    workshop=Workshop(domain)
    design.build(workshop)
    if domain in ('core','leviathan'):
        import patina
        patina.assign(workshop)
    if domain=='fortress':
        import grapple, salvage, studies
        grapple.build(workshop)
        salvage.build(workshop)
        studies.dress(workshop.parts)
    say('pieces',len(workshop.parts),'pivots',len(workshop.pivots),'Boolean cuts',workshop.cuts)
    prepare_workshop(workshop)
say('source meshes complete')
for group in low:
    if not low[group]:continue
    receivers[group]=unwrap(group)
    say('UV',group,len(receivers[group].data.polygons),'triangles')
if domain=='starfall':
    receivers['leaf']=leaf_master()
    leaves=join(foliage,'Starfall.canopy')
    atlas_material(leaves,'leaf')
for name,objects in hi.items():
    graph=bpy.context.evaluated_depsgraph_get()
    triangles=sum(len(o.evaluated_get(graph).data.loop_triangles) for o in objects)
    say(name,'source triangles',triangles)
hidden=list(receivers.values())
if domain=='starfall':
    hidden.append(hi['leaf'][0])
    preview=leaves.active_material.node_tree
    color=preview.nodes.new('ShaderNodeVertexColor');color.layer_name='Col';color.location=(-570,340)
    preview.links.new(color.outputs['Color'],preview.nodes.get('Principled BSDF').inputs['Base Color'])
for obj in hidden:obj.hide_render=True;obj.hide_set(True)
scene.render.use_persistent_data=False
bpy.ops.wm.save_as_mainfile(filepath=str(out/(domain+'.blend')),compress=True,copy=True)
scene.render.use_persistent_data=True
for obj in hidden:obj.hide_set(False)
if domain=='starfall':leaves.hide_render=True
for name,receiver in receivers.items():bake(name,receiver)
if domain=='starfall':
    bpy.data.objects.remove(receivers['leaf'],do_unlink=True)
    preview.nodes.remove(color)
else:
    nodes=pivots(workshop)
    models=[]
    for receiver in receivers.values():
        models.extend(split_receiver(workshop,receiver,nodes))
        bpy.data.objects.remove(receiver,do_unlink=True)
    if domain=='leviathan':design.rig(nodes['Recoil'],models)
bpy.ops.export_scene.gltf(filepath=str(out/(domain+'.glb')),export_format='GLB',use_selection=False,
    export_materials='EXPORT',export_vertex_color='ACTIVE',export_texcoords=True,export_normals=True,
    export_animations=domain=='leviathan',export_animation_mode='NLA_TRACKS',
    export_cameras=False,export_lights=False,export_yup=True)
say('complete',out)
