import test from 'node:test'
import assert from 'node:assert/strict'
import { scene, storage } from './scene.mjs'
import { save, saveKey } from '../src/sim/save.ts'
import { skills } from '../src/data/voyage.ts'
import { advanceFrame, warmHatch } from '../src/runtime.ts'
import { renderBudget } from '../src/render-budget.ts'

test('touch or a coarse pointer limits both backends, including hybrid laptops',()=>{
  for(const backend of ['WebGPU','WebGL 2'])for(const [points,coarse] of [[5,false],[0,true],[1,true]]){
    const auto=renderBudget(backend,false,points,coarse),eco=renderBudget(backend,true,points,coarse)
    assert.equal(auto.tier,'medium')
    assert.equal(eco.tier,'low')
    for(const budget of [auto,eco]){
      assert.ok(budget.mobile)
      assert.equal(budget.islandDetail,1)
      assert.equal(budget.cascades,1)
      assert.ok(budget.shadowSize<1024)
      assert.ok(budget.clouds.slices<6&&budget.clouds.cells<13)
      assert.ok(budget.pixelRatio(3,1366,1024)**2*1366*1024<=800001)
    }
    assert.ok(eco.shadowSize<auto.shadowSize&&eco.clouds.cells<auto.clouds.cells)
    assert.ok(eco.pixelRatio(3,930,430)<auto.pixelRatio(3,930,430))
  }
})

test('non-touch desktop keeps backend quality and manual eco',()=>{
  const high=renderBudget('WebGPU',false,0,false)
  assert.equal(high.mobile,false)
  assert.equal(high.tier,'high')
  assert.equal(high.pixelRatio(2,1920,1080),1.5)
  assert.equal(high.cascades,3)
  assert.equal(high.shadowSize,1536)
  assert.deepEqual(high.clouds,{slices:9,cells:19,cards:32})
  const gl=renderBudget('WebGL 2',false,0,false)
  assert.equal(gl.tier,'medium')
  assert.equal(gl.islandDetail,0)
  assert.equal(gl.mobile,false)
  assert.equal(renderBudget('WebGPU',true,0,false).tier,'low')
})

for(const [boost,eta,label] of [[0,3.1,'3.1'],[5,1.55,'1.6'],[.75,2.35,'2.4']]){
  test(`gun reload with ${boost}s of overdrive left`,t=>{
    const {game,home,cues}=scene(t)
    game.run.clock=skills.overdrive.duration-boost
    game.run.used.overdrive=0
    game.command('gun');game.command('act')
    assert.equal(cues('fire').length,1)
    assert.equal(game.reload,home.mainGun.reload)
    assert.equal(game.action,`装填 ${label}s`)
    for(let i=0;i<=Math.ceil(eta*20);i++){
      game.run.clock=home.firedAt+i/20
      assert.ok(Math.abs(game.reloadSeconds-Math.max(0,eta-i/20))<1e-10)
      if(i===10)assert.ok(Math.abs(game.reload-(boost?2.1:2.6))<1e-10)
    }
    game.run.clock=home.firedAt+eta+.001
    assert.equal(game.action,'开炮')
  })
}

test('title motion carries through launch without simulating or changing the checkpoint',t=>{
  const {game,tick}=scene(t),slot=storage(),pilot={tick:()=>tick(1)}
  game.run.clock=12
  const checkpoint=()=>{save(slot,game.run);return slot.getItem(saveKey)}
  const before=checkpoint()
  let offset=0
  for(let i=0;i<400;i++)offset=advanceFrame(pilot,true,false,offset,.05)
  assert.ok(Math.abs(offset-20)<1e-10)
  assert.equal(advanceFrame(pilot,true,true,offset,.05),offset)
  assert.equal(checkpoint(),before)
  const last=offset+game.run.clock
  offset=advanceFrame(pilot,false,false,offset,1/90)
  assert.ok(Math.abs(offset+game.run.clock-last-1/90)<1e-10)
})

test('spawn near hatch waits for close deck, explicit hatch action bypasses prefetch gating',t=>{
  const {game}=scene(t)
  game.command('deck')
  assert.ok(game.nearHatch)
  assert.equal(warmHatch(game,false,false),false)
  assert.equal(warmHatch(game,true,false),true)
  game.command('act')
  assert.ok(game.indoorRequest)
  assert.equal(warmHatch(game,false,false),true)
})
