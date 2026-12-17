import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import sharp from 'sharp'
import { slots, socket } from '../src/space.ts'
import { parts } from '../src/data/modules.ts'

await MeshoptDecoder.ready
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder})
const required={
  leviathan:['Recoil','hatch_interior_entry',...slots.map((_,i)=>socket(i))],
  core:['Ventricle','Governor','Cartridge','Cirrus','Drip',
    ...['Port','Starboard'].flatMap(side=>['Fly','Pinion','Ram'].map(part=>side+part)),
    ...[0,1,2,3].flatMap(i=>['Needle'+i,'Service'+i])],
  captain:['captain','Navigator','SoundingMaster','hips','head','leg_l','leg_r','arm_l','arm_r',
    'coat_tails','hem_l','hem_r','skirt_l','skirt_r','grip_l','grip_r'],
  fortress:['deck','turret_base','turret_barrel',
    'flak_base','flak_barrel','rotor','bridge','helm','wheel','hatch','hatch_lid','ore','grapple',
    'treasure','chest_lid','wreck','trolley',...parts],
  islands:['island_small','island_medium','island_large'],
}
for(const [name,nodes] of Object.entries(required))test(`${name} runtime contracts on all three compressed LODs`,async()=>{
  let previous=Infinity,jointOrder
  for(const lod of [0,1,2]){
    const root=(await io.read(`public/models/${name}-lod${lod}.glb`)).getRoot()
    const nodeMap=new Map(root.listNodes().map(o=>[o.getName(),o]))
    for(const key of nodes)assert.ok(nodeMap.has(key),`missing ${key} in ${name}, LOD${lod}`)
    if(name==='leviathan'||name==='captain'){
      assert.ok(root.listSkins().some(s=>s.listJoints().length>=20))
      const clips=name==='leviathan'?['breathe','hit','roar','walk']:['Idle','Jump','Ride','Run','Walk']
      assert.deepEqual(root.listAnimations().map(a=>a.getName()).sort(),clips)
      for(const action of root.listAnimations())assert.ok(action.listChannels().some(channel=>{
        const data=channel.getSampler().getOutput(),hi=data.getMax([])
        return data.getMin([]).some((v,i)=>hi[i]-v>.001)
      }),`${action.getName()} is static`)
    }
    if(name==='leviathan')slots.forEach(({x,z},i)=>assert.deepEqual(nodeMap.get(socket(i)).getWorldTranslation(),[x,0,z]))
    if(name==='captain'){
      const captain=new Set()
      nodeMap.get('captain').traverse(node=>captain.add(node))
      const bound=[...captain].filter(n=>n.getMesh())
      assert.deepEqual(bound.map(n=>n.getName()),['SoundingMaster'])
      const order=bound[0].getSkin().listJoints().map(j=>j.getName())
      jointOrder??=order
      assert.deepEqual(order,jointOrder,'rebind keeps live skeleton indices')
      assert.equal(root.listMaterials().length,1)
      for(const tex of root.listTextures())assert.deepEqual(tex.getSize(),Array(2).fill([2048,1024,192][lod]))
      for(const n of bound){
        assert.ok(n.getSkin()?.listJoints().every(j=>captain.has(j)),`Missing a cloned joint for ${n.getName()}`)
        for(const prim of n.getMesh().listPrimitives())assert.ok(prim.getAttribute('WEIGHTS_0')&&prim.getAttribute('JOINTS_0'))
      }
      for(const clip of root.listAnimations()){
        const channels=clip.listChannels()
        assert.ok(channels.every(ch=>captain.has(ch.getTargetNode())&&ch.getTargetNode()!==nodeMap.get('captain')))
        const hips=channels.find(c=>c.getTargetPath()==='translation'&&c.getTargetNode()===nodeMap.get('hips')).getSampler()
        const duration=hips.getInput().getMax([])[0]
        assert.ok(Math.abs(duration-({Idle:4,Walk:2/3,Run:.5,Jump:.7,Ride:2.5})[clip.getName()])<1e-5)
        assert.ok(hips.getOutput().getMin([])[2]>-.07&&hips.getOutput().getMax([])[2]<.07,'in-place gait')
      }
    }
    if(name==='fortress'){
      assert.equal(root.listAnimations().length,0)
      assert.equal(root.listSkins().length,0)
      for(const group of [root.listNodes(),root.listMeshes(),root.listMaterials(),root.listTextures()]){
        assert.ok(group.every(item=>!/captain|Navigator|SoundingMaster/i.test(item.getName())))
      }
      for(const [child,parent] of [['turret_barrel','turret_base'],['flak_barrel','flak_base'],['wheel','helm'],['hatch_lid','hatch'],['chest_lid','treasure']]){
        assert.equal(nodeMap.get(child).getParentNode(),nodeMap.get(parent))
      }
      for(const m of root.listMeshes())for(const p of m.listPrimitives())assert.ok(p.getAttribute('COLOR_0'),m.getName())
    }
    if(name==='core'){
      assert.ok(root.listMaterials().some(m=>m.getName()==='hide_ventricle'&&m.getEmissiveFactor()[0]>0))
      if(!lod)assert.ok(statSync('public/models/core-lod0.glb').size<15_000_000)
    }
    if(name==='core'||name==='leviathan'){
      const surfaces=root.listMaterials().map(m=>m.getName())
      const required=name==='core'?['core@trim','core@dial','bulkhead@navy','machinery@brass','machinery@cast','hide_ventricle','ichor']
        :['leviathan@bone','leviathan@scales','harness@brass','harness@cast','harness@trim']
      for(const finish of required)assert.ok(surfaces.includes(finish),finish)
      for(const node of root.listNodes())for(const p of node.getMesh()?.listPrimitives()??[]){
        const m=p.getMaterial(), key=m.getName()
        if(name==='leviathan'){
          const joints=node.getSkin().listJoints().map(j=>j.getName())
          assert.equal(joints.length,26)
          jointOrder??=joints
          assert.deepEqual(joints,jointOrder)
          assert.ok(p.getAttribute('WEIGHTS_0')&&p.getAttribute('JOINTS_0'))
        }
        if(!required.includes(key))continue
        assert.ok(p.getAttribute('TEXCOORD_1')&&p.getAttribute('COLOR_0'),key)
        assert.equal(m.getOcclusionTextureInfo().getTexCoord(),1)
        assert.equal(m.getNormalTextureInfo().getTexCoord(),0)
        assert.equal(m.getBaseColorTextureInfo().getTexCoord(),0)
        if(lod<2){
          const organic=/@bone|@scales|hide_ventricle|ichor/.test(key)
          assert.ok(m.getNormalTexture().getSize()[0]>=(organic?512:256),key)
          assert.ok(m.getOcclusionTexture().getSize()[0]<=512,key)
        }
      }
    }
    const extensions=root.listExtensionsRequired().map(e=>e.extensionName)
    assert.ok(extensions.includes('EXT_meshopt_compression')&&extensions.includes('KHR_texture_basisu'))
    for(const mat of root.listMaterials()){
      for(const tex of [mat.getBaseColorTexture(),mat.getNormalTexture(),mat.getMetallicRoughnessTexture(),mat.getOcclusionTexture()]){
        assert.equal(tex?.getMimeType(),'image/ktx2',mat.getName())
      }
    }
    const faces=root.listMeshes().flatMap(m=>m.listPrimitives()).reduce((s,p)=>s+p.getIndices().getCount()/3,0)
    assert.ok(faces>0&&faces<previous);previous=faces
  }
})

test('Starfall Cycles channels survive KTX2 + Meshopt and whole-leaf LOD generation', async()=>{
  const names=['bark','column','leaf','rock']
  const hasRawBakes=existsSync('art/bakes/starfall/starfall.glb')
  const original=hasRawBakes?(await io.read('art/bakes/starfall/starfall.glb')).getRoot():null
  const tri=root=>root.listMeshes().flatMap(m=>m.listPrimitives()).reduce((sum,p)=>sum+p.getIndices().getCount()/3,0)
  if(hasRawBakes)for(const name of names){
    for(const channel of ['albedo','normal','roughness','metallic','ao']){
      const image=sharp(`art/bakes/starfall/${name}_${channel}.png`)
      const {width,height}=await image.metadata()
      assert.ok(width===height&&width>=(name==='leaf'?512:2048))
      if(channel==='metallic'&&name!=='column')continue
      const stats=await image.stats()
      if(name!=='leaf'||channel!=='ao')assert.ok(stats.channels[0].stdev>0,`${name} ${channel} empty`)
    }
  }
  let count=Infinity
  for(const index of [0,1,2]){
    const asset=(await io.read(`public/models/starfall-lod${index}.glb`)).getRoot()
    const extensions=asset.listExtensionsRequired().map(e=>e.extensionName)
    assert.ok(extensions.includes('EXT_meshopt_compression')&&extensions.includes('KHR_texture_basisu'))
    assert.deepEqual(asset.listMaterials().map(m=>m.getName()).sort(),names)
    for(const m of asset.listMaterials()){
      assert.strictEqual(m.getOcclusionTexture(),m.getMetallicRoughnessTexture())
      for(const tex of [m.getBaseColorTexture(),m.getNormalTexture(),m.getOcclusionTexture()])assert.equal(tex.getMimeType(),'image/ktx2')
    }
    const crown=asset.listMeshes().flatMap(m=>m.listPrimitives()).find(p=>p.getMaterial().getName()==='leaf')
    assert.ok(crown.getAttribute('COLOR_0'))
    assert.ok(tri(asset)<count)
    if(!index&&original)assert.equal(tri(asset),tri(original))
    count=tri(asset)
  }
})
