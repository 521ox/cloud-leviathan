import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { Vector3 } from 'three/webgpu'
import { Voyage, at } from '../src/voyage.ts'

// Resolve the bundler package's extensionless imports against its native WASM.
const hooks=registerHooks({resolve(spec,context,next){
  if(spec==='@dimforge/rapier3d')return next(new URL('../node_modules/@dimforge/rapier3d/rapier.js',import.meta.url).href,context)
  if(context.parentURL?.includes('/rapier3d/')&&spec.startsWith('.')&&!/\.(js|wasm)$/.test(spec)){
    spec+=existsSync(new URL(spec+'.js',context.parentURL))?'.js':'/index.js'
  }
  return next(spec,context)
}})
const {Physics}=await import('../src/physics.ts')
hooks.deregister()

function scene(t){
  const physics=Physics.create(),game=new Voyage(physics),events=[],zero=new Vector3()
  t.after(()=>physics.dispose())
  game.onCombat=e=>events.push({...e,point:e.point.clone(),time:game.clock})
  const tick=n=>{for(let i=0;i<n;i++)game.update(1/90,zero,0,false,false)}
  return {physics,game,tick,home:game.home,foe:game.target,cues:k=>events.filter(e=>e.kind===k)}
}

test('unobstructed deck strides never stutter; the rail, a turret and jump landing still collide',t=>{
  const {physics:p,home}=scene(t)
  const start=p.foot.clone(),v=new Vector3()
  p.step(1/90,new Vector3(0,0,-2.8),false)
  assert.equal(p.airborne,false,'one forward tap must not start the jump clip')
  for(const yaw of [0,.107,-.13,.17])for(const speed of [2.8,5.7]){
    p.enter(home.id,start)
    v.set(Math.sin(yaw)*speed,0,-Math.cos(yaw)*speed)
    for(let i=0;i<220;i++){
      p.step(1/90,v,false)
      if(i>=45){
        assert.equal(p.airborne,false)
        assert.ok(p.motion.dot(v)/v.lengthSq()>.98)
      }
    }
  }
  p.enter(home.id,start);v.set(5.7,0,0)
  for(let i=0;i<220;i++)p.step(1/90,v,false)
  assert.ok(p.foot.x>11&&p.foot.x<11.5)
  p.enter(home.id,new Vector3(-8,0,-8));v.set(0,0,-5.7)
  for(let i=0;i<90;i++)p.step(1/90,v,false)
  assert.ok(p.foot.z>-10.1&&p.foot.z<-9.8)
  p.enter(home.id,start);v.setScalar(0)
  for(let i=0;i<26;i++)p.step(1/90,v,i===0)
  assert.ok(p.airborne&&p.foot.y>1)
  for(let i=0;i<50;i++)p.step(1/90,v,false)
  assert.equal(p.foot.y,0);assert.equal(p.airborne,false)
})

test('two sockets launch separately, travel and damage independently, one reload',t=>{
  const {game,home,foe,physics,cues,tick}=scene(t)
  home.loadout[2]='cannon';home.sync(physics)
  game.command('gun');game.command('act')
  assert.equal(game.energy,82)
  assert.equal(physics.shots.length,1)
  const barrel=cues('fire')[0].point.clone().sub(at(home,-8,1.79,-12))
  assert.ok(Math.abs(barrel.length()-2)<1e-6)
  assert.ok(barrel.angleTo(physics.shots[0].velocity)<1e-6)
  assert.ok(barrel.y>0)
  tick(15)
  const [first,next]=cues('fire').filter(e=>e.owner===home.id)
  assert.deepEqual([first.slot,next.slot],[0,2])
  assert.ok(next.time>first.time&&next.point.distanceTo(first.point)>11)
  assert.equal(foe.hull,100)
  tick(320)
  assert.equal(cues('impact').filter(e=>e.target===foe.id).length,2)
  assert.equal(foe.hull,66)
  assert.equal(cues('loaded').length,1)
})

test('flak crosses a real incoming shot across a hold transition; a second unopposed shot damages home',t=>{
  const {game,home,foe,physics,cues,tick}=scene(t)
  home.loadout[2]='flak';home.sync(physics)
  foe.pos.set(0,0,-220);foe.pose(0);foe.awake=true
  for(let i=0;i<220&&!physics.tracers.length;i++)tick(1)
  assert.equal(cues('incoming').length,1)
  assert.equal(physics.tracers.length,1)
  assert.equal(physics.shots.length,1)
  const p=physics.tracers[0].position.clone()
  physics.enter('hold',new Vector3(0,4,9));game.changeMode('hold')
  for(const world of [physics.world,...Array.from(physics.surfaces.values(),s=>s.world)])t.mock.method(world,'step',()=>assert.fail('stepped Rapier'))
  tick(10)
  assert.ok(physics.tracers[0].position.distanceTo(p)>14)
  tick(90)
  assert.equal(cues('flak').length,3)
  assert.equal(cues('intercept').length,1)
  assert.equal(home.hull,100)
  assert.ok(foe.pos.z>-215)
  physics.fire(foe.id,new Vector3(-8,3,-100),at(home,-8,2,-12))
  tick(120)
  assert.equal(home.hull,88)
  assert.equal(home.cannon,-1)
  assert.equal(cues('impact').length,1)
  assert.equal(physics.shots.length,0)
})

test('indoor AI fires and a shell resumes outdoor flight once at the same velocity',t=>{
  const {game,home,foe,physics,cues,tick}=scene(t)
  foe.pos.set(0,0,-178);foe.pose(0)
  physics.enter('hold',new Vector3(0,4,9));game.changeMode('hold')
  game.outdoorReady=true;game.command('act');tick(90)
  assert.equal(game.inHold,false)
  assert.equal(cues('incoming').length,1)
  const shell=physics.shots[0],point=shell.position.clone(),velocity=shell.velocity.clone()
  tick(1)
  assert.ok(shell.position.distanceTo(point.addScaledVector(velocity,1/90))<.01)
  tick(150)
  assert.equal(home.hull,88)
  assert.equal(cues('impact').length,1)
})

test('a missed burst expires without protecting home; off-axis fire misses too',t=>{
  const {game,home,foe,physics,cues,tick}=scene(t)
  home.loadout[2]='flak';home.sync(physics)
  foe.pos.set(0,0,-150);foe.pose(0)
  game.command('gun');game.offset.x=60;game.command('act')
  tick(35)
  assert.equal(physics.tracers.length,0)
  for(let i=0;i<90&&!physics.tracers.length;i++)tick(1)
  assert.equal(physics.tracers.length,1)
  for(let i=0;i<20;i++){
    for(const tracer of physics.tracers)tracer.velocity.set(155,0,0)
    tick(1)
  }
  assert.equal(cues('flak').length,3)
  tick(360)
  assert.equal(physics.tracers.length,0)
  assert.equal(cues('intercept').length,0)
  assert.equal(home.hull,88)
  assert.equal(foe.hull,100)
})

test('three separate flak muzzle launches: the third round intercepts after two misses',t=>{
  const {game,home,foe,physics,cues,tick}=scene(t)
  home.loadout[2]='flak';home.sync(physics)
  game.throttle=1
  physics.fire(foe.id,new Vector3(0,10,-84),at(home,0,-2,0))
  for(let i=0;i<30&&cues('flak').length<3;i++){
    const count=physics.tracers.length
    tick(1)
    if(physics.tracers.length===count)continue
    const tracer=physics.tracers[count],cue=cues('flak')[count]
    const barrel=cue.point.clone().sub(at(home,4,1.79,-12))
    assert.ok(Math.abs(barrel.length()-2)<1e-6&&barrel.angleTo(tracer.velocity)<1e-6)
    assert.equal(home.gunFiredAt[2],cue.time)
    assert.ok(tracer.position.distanceTo(cue.point)>1)
    if(count<2)tracer.velocity.set(155,0,0)
  }
  assert.equal(physics.tracers.length,3)
  const times=cues('flak').map(e=>e.time)
  assert.ok(times[2]-times[1]>=.075&&times[1]-times[0]>=.075)
  tick(90)
  assert.equal(cues('intercept').length,1)
  assert.equal(physics.tracers.length,0)
  assert.equal(home.hull,100)
})

test('destruction cancels queued flak and heavy launches but leaves airborne rounds',t=>{
  const {game,home,foe,physics,cues,tick}=scene(t)
  home.loadout[2]='flak';home.loadout[1]='cannon';home.sync(physics)
  game.command('gun');game.command('act')
  physics.fire(foe.id,new Vector3(0,10,-84),at(home,0,-2,0))
  tick(1)
  for(const x of [-4,4])physics.fire(foe.id,at(home,x,6.3,-12),at(home,x,-18,-12))
  tick(15)
  assert.equal(home.loadout[1],null)
  assert.equal(home.loadout[2],null)
  assert.equal(cues('flak').length,1)
  assert.equal(cues('fire').length,1)
  assert.equal(physics.tracers.length,1)
  assert.ok(physics.shots.some(s=>s.owner===home.id))
})

test('single cannon disables a turret; boarding requires close range and the zip lands on deck',t=>{
  const {game,foe,physics,cues,tick}=scene(t)
  foe.pos.set(0,0,-205);foe.pose(0)
  game.command('gun');game.command('aim');game.command('act');tick(230)
  assert.equal(cues('impact').find(e=>e.target===foe.id)?.slot,6)
  assert.equal(foe.hull,74)
  assert.equal(foe.boardable,true)
  assert.equal(game.zipTarget,undefined)
  tick(330)
  assert.equal(game.zipTarget,foe)
  game.command('zip');tick(360)
  assert.equal(physics.bound,foe.id)
  assert.equal(physics.flying,false)
})
