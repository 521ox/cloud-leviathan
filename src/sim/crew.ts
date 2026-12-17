import type { Voyage } from './voyage.ts'
import { Vector3 } from 'three'
import { boardRange, cacheSite, homeId, slots } from '../space.ts'
import { service, stations } from '../data/modules.ts'
import { Vessel } from './vessel.ts'
import { place } from './building.ts'
import { fire } from './combat.ts'
import { extraction } from '../data/raid.ts'
import { landHome, nearLine, Raid, raidInteract } from './raid.ts'

export function interact(g:Voyage){
  if(g.raid){
    if(!g.inHold&&g.raid.remaining)zip(g)
    else raidInteract(g,g.raid)
    return
  }
  if(g.inHold){
    if(g.station>=0)g.task=g.station
    else if(g.physics.foot.z>8)g.transition=.001
    else g.toast('上层检修阀门与滤芯，下层维护齿轮与装甲')
  }else if(!g.aboard){
    const f=g.world,p=g.physics.foot
    if(g.recovered){zip(g);return}
    if(Math.hypot(p.x-cacheSite.x,p.z-cacheSite.z)>3.4){g.toast('再靠近宝箱一些');return}
    const a=g.region.active.get(f.id)!;a.searched=true;g.run.plans++;g.run.steel+=5;g.run.ore+=10
    g.toast('遗迹宝库 · 原矿 +10，钢材 +5，图纸 +1')
  }else if(g.mode==='build')place(g)
  else if(g.mode==='gun')fire(g)
  else if(g.mode==='walk'&&g.nearHatch){g.indoorRequest=true;g.transition=.001}
  else if(g.mode==='walk'&&g.physics.foot.distanceTo(new Vector3(0,0,-16))<3.4)g.changeMode('sail')
  else if(g.mode==='walk'&&g.closeCannon>=0)g.command('gun')
  else if(!g.rope){
    const mine=g.nearest(true)
    if(!mine||mine.pos.distanceTo(g.run.home.pos)>g.hookRange){g.toast(`靠近未采集的遗迹至 ${g.hookRange} 米内`);return}
    const s=slots[g.run.home.loadout.indexOf('hook')]??{x:0,z:-16}
    g.rope={from:g.run.home,to:mine,start:new Vector3(s.x,5,s.z),end:new Vector3(0,2,-2),time:0,mine}
  }
}
export function zip(g:Voyage){
  if(g.rope)return
  if(g.raid?.remaining&&!nearLine(g)){g.toast('靠近舰尾滑索才能撤离',1);return}
  const to=g.aboard?g.zipTarget:g.run.home
  if(!to){g.toast(g.mode==='gun'?`击破防线后，靠近敌舰至 ${boardRange} 米内`:`靠近遗迹至 145 米内，或击伤敌舰后靠近至 ${boardRange} 米内`);return}
  if(!(to instanceof Vessel))g.physics.add(to)
  const landing=to instanceof Vessel&&to!==g.run.home?extraction.clone():new Vector3(0,0,to===g.run.home?2:4.5)
  if(g.raid)g.raid.lock=null
  g.rope={from:g.world,to,start:g.physics.foot.clone(),end:landing,time:0}
  g.physics.zip(to.id,landing);g.run.throttle=0;g.changeMode('walk')
}

export function contact(g:Voyage,dt:number,hold:boolean){
  const p=g.physics.foot
  g.station=g.inHold&&!g.raid?stations.findIndex(s=>Math.hypot(p.x-s.x,p.z-s.z,p.y-s.y)<service.radius):-1
  if(g.transition){
    g.transition=Math.min(1,g.transition+dt)
    if(g.transition>=1&&(g.inHold?g.outdoorReady:g.indoorReady)){
      g.transition=0;g.task=-1;g.progress=0;g.station=-1
      g.indoorRequest=false
      if(g.inHold){g.physics.enter(g.raid?.foe.id??homeId,new Vector3(0,0,2.3));g.changeMode('walk')}
      else{g.physics.enter('hold',new Vector3(0,4,9));g.changeMode('hold')}
    }
  }else if(g.inHold){
    if(g.task<0)return
    if(g.station!==g.task||!hold){g.task=-1;g.progress=0;return}
    g.progress+=dt/service.duration
    if(g.progress>=1){
      g.run.repair(g.task)
      g.toast(`${stations[g.task].name}检修完成`);g.task=-1;g.progress=0
    }
  }
}

export function advanceRope(g:Voyage,dt:number){
  const r=g.rope
  if(r){
    r.time+=dt
    if(r.mine && r.time>=2.2){
      const reward=16+g.run.home.count('hook')*6
      r.mine.mined=true;g.run.ore+=reward;g.run.mined++;g.rope=null;g.toast(`采集完成 · 原矿 +${reward}`)
    }else if(!r.mine&&!g.physics.flying){
      if(r.from.space!=='deck')g.physics.remove(r.from.id)
      if(!g.aboard&&r.to instanceof Vessel)g.raid=new Raid(r.to)
      g.rope=null;g.changeMode('walk')
      if(g.aboard&&g.raid)landHome(g,g.raid)
      if(g.aboard&&g.run.spoils===g.run.foes.length&&!g.run.finished){g.run.finished=g.run.victory=true}
    }
  }
}
