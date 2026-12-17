import test from 'node:test'
import assert from 'node:assert/strict'
import { scene, storage } from './scene.mjs'
import { save, saveKey } from '../src/sim/save.ts'
import { skills } from '../src/data/voyage.ts'
import { advanceFrame, warmHatch } from '../src/runtime.ts'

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
