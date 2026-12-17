import { Vector3 } from 'three'
import { blastRadius, escapeTime, extraction, sentry, warning } from '../data/raid.ts'
import { at, homeId } from '../space.ts'
import type { Vessel } from './vessel.ts'
import type { Voyage } from './voyage.ts'

export class Raid {
  readonly foe:Vessel
  hp=100
  remaining=0
  lock:Vector3|null=null
  reload=0
  covered=false
  constructor(foe:Vessel){this.foe=foe}
}

export function nearLine(g:Voyage){
  const p=g.physics.foot
  return p.z>extraction.z-2.5&&Math.abs(p.x)<3.5
}
function nearHeart(g:Voyage){
  const p=g.physics.foot
  return p.y<1.5&&Math.hypot(p.x,p.z+3)<3.6
}
export function raidAction(g:Voyage,r:Raid){
  if(g.inHold){
    if(g.physics.foot.z>8)return '返回甲板'
    if(r.remaining)return '返回上层'
    return nearHeart(g)?'过载心脏':'靠近心脏'
  }
  if(r.remaining)return nearLine(g)?'返回母舰':'靠近滑索'
  return g.nearHatch?'潜入敌舱':'靠近舱门'
}
export function raidTip(g:Voyage,r:Raid){
  if(g.inHold){
    if(r.remaining)return g.physics.foot.z>8?'从舱门返回甲板':'沿中央斜坡退回上层舱门'
    return nearHeart(g)?`过载后 ${escapeTime} 秒内滑索回舰`:'沿中央斜坡下行，靠近心脏'
  }
  if(r.remaining)return nearLine(g)?'立即滑索撤离':'冲向舰尾滑索，预留 4 秒返航'
  return g.nearHatch?'进入敌方动力舱':r.covered?'掩体有效 · 向中央舱门推进':'跑出红圈或起跳，冲向中央舱门'
}
export function raidInteract(g:Voyage,r:Raid){
  if(g.inHold){
    if(g.physics.foot.z>8)g.transition=.001
    else if(!r.remaining&&nearHeart(g)){
      r.remaining=escapeTime
      g.emit({kind:'alarm',owner:r.foe.id,target:homeId,point:g.physics.worldFoot})
    }
    else g.toast(raidTip(g,r))
  }else if(g.nearHatch){
    r.lock=null;r.reload=0;r.covered=false
    g.indoorRequest=true;g.transition=.001
  }else g.toast(raidTip(g,r))
}

function recall(g:Voyage,reason:string){
  g.raid=null;g.rope=null;g.transition=0;g.indoorRequest=false
  g.run.endurance=Math.max(0,g.run.endurance-35)
  g.physics.enter(homeId,new Vector3(0,0,2));g.changeMode('walk')
  g.toast(`${reason} · 紧急撤回破晓号，体力 −35`)
}

export function advanceRaid(g:Voyage,r:Raid,dt:number){
  if(r.remaining){
    const before=r.remaining
    r.remaining-=dt
    if(r.remaining<=0)return recall(g,'撤离超时')
    if(Math.ceil(before*2)!==Math.ceil(r.remaining*2))g.emit({kind:'alarm',owner:r.foe.id,target:homeId,point:g.physics.worldFoot})
  }
  if(g.inHold||g.transition||g.rope)return
  const p=g.physics.foot
  r.covered=g.physics.covered(sentry,p)
  r.reload-=dt
  if(r.reload>0)return
  if(!r.lock){
    if(r.covered)return
    r.lock=new Vector3(p.x,0,p.z);r.reload=warning
    g.emit({kind:'lock',owner:r.foe.id,target:homeId,point:at(r.foe,sentry.x,sentry.y,sentry.z)})
    return
  }
  const mark=r.lock
  r.lock=null;r.reload=.95
  g.emit({kind:'flak',owner:r.foe.id,target:homeId,point:at(r.foe,mark.x,.3,mark.z)})
  if(r.covered||p.y>.65||Math.hypot(p.x-mark.x,p.z-mark.z)>blastRadius)return
  r.hp-=34
  if(r.hp<=0)recall(g,'船长倒下')
  else g.toast('警戒炮命中 · 船长生命 −34',1)
}

export function landHome(g:Voyage,r:Raid){
  g.raid=null
  if(!r.remaining)return
  const f=r.foe
  f.looted=true;f.awake=false;f.hull=0;f.speed=0
  f.sync(g.physics)
  for(const z of [-13,0,13])g.physics.explode(at(f,0,1,z))
  g.run.spoils++;g.run.steel+=16;g.run.plans+=2;g.run.ore+=40
  g.emit({kind:'detonate',owner:f.id,target:f.id,point:f.pos})
  g.toast('敌舰解体 · 原矿 +40，钢材 +16，图纸 +2')
}
