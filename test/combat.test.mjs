import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { Vector3 } from 'three'
import { Voyage } from '../src/sim/voyage.ts'
import { at } from '../src/space.ts'
import { cannon } from '../src/data/weapons.ts'
import { save, restore, saveKey } from '../src/sim/save.ts'
import { separate } from '../src/sim/leviathan.ts'
import { chartRadius, seaRadius } from '../src/data/voyage.ts'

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
  game.onEvent=e=>events.push({...e,point:e.point?.clone(),time:game.run.clock})
  const tick=n=>{for(let i=0;i<n;i++)game.update(1/90,zero,0,false,false)}
  return {physics,game,tick,home:game.run.home,foe:game.target,cues:k=>events.filter(e=>e.kind===k)}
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
  assert.equal(game.run.energy,82)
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
  physics.fire(foe.id,new Vector3(-8,3,-100),at(home,-8,2,-12),cannon,cannon.enemy.damage)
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
  game.ready(false,true);game.command('act');tick(90)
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
  game.command('gun');game.ui.offset.x=60;game.command('act')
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
  game.throttle(1)
  physics.fire(foe.id,new Vector3(0,10,-84),at(home,0,-2,0),cannon,cannon.enemy.damage)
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
  physics.fire(foe.id,new Vector3(0,10,-84),at(home,0,-2,0),cannon,cannon.enemy.damage)
  tick(1)
  for(const x of [-4,4])physics.fire(foe.id,at(home,x,6.3,-12),at(home,x,-18,-12),cannon,cannon.enemy.damage)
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

test('construction selection and notices stay outside the campaign; removal refunds once',t=>{
  const {game,home,cues,tick}=scene(t),run=game.run
  const before=structuredClone(run)
  game.command('build');game.module('flak');game.select(1);game.command('act')
  assert.deepEqual(structuredClone(run),before)
  assert.equal(game.ui.notice,'需要古代图纸 · 登岛或夺宝获取')
  assert.equal(cues('notice').length,1)
  game.module('wall');game.command('act')
  assert.equal(home.loadout[1],'wall')
  assert.equal(game.ui.selected,-1)
  assert.deepEqual([run.ore,run.steel,run.built],[50,12,1])
  game.select(1);game.command('remove');game.select(1);game.command('remove')
  assert.deepEqual([run.ore,run.steel,home.loadout[1]],[55,13,null])
  game.command('build');assert.equal(game.ui.selected,-1)
  game.command('pause');tick(240);assert.equal(game.ui.notice,'已拆除 · 回收部分材料')
  game.command('pause');tick(240);assert.equal(game.ui.notice,'')
})

test('study holds movement and AI until exit; the Starfall pillar blocks walking',t=>{
  const {game,physics,foe,tick,cues}=scene(t),start=foe.pos.clone()
  game.inspect();game.portrait(2);game.portrait(-2);tick(90)
  assert.deepEqual([game.ui.shot,game.ui.cleanFrame,physics.bound],[2,true,'iris'])
  assert.ok(Math.abs(game.run.clock-1)<1e-8)
  assert.ok(foe.pos.equals(start))
  game.portrait(-1)
  assert.deepEqual([game.mode,game.ui.study,game.ui.cleanFrame],['walk',false,false])
  assert.equal(cues('mode').length,1)
  physics.enter('iris',new Vector3(2.2,0,5))
  for(let i=0;i<120;i++)game.update(1/90,new Vector3(0,0,-5.7),0,false,false)
  assert.ok(physics.foot.z>1.5&&physics.foot.z<1.6)
  assert.ok(!foe.pos.equals(start))
})

test('mining and a round trip to Starfall keep distinct world progress',t=>{
  const {game,physics,tick,home}=scene(t),site=game.nearest()
  game.command('act');tick(200)
  assert.equal(site.mined,true);assert.equal(site.searched,false)
  assert.deepEqual([game.run.mined,game.run.ore],[1,80])
  game.command('zip');tick(360)
  assert.equal(physics.bound,'iris')
  physics.enter('iris',new Vector3(0,0,0));game.command('act')
  assert.equal(site.searched,true)
  assert.deepEqual([game.run.plans,game.run.steel,game.run.ore],[1,19,90])
  game.command('act');tick(360)
  assert.equal(physics.bound,home.id);assert.equal(game.mode,'walk')
})

test('hatch waits for readiness; indoor battles tick at 10 Hz and repair uses held time',t=>{
  const {game,physics,tick,home}=scene(t),zero=new Vector3()
  game.command('deck');game.command('act');tick(100)
  assert.equal(game.transition,1);assert.equal(physics.bound,home.id)
  game.ready(true,false);tick(1)
  assert.equal(game.mode,'hold')
  const clock=game.run.clock
  tick(8);assert.equal(game.run.clock,clock)
  tick(1);assert.equal(game.run.clock,clock+.1)
  physics.enter('hold',new Vector3(7,0,-1));home.hull=40;tick(1)
  game.command('act');game.update(.05,zero,0,false,true);tick(1)
  assert.equal(game.progress,0);assert.equal(home.hull,40)
  game.command('act')
  for(let i=0;i<90;i++)game.update(1/90,zero,0,false,true)
  assert.deepEqual([game.run.services,game.run.faults[3],home.hull],[1,0,82])
  physics.enter('hold',new Vector3(0,4,9));tick(1);game.command('act');tick(100)
  assert.equal(game.inHold,true)
  game.ready(true,true);tick(1)
  assert.equal(game.mode,'walk');assert.equal(physics.bound,home.id)
  assert.ok(Math.abs(game.run.clock-clock-game.holdClock)<1e-8)
})

function storage(){
  const data=new Map()
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}
}

test('a mid-flight checkpoint restores campaign, loadout and region on the home deck',t=>{
  const {game,home,foe,tick}=scene(t),r=game.run,slot=storage()
  game.command('act');tick(205)
  game.command('build');game.select(1);game.module('wall');game.command('act');game.command('build')
  game.command('chart');game.mark({x:215,z:-150});tick(90);game.command('chart')
  r.islands[2].searched=true;r.repair(2)
  foe.hull=42;foe.loadout[6]=null;foe.wrecks.add(6)
  game.command('zip');tick(20)
  assert.ok(game.physics.flying)
  home.pos.set(1600,0,40);home.heading=.81
  save(slot,r)
  const restored=restore(slot)
  assert.ok(restored)
  const physics=Physics.create(),next=new Voyage(physics,restored)
  t.after(()=>physics.dispose())
  assert.equal(next.aboard,true);assert.equal(next.rope,null);assert.equal(next.physics.flying,false)
  assert.equal(next.region.active.has('iris'),false)
  assert.deepEqual([restored.home.pos.x,restored.home.heading,restored.home.loadout[1]],[1600,.81,'wall'])
  assert.deepEqual([restored.ore,restored.steel,restored.faults,restored.quest],[r.ore,r.steel,r.faults,3])
  assert.deepEqual([restored.islands[0].mined,restored.islands[0].searched,restored.islands[2].searched],[true,false,true])
  assert.deepEqual([next.target.hull,next.target.cannon,next.target.wrecks.has(6)],[42,-1,true])
  assert.deepEqual(restored.waypoint,{x:215,z:-150})
})

test('malformed, incompatible and corrupt saves are discarded as a unit',t=>{
  const {game,tick}=scene(t),slot=storage()
  tick(10);save(slot,game.run)
  const good=JSON.parse(slot.getItem(saveKey))
  slot.setItem('other','keep')
  for(const raw of ['{',JSON.stringify({...good,version:2}),JSON.stringify({...good,faults:[0]}),
    JSON.stringify({...good,ships:good.ships.map(s=>({...s,loadout:s.loadout.map(()=>'invalid')}))})]){
    slot.setItem(saveKey,raw)
    assert.equal(restore(slot),undefined);assert.equal(slot.getItem(saveKey),null)
  }
  assert.equal(slot.getItem('other'),'keep')
})

test('a boarding checkpoint keeps actual loot only; no free prizes or repeated rewards',t=>{
  const {game,foe,physics,tick}=scene(t),r=game.run,slot=storage()
  tick(1);physics.enter(foe.id,new Vector3(0,0,-1));game.changeMode('walk')
  save(slot,r)
  const before=restore(slot)
  assert.deepEqual([before.spoils,before.foes[0].looted,before.plans],[0,false,0])
  foe.looted=true;r.spoils=1;r.plans=2;save(slot,r)
  const after=restore(slot)
  assert.deepEqual([after.spoils,after.foes[0].looted,after.plans],[1,true,2])
})

test('all three hulls separate from coincident centres without free damage',t=>{
  const {game,tick}=scene(t),ships=game.run.ships
  for(const s of ships){s.pos.setScalar(0);s.firedAt=0;s.pose(0)}
  tick(1)
  for(const a of ships)for(const b of ships)if(a!==b){
    assert.ok(Math.hypot(a.pos.x-b.pos.x,a.pos.z-b.pos.z)>=59.99)
    assert.equal(a.hull,100)
  }
})

test('full throttle against an oncoming ship keeps both sets of tusks clear and pushes the foe',t=>{
  const {game,foe,home,tick}=scene(t)
  foe.pos.set(0,0,-165);foe.pose(0);game.throttle(3)
  for(let i=0;i<720;i++){
    tick(1)
    // Outermost animated jaw reach, measured from the skinned model.
    assert.ok(at(home,0,-10,-45.1).z>at(foe,0,-10,-45.1).z)
  }
  assert.ok(foe.pos.z< -165);assert.equal(foe.hull,100)
  foe.hull=50;assert.equal(game.zipTarget,foe)
})

test('a frontal ram from 125 m strikes at the same physical bow contact, before the skulls overlap',t=>{
  const {game,foe,home,tick,cues}=scene(t)
  foe.pos.set(0,0,-125);foe.pose(0);game.command('ram')
  for(let i=0;i<144&&foe.hull===100;i++){
    tick(1)
    assert.ok(home.pos.z-foe.pos.z>90.2)
  }
  assert.equal(foe.hull,52);assert.ok(foe.stun>0)
  assert.ok(home.pos.z-foe.pos.z<96)
  assert.equal(cues('impact').filter(e=>e.target===foe.id).length,1)
})

test('opposing tails and parallel flanks clear; a sideways push does not spend a frontal hit',t=>{
  const {game,home,foe}=scene(t)
  foe.pos.set(0,0,132);separate(game)
  assert.ok(foe.pos.z-home.pos.z>139)
  foe.heading=home.heading;foe.pos.copy(home.pos);foe.pos.x+=60
  game.command('ram');separate(game)
  assert.ok(foe.pos.x-home.pos.x>64&&foe.pos.x-home.pos.x<75)
  assert.equal(foe.hull,100);assert.equal(game.run.charging,true)
  const third=game.run.foes[1]
  for(const s of [home,foe,third]){s.heading=0;s.pos.set(2239,0,0)}
  separate(game)
  for(const a of game.run.ships){
    assert.ok(a.pos.length()<=seaRadius+.001)
    for(const b of game.run.ships)if(a!==b)assert.ok(Math.abs(a.pos.x-b.pos.x)>64)
  }
})

test('the chart includes boardable outer islands even after looting and restores a rim waypoint exactly',t=>{
  const {game,home,physics,tick}=scene(t),r=game.run,slot=storage()
  const rim=r.islands.filter(i=>i.pos.length()>seaRadius&&i.pos.length()<=chartRadius)
  assert.equal(rim.length,12)
  const site=rim.find(i=>i.id==='isle7:0')
  home.pos.copy(site.pos).setLength(2239.4);tick(1)
  assert.equal(game.zipTarget.id,'isle6:0')
  game.zipTarget.searched=true;assert.equal(game.zipTarget,site)
  game.command('zip');tick(360);assert.equal(physics.bound,site.id)
  physics.enter(site.id,new Vector3(0,0,-1));game.command('act');assert.equal(site.searched,true)
  game.command('chart');const {x,z}=site.pos;game.mark({x,z});save(slot,r)
  const next=restore(slot)
  assert.deepEqual(next.waypoint,{x,z});assert.ok(next.islands.find(i=>i.id===site.id).searched)
})

test('diving evades an incoming salvo and breaks pursuit, with stamina and cooldown gates',t=>{
  const {game,foe,home,cues,tick}=scene(t),r=game.run
  foe.pos.set(0,0,-160);foe.pose(0);tick(1)
  assert.equal(cues('incoming').length,1)
  r.endurance=20;game.command('dive');assert.equal(r.diving,false)
  r.endurance=80;game.command('dive');game.command('ram')
  assert.equal(r.endurance,58);assert.equal(r.charging,false)
  tick(210);assert.ok(home.pos.y< -14);assert.equal(foe.awake,false);assert.equal(home.hull,100)
  tick(450);assert.ok(home.pos.y> -1)
  game.command('dive');assert.equal(r.diving,false)
  tick(810);game.command('dive');assert.equal(r.diving,true)
})

test('a charge damages only once at contact and stuns movement and gunnery',t=>{
  const {game,foe,home,cues,tick}=scene(t),r=game.run
  foe.pos.set(0,0,-99);foe.pose(0);foe.firedAt=-9
  r.endurance=29;game.command('ram');assert.equal(r.charging,false)
  r.endurance=80;game.command('ram');assert.equal(r.endurance,50)
  tick(30);assert.ok(home.speed>45);assert.equal(foe.hull,100)
  tick(90);assert.ok(foe.stun>0);assert.equal(foe.speed,0);assert.equal(foe.boardable,true)
  game.command('ram');assert.equal(r.charging,false)
  tick(220);assert.equal(foe.hull,52);assert.equal(cues('incoming').length,0)
  tick(150);assert.equal(cues('incoming').length,1)
})

test('heart lever requires the hold; speed and reload gain expire while pressure and cooldown persist',t=>{
  const {game,physics,home,tick}=scene(t),r=game.run
  game.command('overdrive');assert.equal(r.boosted,false)
  physics.enter('hold',new Vector3(0,4,9));game.changeMode('hold');game.command('overdrive')
  assert.equal(r.boosted,true)
  physics.enter(home.id,new Vector3(0,0,2));game.changeMode('sail');game.throttle(3)
  game.command('gun');game.command('act');assert.ok(game.reload>3)
  tick(150);assert.equal(game.reload,0);assert.ok(home.speed>27)
  game.throttle(0);tick(2580)
  assert.equal(r.boosted,false);assert.ok(r.faults[0]>=95&&r.faults[2]>76)
  physics.enter('hold',new Vector3(0,4,9));game.changeMode('hold');game.command('overdrive')
  assert.equal(r.boosted,false)
  r.clock+=36;game.command('overdrive');assert.equal(r.boosted,true)
})
