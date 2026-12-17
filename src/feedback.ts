import type { Position } from './sim/view.ts'
import type { Skill } from './data/voyage.ts'

/** Emitted synchronously by the simulation, once per actual event. Positions are in world space. */
export type CombatCue = Readonly<{
  owner:string
  target:string
  point:Position
  slot?:number
  joint?:boolean
} & ({kind:Skill}|{kind:'incoming';speed:number}|{kind:'fire'|'flak'|'impact'|'intercept'|'loaded'|'lock'|'alarm'|'detonate'})>

export type SimEvent = CombatCue | {readonly kind:'mode'} | {readonly kind:'notice';readonly text:string;readonly seconds:number}
