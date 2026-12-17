import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { scene, storage } from './scene.mjs'
import { save, restore } from '../src/sim/save.ts'
import { cannon } from '../src/data/weapons.ts'

function board(t){
  const s=scene(t),{game:g,foe,tick}=s
  foe.pos.set(0,0,-100);foe.pose(0);foe.hull=50
  g.ready(true,true);g.command('zip');tick(200)
  assert.equal(g.raid.foe,foe)
  const run=(z,n)=>{
    const v=new Vector3(0,0,z)
    for(let i=0;i<n;i++)g.update(1/90,v,0,false,false)
  }
  return {...s,run}
}

test('sentry warns before hitting, freezes aim and loses sight behind the boiler',t=>{
  const {game:g,physics,foe,tick,cues}=board(t)
  tick(100)
  assert.equal(cues('lock').length,1);assert.equal(g.raid.hp,100)
  tick(35);assert.equal(g.raid.hp,66)
  tick(86);assert.equal(cues('lock').length,2)
  physics.enter(foe.id,new Vector3(-11,0,6))
  tick(270)
  assert.equal(g.raid.covered,true);assert.equal(g.raid.hp,66)
  assert.equal(cues('lock').length,2)
  physics.enter(foe.id,new Vector3(0,0,6));tick(102)
  g.update(1/90,new Vector3(),0,true,false);tick(32)
  assert.equal(cues('flak').length,3);assert.equal(g.raid.hp,66)
})

function overload(t){
  const s=board(t),{game:g,run,tick}=s
  run(-5.7,140)
  assert.equal(g.raid.hp,100,'running clears the locked blast')
  g.command('act');tick(92);assert.equal(g.inHold,true)
  run(-5.7,187);assert.equal(g.action,'过载心脏')
  g.command('act');tick(90);g.command('act')
  assert.ok(Math.abs(g.raid.remaining-14)<.001,'cannot refresh the countdown')
  assert.equal(g.run.services,0);assert.equal(g.run.spoils,0)
  return s
}

function evacuate({game:g,run,tick,foe,physics}){
  run(5.7,230);g.command('act');tick(92)
  assert.equal(physics.bound,foe.id)
  g.command('zip');assert.equal(physics.flying,false,'must reach the stern')
  run(5.7,102);g.command('zip');tick(30)
  assert.equal(physics.flying,true);assert.equal(foe.looted,false)
}

test('full run via ramp and return cable settles once on home landing',t=>{
  const s=overload(t),{game:g,foe,cues,tick}=s
  evacuate(s)
  const {ore,steel,plans}=g.run
  tick(180)
  assert.ok(g.aboard&&foe.looted&&g.target!==foe);assert.equal(foe.hull,0)
  assert.equal(g.raid,null);assert.equal(cues('detonate').length,1)
  assert.deepEqual([g.run.spoils,g.run.ore-ore,g.run.steel-steel,g.run.plans-plans],[1,40,16,2])
})

test('voluntary withdrawal gives no loot; final raid advances the campaign',t=>{
  const {game:g,foe,tick}=board(t)
  g.command('zip');tick(210)
  assert.ok(g.aboard&&!g.raid&&!foe.looted);assert.equal(g.run.spoils,0)
  g.run.foes[1].looted=true;g.run.spoils=1
  g.command('zip');tick(210)
  g.raid.remaining=5
  g.command('zip');tick(210)
  assert.ok(g.aboard&&g.run.finished&&g.run.victory)
  g.command('continue');assert.ok(!g.stopped&&!g.target)
})

test('hostile hold blocks the home lever and only a completed extraction survives reload',t=>{
  const s=overload(t),{game:g,tick,cues}=s,slot=storage()
  g.command('overdrive')
  assert.equal(g.run.boosted,false);assert.equal(cues('overdrive').length,0)
  function reload(){
    save(slot,g.run)
    const restored=restore(slot)
    assert.ok(restored)
    const next=scene(t,restored)
    assert.ok(next.game.aboard&&!next.game.stopped&&!next.game.raid&&!next.game.rope&&!next.physics.flying)
    return next
  }
  const inside=reload()
  assert.equal(inside.game.run.spoils,0)
  inside.game.command('zip');assert.ok(inside.physics.flying)
  evacuate(s)
  const transit=reload()
  assert.equal(transit.game.run.plans,0);assert.equal(transit.foe.id,s.foe.id)
  tick(180)
  const {game:next,home,physics,tick:advance,cues:events}=reload()
  const wreck=next.run.foes[0]
  assert.ok(wreck.looted&&next.target!==wreck)
  physics.fire(home.id,home.pos,wreck.pos.clone().setY(-5),cannon,26)
  advance(120)
  assert.equal(events('impact').length,0,'destroyed hull no longer blocks shots')
  home.pos.copy(wreck.pos);advance(1)
  assert.ok(home.pos.distanceTo(wreck.pos)<1,'no separation against a destroyed hull')
  assert.deepEqual([next.run.spoils,next.run.plans,events('detonate').length],[1,2,0])
})

function recalled({game:g,foe,physics}){
  assert.ok(g.aboard&&!g.stopped&&!physics.flying&&!foe.looted)
  assert.deepEqual([g.raid,g.rope,g.transition,g.mode,g.run.spoils],[null,null,0,'walk',0])
  assert.ok(g.run.endurance<70)
  g.command('zip');assert.ok(physics.flying,'retry is available')
}
test('knockdown recalls the captain without stranding them',t=>{
  const s=board(t);s.tick(580);recalled(s)
})
test('indoor timeout cancels the overload even with the outside unloaded',t=>{
  const s=overload(t);s.game.ready(true,false);s.tick(1262);recalled(s)
})
test('timeout in flight cancels the trolley before settlement',t=>{
  const s=overload(t);evacuate(s);s.game.raid.remaining=.2;s.tick(20);recalled(s)
})
test('home loss inside the enemy hold allows respawn and normal repairs',t=>{
  const {game:g,home,tick}=overload(t)
  home.hull=0;tick(10);assert.ok(g.run.ended)
  g.command('respawn');assert.ok(g.aboard&&!g.stopped);assert.equal(g.raid,null)
  g.command('deck');g.command('act');tick(92);assert.ok(g.inHold)
  assert.equal(g.action,'返回甲板')
})
