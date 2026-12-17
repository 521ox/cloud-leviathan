import test from 'node:test'
import assert from 'node:assert/strict'
import { scene, storage } from './scene.mjs'
import { save, saveKey } from '../src/sim/save.ts'
import { skills } from '../src/data/voyage.ts'
import { advanceFrame, warmHatch } from '../src/runtime.ts'
import { renderBudget } from '../src/render-budget.ts'

test('primary coarse pointers and touch mobile systems with a mouse limit both backends',()=>{
  const cases=[['Windows NT',0,true],['Android',1,false],['iPhone',5,false],['iPad',5,false],
    ['iPod',1,false],['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)',2,false]]
  for(const backend of ['WebGPU','WebGL 2'])for(const [userAgent,maxTouchPoints,coarse] of cases){
    const device={userAgent,maxTouchPoints}
    const auto=renderBudget(backend,false,device,coarse),eco=renderBudget(backend,true,device,coarse)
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

test('fine primary on a Windows touch PC keeps desktop quality and manual eco',()=>{
  const pc={userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',maxTouchPoints:10}
  const high=renderBudget('WebGPU',false,pc,false)
  assert.equal(high.mobile,false)
  assert.equal(high.tier,'high')
  assert.equal(high.pixelRatio(2,1920,1080),1.5)
  assert.equal(high.cascades,3)
  assert.equal(high.shadowSize,1536)
  assert.deepEqual(high.clouds,{slices:9,cells:19,cards:32})
  const gl=renderBudget('WebGL 2',false,pc,false)
  assert.equal(gl.tier,'medium')
  assert.equal(gl.islandDetail,0)
  assert.equal(gl.mobile,false)
  const eco=renderBudget('WebGPU',true,pc,false)
  assert.equal(eco.tier,'low')
  assert.equal(eco.mobile,false)
})

test('fine primary requires touch evidence for mobile and multitouch for Macintosh',()=>{
  for(const [userAgent,maxTouchPoints] of [['Windows NT',0],['Android',0],['Macintosh',1]]){
    assert.equal(renderBudget('WebGPU',false,{userAgent,maxTouchPoints},false).tier,'high')
  }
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
