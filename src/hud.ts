import { create } from 'zustand'
import { createRef } from 'react'
import { boardRange, stations, type Voyage, type Tier, type Command, type Part } from './voyage'
import { homeId } from './space'

// React owns the nodes, while rapidly changing readouts sample the simulation
// directly. No store writes or component renders in the frame loop.
export const speedReadout=createRef<HTMLElement>()
export const repairBar=createRef<HTMLElement>()
export const gunLabel=createRef<HTMLSpanElement>()
export function instruments(g:Voyage){
  const speed=speedReadout.current,bar=repairBar.current,label=gunLabel.current
  if(speed){
    const value=g.home.speed.toFixed(1)
    if(speed.textContent!==value)speed.textContent=value
  }
  if(bar)bar.style.transform=`scaleX(${g.progress})`
  if(label&&g.mode==='gun'){
    const action=g.action
    if(label.textContent!==action)label.textContent=action
  }
}

export interface Pilot {
  command:(action:Command)=>void
  module:(id:Part)=>void
  interact:(held:boolean)=>void
  stick:(x:number,z:number)=>void
  jump:()=>void
  speed:(step:number)=>void
  inspect:(view:number)=>void
}

export function snapshot(g:Voyage){
  const foe=g.target, terrain=g.active.get(g.physics.bound)
  const distance=foe?Math.round(g.home.pos.distanceTo(foe.pos)):0
  const focus=g.focus
  const destination=g.zipTarget
  const slot=g.home.loadout[g.selected]
  return {
    paused:g.paused,ended:g.ended,victory:g.victory,mode:g.mode, flying:g.physics.flying,
    study:g.study,shot:g.shot,cleanFrame:g.cleanFrame,
    gear:g.throttle,weather:g.weather,action:g.action,tip:g.tip,
    place:terrain?.name??(g.inHold?'动力舱':g.aboard?'曙光群岛':g.ships.find(s=>s.id===g.physics.bound)?.name),
    hp:Math.ceil(g.home.hull),energy:Math.round(g.energy),stamina:Math.round(g.endurance),
    ore:g.ore,steel:g.steel,plans:g.plans,weight:g.home.weight,objective:g.objective,
    quest:g.mined===0?0:g.built===0?1:g.services===0?2:Math.min(5,3+g.spoils),
    toast:g.notice,docked:g.aboard,transition:g.transition>0,
    faultLevels:g.faults.map(Math.round),station:g.station,
    enemy:foe?.name,enemyHp:foe?.hull??0,enemyDist:distance,engaged:foe?.awake||g.mode==='gun',
    inRange:distance<=g.range,weak:foe?.boardable,aim:g.aim,cannon:foe?.cannon,part:g.part,slot,selected:g.selected,
    boardRange,boardReady:g.aboard&&!!foe&&destination===foe,
    canZip:!!destination||!g.aboard,zipName:!g.aboard?'返回母舰':destination?.space==='deck'?'接舷夺宝':'滑索登岛',
    target:g.inHold?stations[g.station]?.name:focus?.id===homeId?'':g.aboard?g.nearest(true)?.name:'战利品',
  }
}
export type Info=ReturnType<typeof snapshot>
type UI={status:string; failure:boolean; pilot?:Pilot; stats?:Info; tier?:Tier; backend?:string; muted:boolean; toggleSound?:()=>void}
export const useHud=create<UI>(()=>({status:'装载航海图',failure:false,muted:false}))
export const hud=useHud.setState
