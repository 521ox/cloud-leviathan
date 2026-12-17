import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Group, Matrix4, Texture, Vector3 } from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { Captain } from '../src/captain.ts'
import { cableHeight } from '../src/space.ts'

// Exercise real decoded skins and tracks without a browser texture transcoder.
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
loader.register(()=>({name:'KHR_texture_basisu',loadTexture:async()=>new Texture()}))
async function load(lod){
  const data=await readFile(`public/models/captain-lod${lod}.glb`)
  return loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'')
}

test('captain rebind retains live gait, deck trolley and two-handed Ride alignment',async()=>{
  const scene=new Group(),trolley=new Group()
  trolley.name='trolley';scene.add(trolley)
  const actor=new Captain(await load(2),{scene})
  const root=actor.root,body=root.getObjectByName('SoundingMaster'),bones=body.skeleton.bones
  const game={mode:'walk',ui:{study:false},physics:{worldFoot:new Vector3(),motion:new Vector3(0,0,-5.7)},
    world:{matrix:new Matrix4()},rope:{to:{matrix:new Matrix4().makeTranslation(0,0,-20)}}}
  const joint=name=>root.getObjectByName(name).getWorldPosition(new Vector3())
  const carriage=root.getObjectByName('trolley')
  actor.update(game,.25)
  const foot=joint('foot_r')
  for(const lod of [0,1,2]){
    const model=await load(lod)
    actor.rebind(model)
    assert.equal(body.geometry,model.scene.getObjectByName(body.name).geometry)
    assert.equal(body.skeleton.bones,bones)
    assert.equal(root.getObjectByName('trolley'),carriage)
    if(!lod)assert.ok(joint('foot_r').distanceTo(foot)<1e-6)
    game.physics.flying=true
    actor.update(game,.25)
    for(let frame=0;frame<=75;frame++){
      actor.update(game,1/30)
      for(const [side,x] of [['l',-.228],['r',.228]]){
        const target=carriage.localToWorld(new Vector3(x,-.35,0))
        assert.ok(joint(`grip_${side}`).distanceTo(target)<.002,`LOD${lod}: ${side} grip at ${frame}`)
      }
    }
  }
  actor.bindDeck({scene})
  assert.equal(carriage.parent,null)
  assert.equal(root.getObjectByName('trolley').position.y,cableHeight)
  actor.dispose()
})
