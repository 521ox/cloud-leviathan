import type { Voyage } from './voyage.ts'
import { Vector3 } from 'three'
import { angleDelta, at, clamp, slots, towards, type Impact, type Projectile } from '../space.ts'
import { gunPivot, flightSeconds } from '../data/weapons.ts'
import { weapon, salvo } from '../data/modules.ts'
import { joints } from '../data/shapes.ts'
import type { Vessel } from './vessel.ts'
import type { VesselView } from './view.ts'

export class Combat {
  loading=false
  readonly volley:{at:number;slot:number;target:Vessel;aim:number;offset:{x:number;y:number}}[]=[]
  readonly bursts=new Map<number,{target:Projectile;remaining:number}>()
  reset(){this.volley.length=0;this.bursts.clear()}
}

export function aimPoint(g:Voyage,foe:VesselView,aim=g.ui.aim,offset=g.ui.offset){
  let p:Vector3
  if(aim===1 && foe.cannon>=0){const s=slots[foe.cannon];p=at(foe,s.x,2,s.z)}
  else if(aim===2){
    const relative=g.run.home.pos.clone().applyMatrix4(foe.matrix.clone().invert())
    const j=joints[(relative.x>=0?2:0)+(relative.z>=0?1:0)]
    p=at(foe,j.x,j.y,j.z)
  }else p=at(foe,0,-5,0)
  const side=foe.pos.clone().sub(g.run.home.pos).cross(new Vector3(0,1,0)).normalize()
  return p.addScaledVector(side,offset.x).add(new Vector3(0,offset.y,0))
}
export function cancelGun(g:Voyage,slot:number){
  g.combat.bursts.delete(slot)
  const index=g.combat.volley.findIndex(g=>g.slot===slot)
  if(index>=0)g.combat.volley.splice(index,1)
  g.run.home.gunFiredAt[slot]=-20
}
export function fire(g:Voyage){
  const a=g.run.home,b=g.target
  if(!b||g.reload>0)return
  if(a.cannon<0){g.changeMode('sail');return}
  if(a.pos.distanceTo(b.pos)>g.range){g.toast(`目标超出 ${g.range} 米射程`);return}
  const gun=a.mainGun
  if(g.run.energy<gun.energy){g.toast('动力不足，停船等待恢复');return}
  g.run.energy-=gun.energy;b.awake=true;g.combat.loading=true
  for(let i=a.cannon+1;i<slots.length;i++)if(salvo(a.loadout[i])){
    g.combat.volley.push({at:g.run.clock+gun.spacing*(g.combat.volley.length+1),slot:i,target:b,aim:g.ui.aim,offset:{...g.ui.offset}})
  }
  shoot(g,a,b,aimPoint(g,b))
}
function shoot(g:Voyage,a:Vessel,b:Vessel,p:Vector3,secondary?:number){
  const slot=secondary??a.cannon,s=slots[slot],pivot=at(a,s.x,gunPivot,s.z)
  const gun=salvo(a.loadout[slot])!
  const aim=a.gunAim[slot].copy(p).addScaledVector(b.velocity,flightSeconds(gun,pivot.distanceTo(p)))
  a.gunFiredAt[slot]=g.run.clock
  if(secondary===undefined){a.firedAt=g.run.clock;a.aimAt.copy(aim)}
  const damage=secondary!==undefined?gun.secondary:a===g.run.home?gun.damage:gun.enemy.damage
  const start=g.physics.fire(a.id,pivot,aim,gun,damage)
  g.emit({kind:'fire',owner:a.id,target:b.id,point:start,slot})
  if(b===g.run.home)g.emit({kind:'incoming',owner:a.id,target:b.id,point:start,slot,speed:gun.speed})
}
export function gunnery(g:Voyage){
  const a=g.run.home
  while(g.combat.volley.length&&g.combat.volley[0].at<=g.run.clock){
    const {slot,target,aim,offset}=g.combat.volley.shift()!
    if(!target.looted&&a.pos.distanceTo(target.pos)<=g.range)shoot(g,a,target,aimPoint(g,target,aim,offset),slot)
  }
  if(g.combat.loading&&!g.reload){
    g.combat.loading=false
    g.emit({kind:'loaded',owner:a.id,target:a.id,point:a.pos})
  }
  if(!g.physics.shots.length){g.combat.bursts.clear();return}
  for(let slot=0;slot<slots.length;slot++){
    const gun=weapon(a.loadout[slot])
    if(gun?.kind!=='defense')continue
    const burst=g.combat.bursts.get(slot)
    if(g.run.clock-a.gunFiredAt[slot]<(burst?.remaining ? gun.interval:gun.reload))continue
    const s=slots[slot],pivot=at(a,s.x,gunPivot,s.z)
    const shot=g.physics.defend(a.id,slot,pivot,a.gunAim[slot],gun,burst?.target)
    if(!shot){g.combat.bursts.delete(slot);continue}
    if(!burst)g.combat.bursts.set(slot,{target:shot.target,remaining:gun.rounds-1})
    else if(!--burst.remaining)g.combat.bursts.delete(slot)
    a.gunFiredAt[slot]=g.run.clock
    g.emit({kind:'flak',owner:a.id,target:shot.target.owner,point:shot.point,slot})
  }
}

export function opponents(g:Voyage,dt:number){
  const a=g.run.home
  for(const b of g.run.foes){
    if(b.stun>0){b.stun=Math.max(0,b.stun-dt);b.speed=0;continue}
    const dist=b.pos.distanceTo(a.pos)
    if(dist<194)b.awake=true
    if(dist>455||g.run.diving)b.awake=false
    const hunt=b.awake&&!b.looted
    const turn=hunt?towards(b.pos,a.pos):Math.PI+Math.sin(g.run.clock/17)*1.4
    b.heading+=clamp(dt*1.3,1)*angleDelta(turn-b.heading)
    b.speed=b.hull<=0||b.looted?0:hunt?(dist>103?7:0)*(b.joint>0?.29:1):.85
    if(hunt&&b.cannon>=0&&b.hull>0&&dist<b.mainGun.enemy.range&&g.run.clock-b.firedAt>b.mainGun.enemy.reload&&g.physics.bound!==b.id){
      const aim=at(a,Math.sin(g.run.clock)*7,-2,Math.cos(g.run.clock)*11);shoot(g,b,a,aim)
    }
  }
}

export function impacts(g:Voyage,hits:Impact[]){
  for(const hit of hits){
    if(hit.intercept){
      g.emit({kind:'intercept',owner:hit.owner,target:hit.target,point:hit.point,slot:hit.slot})
      g.toast('防空机枪拦截来袭炮弹');continue
    }
    const victim=g.run.ships.find(v=>v.id===hit.target)
    if(!victim)continue
    const player=victim===g.run.home
    if(player&&victim.depth>=10)continue
    const damage=player?hit.damage*(1-Math.min(.48,victim.count('wall')*.08)):hit.damage
    victim.hull=clamp(victim.hull-damage);victim.hitAt=g.run.clock
    if(player)g.run.faults[3]=clamp(g.run.faults[3]+damage*1.7)
    if(hit.joint)victim.joint=30
    if(hit.slot>=0){
      victim.wrecks.add(hit.slot);victim.loadout[hit.slot]=null;victim.revision++
      if(player)cancelGun(g,hit.slot)
      g.physics.destroy(victim.id,hit.slot)
    }
    if(!g.inHold)g.physics.explode(hit.point)
    g.emit({kind:'impact',owner:hit.owner,target:hit.target,point:hit.point,slot:hit.slot,joint:hit.joint})
    g.toast(player?'甲壳受击！可进舱焊接裂纹':hit.joint?'命中关节 · 敌舰减速':hit.slot>=0?'敌方模块已摧毁':`命中舰体 · 伤害 ${damage}`)
    if(g.mode==='gun'&&g.run.home.cannon<0)g.changeMode('sail')
  }
}
