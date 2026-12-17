import { create } from 'zustand'
import { createRef } from 'react'
import { boardRange } from './space'
import { stations, type Part } from './data/modules'
import type { Command } from './sim/voyage'
import type { GameView, Tier } from './sim/view'
import { homeId } from './space'

// React owns the nodes, while rapidly changing readouts sample the simulation
// directly. No store writes or component renders in the frame loop.
export const speedReadout=createRef<HTMLElement>()
export const repairBar=createRef<HTMLElement>()
export const gunLabel=createRef<HTMLSpanElement>()
export function instruments(g:GameView){
  const speed=speedReadout.current,bar=repairBar.current,label=gunLabel.current
  if(speed){
    const value=g.run.home.speed.toFixed(1)
    if(speed.textContent!==value)speed.textContent=value
  }
  if(bar)bar.style.transform=`scaleX(${g.progress})`
  if(label&&g.mode==='gun'){
    const action=g.action
    if(label.textContent!==action)label.textContent=action
  }
}

export interface Pilot {
  campaign?:{canContinue:boolean;restart:()=>void}
  command:(action:Command)=>void
  module:(id:Part)=>void
  interact:(held:boolean)=>void
  stick:(x:number,z:number)=>void
  jump:()=>void
  speed:(step:number)=>void
  inspect:(view:number)=>void
  quality:()=>void
  mark:(point:{x:number;z:number}|null)=>void
}

export function snapshot(g:GameView){
  const foe=g.target, terrain=g.region.active.get(g.physics.bound)
  const distance=foe?Math.round(g.run.home.pos.distanceTo(foe.pos)):0
  const focus=g.focus
  const destination=g.zipTarget
  const slot=g.run.home.loadout[g.ui.selected]
  const mine=g.aboard&&!g.rope?g.nearest(true):undefined
  return {
    chart:g.chartOpen?g.run:null,depth:g.run.home.depth,boosted:g.run.boosted,charging:g.run.charging,used:g.run.used,clock:g.run.clock,
    mining:!!g.rope?.mine,canMine:!!mine&&mine.pos.distanceTo(g.run.home.pos)<=g.hookRange,
    firstBuild:!g.run.built,firstService:!g.run.services,firstRaid:!g.run.spoils,fault:g.run.taskName,
    armed:g.run.home.cannon>=0,locked:!!document.pointerLockElement,
    worst:g.run.faults.indexOf(Math.max(...g.run.faults)),
    paused:g.paused,ended:g.run.ended,victory:g.run.victory,mode:g.mode, flying:g.physics.flying,
    study:g.ui.study,shot:g.ui.shot,cleanFrame:g.ui.cleanFrame,
    gear:g.run.throttle,weather:g.region.weather,action:g.action,tip:g.tip,
    place:terrain?.name??(g.inHold?'动力舱':g.aboard?'曙光群岛':g.run.ships.find(s=>s.id===g.physics.bound)?.name),
    hp:Math.ceil(g.run.home.hull),energy:Math.round(g.run.energy),stamina:Math.round(g.run.endurance),
    ore:g.run.ore,steel:g.run.steel,plans:g.run.plans,weight:g.run.home.weight,objective:g.run.objective,
    quest:g.run.quest,
    toast:g.ui.notice,docked:g.aboard,transition:g.transition>0,
    raid:g.raid&&{hp:g.raid.hp,seconds:Math.ceil(g.raid.remaining),locked:!!g.raid.lock,covered:g.raid.covered},
    faultLevels:g.run.faults.map(Math.round),station:g.station,
    enemy:foe?.name,enemyHp:foe?.hull??0,enemyDist:distance,engaged:foe?.awake||g.mode==='gun',
    inRange:distance<=g.range,weak:foe?.boardable,aim:g.ui.aim,cannon:foe?.cannon,part:g.ui.part,slot,selected:g.ui.selected,
    boardRange,boardReady:g.aboard&&!!foe&&destination===foe,
    canZip:!!destination||!g.aboard,zipName:!g.aboard?'返回母舰':destination?.space==='deck'?'接舷夺宝':'滑索登岛',
    target:g.inHold?stations[g.station]?.name:focus?.id===homeId?'':g.aboard?g.nearest(true)?.name:'战利品',
  }
}
export type Info=ReturnType<typeof snapshot>
type UI={status:string; progress:number; launch?:()=>void; failure:boolean; pilot?:Pilot; stats?:Info; tier?:Tier; backend?:string; muted:boolean; toggleSound?:()=>void}
export const useHud=create<UI>(()=>({status:'载入航海引擎',progress:0,failure:false,muted:false}))
export const hud=useHud.setState
